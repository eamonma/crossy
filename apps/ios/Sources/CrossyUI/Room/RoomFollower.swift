// The endgame's remote on iOS (PROTOCOL.md §9a; vectors/party/README.md, "The follower"): the
// room's playback from the party's link, this phone's player through its handle
// (EndgameHandle), and the follower's fold between them (CrossyParty `follow`). The fold decides
// where to go and what to send; this says how long things take on iOS and does them.
//
//   in    the link's frames (a snapshot, a notice, the count of screens), the handle's touches
//         and the rows play reaches, the bar's choices (Watching together, the two ways back)
//   out   handle calls (seek, play, pause, hold, release, catch up), `movePlayback` on the link,
//         and what the bar shows (`face`, `mover`)
//
// Rows cross here and only here: the fold and the wire speak the shared index, the player the
// rows shown (`RoomRows`). The remote exists only while a TV is paired: with no screen in the
// room Watching together is off, the fold sends nothing, and the endgame is the person's alone.
//
// iOS's own timing (`RoomFollowTiming`): an echo is late after 2 s (§9a), a hold waits 3 s for
// the TV's cue once it stands, scrubs go out at most every 250 ms (§9a's rate), and a mover's name stands for a
// short beat. Reduce Motion follows by pick and drives by stepping: the fold steps instead of
// gliding, and the player is never set playing.

import CrossyCopy
import CrossyParty
import CrossyProtocol
import Foundation
import Observation

/// What the party's link and the person's identity give the endgame: set on the room's screen by
/// the composition root, read by the endgame alone. `@unchecked Sendable`: the link is a
/// main-actor port, used only from the main actor, and `me` is a value.
public struct RoomParty: @unchecked Sendable {
    public let link: any PartyLink
    /// This member's user id; nil until the room's welcome says it.
    public let me: String?

    public init(link: any PartyLink, me: String?) {
        self.link = link
        self.me = me
    }

    /// The same link, for this member.
    public func with(me: String?) -> RoomParty { RoomParty(link: link, me: me) }
}

/// How long things take on iOS (the fold pins none of it).
public struct RoomFollowTiming: Equatable, Sendable {
    /// An echo not back after this is late (PROTOCOL.md §9a's 2 s).
    public var echoLate: Double
    /// How long a held pick, once standing, waits for the TV's cue before playing on.
    public var holdWait: Double
    /// The least time between two scrubs sent (§9a: at most 4 a second).
    public var scrubSpacing: Double
    /// How long a mover's name stands in the bar.
    public var moverBeat: Double

    public static let ios = RoomFollowTiming(echoLate: 2, holdWait: 3, scrubSpacing: 0.25, moverBeat: 1.8)
}

/// Someone else moved the room, said for a beat.
public struct RoomMover: Equatable, Sendable {
    public enum Verb: String, Sendable {
        /// They pressed play.
        case played
        /// They paused.
        case paused
        /// They stepped or dragged the replay somewhere.
        case moved
    }

    public let userId: String
    public let name: String
    public let verb: Verb
    /// Counts each naming, so a new one restarts the beat.
    public let serial: Int

    /// "Ana pressed play".
    public var line: String { Copy.endgame.remote.moved(verb: verb.rawValue, name: name) }
}

/// What the bar shows.
public enum RoomRemoteFace: Equatable, Sendable {
    /// No TV in the room: the endgame as it is alone.
    case hidden
    /// Watching together is off: the bar is the person's, its TV slot quiet.
    case alone
    /// Following the room: the bar drives it.
    case following
    /// Stepped out: the bar divides into Back to the room and Play from here.
    case out
    /// Stepped out because this phone's rows are not the room's: Play from here alone.
    case outOfDate
}

@MainActor
@Observable
public final class RoomFollower {
    public typealias Schedule = @MainActor (Double, @escaping @MainActor () -> Void) -> Void

    public let rows: RoomRows
    public private(set) var config: FollowConfig
    public private(set) var state: FollowState
    /// Someone else just moved the room; nil once the beat has passed.
    public private(set) var mover: RoomMover?
    /// This phone's rows differ from the room's.
    public private(set) var outOfDate = false

    @ObservationIgnored private let link: any PartyLink
    @ObservationIgnored private let handle: EndgameHandle
    @ObservationIgnored private let nameOf: (String) -> String?
    @ObservationIgnored private let timing: RoomFollowTiming
    @ObservationIgnored private let schedule: Schedule
    @ObservationIgnored private let now: @MainActor () -> Double
    @ObservationIgnored private let newNonce: () -> String
    @ObservationIgnored private let say: @MainActor (String) -> Void
    @ObservationIgnored private var cancels: [@MainActor () -> Void] = []
    @ObservationIgnored private var queue: [FollowInput] = []
    @ObservationIgnored private var folding = false
    /// Handle events heard while an effect drives the player are the follower's own, not the
    /// person's and not a row play reached.
    @ObservationIgnored private var driving = false
    @ObservationIgnored private var heardScreens = false
    @ObservationIgnored private var serial = 0
    @ObservationIgnored private var holdSerial = 0
    @ObservationIgnored private var lastScrubAt: Double?
    @ObservationIgnored private var pendingScrub: Int?
    @ObservationIgnored private var scrubWaiting = false

    public init(
        link: any PartyLink, me: String, rows: RoomRows, handle: EndgameHandle, reduceMotion: Bool,
        nameOf: @escaping (String) -> String?, timing: RoomFollowTiming = .ios,
        schedule: @escaping Schedule = RoomFollower.after,
        now: @escaping @MainActor () -> Double = { Date().timeIntervalSinceReferenceDate },
        newNonce: @escaping () -> String = { UUID().uuidString },
        say: (@MainActor (String) -> Void)? = nil
    ) {
        self.link = link
        self.handle = handle
        self.rows = rows
        self.nameOf = nameOf
        self.timing = timing
        self.schedule = schedule
        self.now = now
        self.newNonce = newNonce
        self.say = say ?? { announce($0) }
        config = FollowConfig(
            me: .member(userId: me), log: FollowLog(fp: rows.fp, rows: rows.kinds),
            reduceMotion: reduceMotion)
        // Watching together starts off; a screen in the room turns it on (`screens`).
        state = FollowState(mode: .alone, at: rows.shared(handle.row))
        cancels.append(handle.subscribe { [weak self] in self?.heard($0) })
        cancels.append(link.listen { [weak self] in self?.heard($0) })
    }

    /// Whether this follower drives `handle`.
    public func drives(_ handle: EndgameHandle) -> Bool { self.handle === handle }

    /// Stop listening to the link and the handle.
    public func stop() {
        for cancel in cancels { cancel() }
        cancels = []
    }

    public nonisolated static func after(_ seconds: Double, _ run: @escaping @MainActor () -> Void) {
        Task { @MainActor in
            if seconds > 0 { try? await Task.sleep(for: .seconds(seconds)) }
            run()
        }
    }

    // MARK: - The reading the bar draws

    public var face: RoomRemoteFace {
        guard state.screens > 0 else { return .hidden }
        switch state.mode {
        case .alone: return .alone
        case .following: return .following
        case .out: return outOfDate ? .outOfDate : .out
        }
    }

    /// Watching together, as its switch reads.
    public var watching: Bool { state.mode != .alone }

    /// The room's row among the rows shown, when its rows are this phone's.
    public var roomRow: Int? {
        guard let room = state.room, room.fp == rows.fp else { return nil }
        return rows.shown(room.row)
    }

    public var roomPlaying: Bool { state.room?.state == .playing }

    /// Where the room stands on the solve clock, as clock digits; the end row's time when no one
    /// has pressed yet.
    public var roomTime: String? {
        if state.room == nil { return rows.times.last.map(EndgameSentences.clockDigits) }
        guard let row = roomRow, rows.times.indices.contains(row) else { return nil }
        return EndgameSentences.clockDigits(rows.times[row])
    }

    /// The TV menu's line and the TV button's spoken value.
    public var stateLine: String {
        guard watching else { return Copy.endgame.remote.alone }
        guard let time = roomTime else { return Copy.endgame.remote.outOfDate }
        return Copy.endgame.remote.tvState(state: (state.room?.state ?? .paused).rawValue, time: time)
    }

    // MARK: - The bar's choices

    public func setWatching(_ on: Bool) {
        fold(.watching(on: on))
    }

    /// Back to the room.
    public func back() {
        fold(.pill(.back))
    }

    /// Play from here for everyone, from this phone's row.
    public func playFromHere() {
        fold(.pill(.playFromHere(row: rows.shared(handle.row), nonce: newNonce())))
    }

    /// The mover's beat ends early: a press went through it.
    public func endBeat() {
        mover = nil
    }

    /// Reduce Motion changed: the fold follows by pick under it.
    public func setReduceMotion(_ on: Bool) {
        guard on != config.reduceMotion else { return }
        config = FollowConfig(me: config.me, log: config.log, reduceMotion: on)
    }

    // MARK: - What the link says

    private func heard(_ frame: PartyFrame) {
        switch frame {
        case .snapshot(let playback, let screens):
            fold(.snapshot(playback))
            heardScreens(screens)
        case .playback(let notice):
            fold(.notice(notice))
        case .screens(let count):
            heardScreens(count)
        }
    }

    /// The count of screens, and Watching together with it: a TV arriving turns it on, the last
    /// one leaving turns it off, so with no TV the endgame is the person's alone.
    private func heardScreens(_ count: Int) {
        let was = state.screens
        guard count != was || !heardScreens else { return }
        heardScreens = true
        fold(.screens(count: count))
        if was == 0, count > 0 {
            fold(.watching(on: true))
        } else if count == 0, was > 0 {
            fold(.watching(on: false))
        }
    }

    // MARK: - What the handle says

    private func heard(_ event: EndgameHandle.Event) {
        guard !driving else { return }
        switch event {
        case .touch(let touch):
            touched(touch)
        case .moved(let row, let playState):
            guard playState == .playing, rows.isStop(row) else { return }
            fold(.reached(row: rows.shared(row), nonce: newNonce()))
        }
    }

    private func touched(_ touch: EndgameHandle.Touch) {
        switch touch {
        case .press(let row, let s):
            fold(.touch(.press(row: rows.shared(row), state: Self.playback(s)), nonce: newNonce()))
        case .scrub(let row):
            scrub(rows.shared(row))
        case .release(let row, let s):
            pendingScrub = nil
            lastScrubAt = nil
            fold(.touch(.release(row: rows.shared(row), state: Self.playback(s)), nonce: newNonce()))
        case .browse(let row):
            fold(.touch(.browse(row: rows.shared(row)), nonce: newNonce()))
        case .peekOpen:
            fold(.touch(.peekOpen, nonce: newNonce()))
        case .peekClose:
            fold(.touch(.peekClose, nonce: newNonce()))
        }
    }

    /// Scrubs go out at most every `scrubSpacing`: the latest row waits for the next window.
    private func scrub(_ row: Int) {
        let t = now()
        if let last = lastScrubAt, t - last < timing.scrubSpacing {
            pendingScrub = row
            guard !scrubWaiting else { return }
            scrubWaiting = true
            schedule(timing.scrubSpacing - (t - last)) { [weak self] in self?.flushScrub() }
            return
        }
        lastScrubAt = t
        fold(.touch(.scrub(row: row), nonce: newNonce()))
    }

    private func flushScrub() {
        scrubWaiting = false
        guard let row = pendingScrub else { return }
        pendingScrub = nil
        lastScrubAt = now()
        fold(.touch(.scrub(row: row), nonce: newNonce()))
    }

    private static func playback(_ s: EndgameHandle.State) -> PlaybackState {
        s == .playing ? .playing : .paused
    }

    // MARK: - The fold

    private func fold(_ input: FollowInput) {
        queue.append(input)
        guard !folding else { return }
        folding = true
        defer { folding = false }
        while !queue.isEmpty {
            let next = queue.removeFirst()
            let before = state.room
            let result = follow(config, state, next)
            state = result.state
            for effect in result.effects { apply(effect, before: before) }
        }
    }

    private func apply(_ effect: FollowEffect, before: RoomPlayback?) {
        switch effect {
        case .glideTo(let row, let then):
            move(to: rows.shown(row), then: then, glide: true)
        case .stepTo(let row, let then):
            move(to: rows.shown(row), then: then, glide: false)
        case .holdAtPick(let row):
            drive { handle.hold(at: rows.shown(row)) }
            holdSerial += 1
            let mine = holdSerial
            // The wait starts once the floor is over and the phone stands still.
            schedule(handle.holdLeft + timing.holdWait) { [weak self] in
                guard let self, self.holdSerial == mine else { return }
                self.fold(.holdLapsed(row: row))
            }
        case .releaseHold:
            holdSerial += 1
            drive { handle.releaseHold() }
        case .catchUpAfterFloor(let row):
            holdSerial += 1
            if config.reduceMotion {
                move(to: landing(atOrBefore: rows.shown(row)), then: .pause, glide: false)
            } else {
                drive { handle.catchUp(to: rows.shown(row)) }
            }
        case .showPill, .hidePill:
            break
        case .nameMover(let userId):
            name(userId, before: before)
        case .send(let message):
            link.send(message)
            if case .touch(let touch) = message {
                schedule(timing.echoLate) { [weak self] in self?.fold(.echoLate(nonce: touch.nonce)) }
            }
        case .outOfDate(let value):
            outOfDate = value
        case .showWord, .hideWord, .wordShown, .wordCleared:
            break
        }
    }

    /// Move the player, never heard back as the person. Under Reduce Motion nothing plays.
    private func move(to row: Int, then: FollowThen, glide: Bool) {
        drive {
            if then == .play, !config.reduceMotion {
                handle.play()
            } else if handle.state == .playing {
                handle.pause()
            }
            handle.seek(row, glide: glide)
        }
    }

    private func drive(_ body: () -> Void) {
        driving = true
        defer { driving = false }
        body()
    }

    /// The last pick or end row shown at or before `row`, the first row where there is none.
    private func landing(atOrBefore row: Int) -> Int {
        (0...max(0, row)).reversed().first { rows.isStop($0) } ?? 0
    }

    private func name(_ userId: String, before: RoomPlayback?) {
        guard let name = nameOf(userId), !name.isEmpty, let room = state.room else { return }
        // Play or pause when the state changed; otherwise the replay was moved.
        let verb: RoomMover.Verb =
            before?.fp == room.fp && before?.state == room.state
            ? .moved : room.state == .playing ? .played : .paused
        serial += 1
        let next = RoomMover(userId: userId, name: name, verb: verb, serial: serial)
        mover = next
        say(next.line)
        schedule(timing.moverBeat) { [weak self] in
            guard let self, self.mover?.serial == next.serial else { return }
            self.mover = nil
        }
    }
}
