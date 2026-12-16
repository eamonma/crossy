// The follower (PROTOCOL.md §9a, "What a client may assume"): the pure fold every device runs to
// follow the room's playback, pinned by `vectors/party/follow.json`. Its README's "The follower"
// section is the law this file reads as; the names below are its terms.
//
//   follow(config, state, input) -> { state, effects }
//
// No clock, no IO, no randomness: a nonce arrives with the input that may send, and the only
// times the fold knows of ("2 s passed without this echo", "this hold has lasted long enough")
// arrive as inputs. Effects say where to go and in what order, never how long it takes.

import CrossyProtocol

/// Fold one input into the follower's state and say what the platform does.
public func follow(_ config: FollowConfig, _ state: FollowState, _ input: FollowInput) -> FollowResult {
    var fold = Fold(config: config, state: state)
    switch input {
    case .notice(let notice): fold.notice(notice)
    case .snapshot(let playback): fold.snapshot(playback)
    case .touch(let touch, let nonce): fold.touch(touch, nonce: nonce)
    case .reached(let row, let nonce): fold.reached(row, nonce: nonce)
    case .watching(let on): fold.watching(on)
    case .pill(let choice): fold.pill(choice)
    case .screens(let count): fold.screens(count)
    case .echoLate(let nonce): fold.echoLate(nonce)
    case .holdLapsed(let row): fold.holdLapsed(row)
    }
    return FollowResult(state: fold.state, effects: fold.effects)
}

private struct Fold {
    let config: FollowConfig
    var state: FollowState
    var effects: [FollowEffect] = []

    init(config: FollowConfig, state: FollowState) {
        self.config = config
        self.state = state
    }

    // MARK: - Terms

    private var isScreen: Bool { config.me == .screen }

    /// A following member or a screen (a screen is always following).
    private var follows: Bool { isScreen || state.mode == .following }

    /// `log` and `room` are both present and anchored to different fingerprints.
    private func isOutOfDate(_ room: RoomPlayback?) -> Bool {
        guard let log = config.log, let room else { return false }
        return room.fp != log.fp
    }

    private var outOfDate: Bool { isOutOfDate(state.room) }

    /// The log's end row: where a room nobody pressed rests every screen.
    private var endRow: Int {
        guard let rows = config.log?.rows else { return 0 }
        return rows.lastIndex(of: .end) ?? max(rows.count - 1, 0)
    }

    /// Move to the room: glide to its position, or under Reduce Motion step to the last pick or
    /// end row at or before it (row 0 when there is none). Sets `at` and clears the hold.
    private mutating func moveToRoom() {
        let row = state.room?.row ?? endRow
        let then: FollowThen = (state.room?.state ?? .paused) == .playing ? .play : .pause
        move(to: row, then: then)
    }

    /// Move to `row`, then play or rest: a glide, or under Reduce Motion a step to the pick or end
    /// row at or before it.
    private mutating func move(to row: Int, then: FollowThen) {
        if config.reduceMotion {
            let rows = config.log?.rows ?? []
            let landing =
                (0...max(row, 0)).reversed().first {
                    $0 < rows.count && (rows[$0] == .pick || rows[$0] == .end)
                } ?? 0
            effects.append(.stepTo(landing, then: then))
            state.at = landing
        } else {
            effects.append(.glideTo(row, then: then))
            state.at = row
        }
        state.holding = nil
    }

    /// Name the mover, unless the room's `by` is this member.
    private mutating func nameMover() {
        guard let by = state.room?.by else { return }
        if case .member(let userId) = config.me, userId == by { return }
        effects.append(.nameMover(by))
    }

    /// A member steps out: `out`, nothing pending, the hold, peek and finger cleared, the pill.
    private mutating func stepOut() {
        state.mode = .out
        state.pending = []
        state.holding = nil
        state.peek = nil
        state.dragging = false
        effects.append(.showPill)
    }

    /// The cue rule, for a room that is playing at row `r`.
    private mutating func cueRule(_ r: Int) {
        guard state.room?.state == .playing else { return }
        if let p = state.holding {
            if r == p {
                effects.append(.releaseHold(p))
                state.holding = nil
            } else if r > p {
                effects.append(.catchUpAfterFloor(r))
                state.holding = nil
                state.at = r
            }
        } else if r > state.at {
            effects.append(.catchUpAfterFloor(r))
            state.at = r
        }
    }

    /// Send a touch with this device's fingerprint and the input's nonce, which joins `pending`.
    private mutating func send(
        _ via: MovePlaybackTouch.Via, row: Int, _ playback: PlaybackState, nonce: String
    ) {
        guard let log = config.log else { return }
        let touch = MovePlaybackTouch(fp: log.fp, row: row, state: playback, via: via, nonce: nonce)
        effects.append(.send(.touch(touch)))
        state.pending.append(nonce)
    }

    /// Drop `nonce` and every nonce before it from `pending`. False when it was not pending.
    private mutating func resolve(through nonce: String) -> Bool {
        guard let index = state.pending.firstIndex(of: nonce) else { return false }
        state.pending.removeFirst(index + 1)
        return true
    }

    /// Applies a new `room`; emits `{ outOfDate }` first when it changes. False for a device with
    /// no log, which does nothing more.
    private mutating func apply(_ room: RoomPlayback?) -> Bool {
        let was = outOfDate
        state.room = room
        let now = outOfDate
        if was != now { effects.append(.outOfDate(now)) }
        return config.log != nil
    }

    // MARK: - Notices and snapshots

    mutating func notice(_ notice: PlaybackNotice) {
        // Ordering 1: stale notices are discarded whole.
        guard notice.rev > state.lastRev else { return }
        let before = state.room
        follow(notice)
        word(before: before, after: state.room, fromNotice: true)
    }

    mutating func snapshot(_ playback: RoomPlayback?) {
        let before = state.room
        follow(playback)
        word(before: before, after: playback, fromNotice: false)
    }

    /// A shown word, after an applied notice or snapshot moved the room from `before` to `after`:
    /// for every device, whatever its mode, rows, touches, finger or peek, and last in the step. A
    /// screen opens or closes the word; a member is told it is up or down and is never opened to
    /// it. A notice always shows a word it carries (a new rev with the same word plays it again); a
    /// snapshot does not when the room it replaces carried the same word at the same rev.
    private mutating func word(before: RoomPlayback?, after: RoomPlayback?, fromNotice: Bool) {
        if let after, let word = after.word {
            let unchanged =
                !fromNotice && before != nil && before?.rev == after.rev && before?.word == word
            guard !unchanged else { return }
            effects.append(isScreen ? .showWord(word, by: after.by) : .wordShown(word, by: after.by))
        } else if before?.word != nil {
            effects.append(isScreen ? .hideWord : .wordCleared)
        }
    }

    /// A notice past `lastRev`: ordering, then following.
    private mutating func follow(_ notice: PlaybackNotice) {
        // Ordering 2: the room is the notice less type, via and nonce; a cue on these rows says the
        // pace is alive.
        state.lastRev = notice.rev
        if notice.via == .cue, notice.fp == config.log?.fp { state.paceLost = false }
        // Ordering 3.
        guard apply(notice.playback) else { return }
        // Ordering 4: this device's echo, and every earlier nonce, leave pending.
        let isEcho = resolve(through: notice.nonce)
        if isEcho, notice.via != .cue { state.myTouchRev = notice.rev }

        guard follows, !isEcho, state.pending.isEmpty, !state.dragging else { return }
        if outOfDate {
            if !isScreen { stepOut() }
            return
        }
        if state.peek != nil {
            if notice.via != .cue { state.peek?.moved = true }
            return
        }
        if notice.via == .cue {
            cueRule(notice.row)
        } else {
            moveToRoom()
            nameMover()
        }
    }

    /// A snapshot: ordering resets from it, then following.
    private mutating func follow(_ playback: RoomPlayback?) {
        state.lastRev = playback?.rev ?? 0
        state.pending = []
        state.myTouchRev = nil
        guard apply(playback) else { return }

        guard follows, !state.dragging else { return }
        if outOfDate {
            if !isScreen { stepOut() }
            return
        }
        if state.peek != nil {
            state.peek?.moved = true
            return
        }
        moveToRoom()
    }

    // MARK: - Touches

    mutating func touch(_ touch: FollowTouch, nonce: String) {
        guard !isScreen, config.log != nil else { return }
        switch touch {
        case .showWord(let word): return wordTouch(word, nonce: nonce)
        case .closeWord: return wordTouch(nil, nonce: nonce)
        default: break
        }
        if let row = touch.row { state.at = row }
        guard state.mode == .following else { return }

        switch touch {
        case .press(let row, let playback):
            state.holding = nil
            send(.press, row: row, playback, nonce: nonce)
        case .scrub(let row):
            state.holding = nil
            state.dragging = true
            if state.room != nil { send(.scrub, row: row, .paused, nonce: nonce) }
        case .release(let row, let playback):
            state.holding = nil
            state.dragging = false
            send(state.room == nil ? .press : .release, row: row, playback, nonce: nonce)
        case .browse:
            stepOut()
        case .peekOpen:
            state.peek = FollowPeek(moved: false)
        case .showWord, .closeWord:
            break  // Handled above: they act on the room's screens, not the player.
        case .peekClose:
            let moved = state.peek?.moved ?? false
            state.peek = nil
            guard state.pending.isEmpty else { return }
            if moved {
                moveToRoom()
                nameMover()
            } else if let room = state.room {
                cueRule(room.row)
            }
        }
    }

    /// Show on TV (`word`) and its Close (nil): a paused press that keeps the room where it is, at
    /// its row (the end row when nobody has pressed), with the word or without it. From any mode,
    /// since the word is the room's screens and not this player, but never out of date: a press on
    /// these rows would re-anchor the room, which only Play from here does. A following member
    /// rests where the room will; then this member is told at once. A Close with no word up and
    /// none of this device's touches in flight sends nothing.
    private mutating func wordTouch(_ word: PlaybackWord?, nonce: String) {
        guard case .member(let me) = config.me, let log = config.log, !outOfDate else { return }
        if word == nil, state.room?.word == nil, state.pending.isEmpty { return }
        let row = state.room?.row ?? endRow
        let touch = MovePlaybackTouch(
            fp: log.fp, row: row, state: .paused, via: .press, nonce: nonce, word: word)
        effects.append(.send(.touch(touch)))
        state.pending.append(nonce)
        state.holding = nil
        guard let word else {
            effects.append(.wordCleared)
            return
        }
        if state.mode == .following { move(to: row, then: .pause) }
        effects.append(.wordShown(word, by: me))
    }

    // MARK: - Pacing

    mutating func reached(_ row: Int, nonce: String) {
        state.at = row
        guard follows, state.pending.isEmpty, !state.dragging, state.peek == nil,
            let room = state.room, room.state == .playing, !outOfDate, let log = config.log
        else { return }

        let paces =
            isScreen
            || (state.screens == 0 && state.myTouchRev != nil && state.myTouchRev == room.touchRev)
        if paces {
            guard row > room.row else { return }
            effects.append(
                .send(.cue(MovePlaybackCue(fp: log.fp, row: row, since: state.lastRev, nonce: nonce))))
        } else if state.screens > 0, !state.paceLost, row > room.row,
            row < log.rows.count, log.rows[row] == .pick
        {
            effects.append(.holdAtPick(row))
            state.holding = row
        }
    }

    // MARK: - The toggle and the pill

    mutating func watching(_ on: Bool) {
        guard !isScreen, config.log != nil else { return }
        if on, state.mode == .alone {
            if outOfDate {
                stepOut()
            } else {
                state.mode = .following
                moveToRoom()
            }
        } else if !on, state.mode != .alone {
            if state.mode == .out { effects.append(.hidePill) }
            if let held = state.holding { effects.append(.releaseHold(held)) }
            state.mode = .alone
            state.pending = []
            state.holding = nil
            state.dragging = false
            state.peek = nil
        }
    }

    mutating func pill(_ choice: FollowPillChoice) {
        guard !isScreen, config.log != nil, state.mode == .out else { return }
        switch choice {
        case .back:
            guard !outOfDate else { return }
            state.mode = .following
            effects.append(.hidePill)
            moveToRoom()
        case .playFromHere(let row, let nonce):
            state.mode = .following
            effects.append(.hidePill)
            state.pending = []
            state.holding = nil
            state.at = row
            send(.press, row: row, .playing, nonce: nonce)
        }
    }

    // MARK: - Screens, lapses and late echoes

    mutating func screens(_ count: Int) {
        state.screens = count
        state.paceLost = false
        if count == 0, let held = state.holding {
            effects.append(.releaseHold(held))
            state.holding = nil
        }
    }

    mutating func holdLapsed(_ row: Int) {
        guard state.holding == row else { return }
        effects.append(.releaseHold(row))
        state.holding = nil
        state.paceLost = true
    }

    mutating func echoLate(_ nonce: String) {
        guard resolve(through: nonce) else { return }
        guard state.pending.isEmpty, !state.dragging, follows else { return }
        if outOfDate {
            if !isScreen { stepOut() }
        } else {
            moveToRoom()
            nameMover()
        }
    }
}
