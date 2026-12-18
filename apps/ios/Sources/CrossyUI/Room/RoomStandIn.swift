// A stand-in room for the remote, debug only (the review harness): a party link that plays the
// session's part offline. It orders every touch into a `playback` notice the way the session's
// step would (last touch wins), a paired TV paces the room with cues while it plays, and another
// member can be scripted to touch it. The remote on screen is the real one (RoomFollower), driven
// only through this link, so the whole thing is usable on a phone with no backend: play, pause,
// steps, a drag, stepping out and back, and the TV menu's Watching together all work.
//
//   -demoEndgame seven -demoParty following   a TV paired, the room paused on a pick
//   -demoParty playing     the room playing from an early pick, the TV pacing it
//   -demoParty mover       another member plays and pauses the room every 1.6 s
//   -demoParty outOfDate   the room is on another build's rows
//   -demoParty shown       another member has a word up on the TV, the room paused on a pick
//   -demoParty none        the link wired, no TV: the endgame alone
//   -demoParty tv          a TV paired, nobody has pressed: the room as it finishes
//
// Compose with -demoEndgameScript: row:3@3 steps out (a browse), watching:off@3 turns Watching
// together off. Evidence only: fixture data, never a wire payload from anywhere.

#if DEBUG

    import CrossyParty
    import CrossyProtocol
    import Foundation

    @MainActor
    public final class RoomStandIn: PartyLink {
        public enum Start: String {
            case none, tv, following, playing, mover, outOfDate, shown
        }

        private let fp: String
        private let kinds: [LogRowKind]
        private let me: String
        private let other: String
        private var known = PartyKnown(playback: nil, screens: 0)
        private var rev = 0
        private var nonces = 0
        private var listeners: [Int: @MainActor (PartyFrame) -> Void] = [:]
        private var nextListener = 0
        private var tv: Task<Void, Never>?

        /// The stand-in `-demoParty` asks for, over the `-demoEndgame` room.
        public static func requested(_ arguments: [String], room: EndgameFixture) -> RoomParty? {
            guard let index = arguments.firstIndex(of: "-demoParty"),
                arguments.indices.contains(index + 1),
                let start = Start(rawValue: arguments[index + 1])
            else { return nil }
            return RoomParty(link: RoomStandIn(room: room, start: start), me: nil)
        }

        init(room: EndgameFixture, start: Start) {
            let names = Dictionary(uniqueKeysWithValues: room.members.map { ($0.userId, $0.name) })
            let shared = EndgameRows.logRows(
                log: EndgamePlayLog(room.keystrokes), finished: room.keystrokes.rows,
                picks: room.picks, words: room.words
            ) { names[$0] }
            fp = EndgameRows.fingerprint(EndgameRows.keys(shared))
            kinds = shared.map(RoomRows.kind)
            me = room.members.first?.userId ?? "you"
            other = room.members.dropFirst().first?.userId ?? me
            let stops = kinds.indices.filter { kinds[$0] == .pick }
            let at = stops.count > 2 ? stops[stops.count / 2] : 0
            switch start {
            case .playing:
                rev = 1
                known = PartyKnown(
                    playback: RoomPlayback(
                        rev: 1, touchRev: 1, fp: fp, row: stops.count > 1 ? stops[1] : 0, state: .playing,
                        by: other),
                    screens: 1)
            case .none:
                known = PartyKnown(playback: nil, screens: 0)
            case .tv:
                known = PartyKnown(playback: nil, screens: 1)
            case .following, .mover:
                rev = 1
                known = PartyKnown(
                    playback: RoomPlayback(rev: 1, touchRev: 1, fp: fp, row: at, state: .paused, by: other),
                    screens: 1)
            case .shown:
                rev = 1
                let word = room.words.first.map { PlaybackWord(dir: $0.clue.direction, num: $0.clue.number) }
                known = PartyKnown(
                    playback: RoomPlayback(
                        rev: 1, touchRev: 1, fp: fp, row: at, state: .paused, by: other, word: word),
                    screens: 1)
            case .outOfDate:
                rev = 1
                known = PartyKnown(
                    playback: RoomPlayback(
                        rev: 1, touchRev: 1, fp: "\(kinds.count + 1)-7e5f9a01", row: at, state: .playing,
                        by: other),
                    screens: 1)
            }
            if start == .mover { scriptOther(at: at) }
            pace()
        }

        // MARK: - PartyLink

        public func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void {
            let id = nextListener
            nextListener += 1
            listeners[id] = listener
            listener(known.snapshot)
            return { [weak self] in _ = self?.listeners.removeValue(forKey: id) }
        }

        public func send(_ message: MovePlaybackMessage) {
            let from = me
            Task { @MainActor [weak self] in
                try? await Task.sleep(for: .milliseconds(80))
                self?.receive(message, from: from)
            }
        }

        // MARK: - The session's part

        /// Last touch wins; a cue moves a playing room forward on its own rows. A word rides only a
        /// paused press, and any other touch clears it.
        private func receive(_ message: MovePlaybackMessage, from: String) {
            switch message {
            case .touch(let t):
                if t.word != nil, t.via != .press || t.state != .paused { return }
                rev += 1
                emit(
                    RoomPlayback(
                        rev: rev, touchRev: rev, fp: t.fp, row: t.row, state: t.state, by: from, word: t.word),
                    via: t.via.via, nonce: t.nonce)
            case .cue(let c):
                guard let room = known.playback, room.state == .playing, c.fp == room.fp, c.row > room.row
                else { return }
                rev += 1
                emit(
                    RoomPlayback(
                        rev: rev, touchRev: room.touchRev, fp: room.fp, row: c.row, state: .playing,
                        by: room.by),
                    via: .cue, nonce: c.nonce)
            }
        }

        private func emit(_ room: RoomPlayback, via: PlaybackVia, nonce: String) {
            let frame = PartyFrame.playback(
                PlaybackNotice(
                    rev: room.rev, touchRev: room.touchRev, fp: room.fp, row: room.row, state: room.state,
                    by: room.by, via: via, nonce: nonce, word: room.word))
            known.take(frame)
            for listener in listeners.sorted(by: { $0.key < $1.key }).map(\.value) { listener(frame) }
        }

        private func nonce(_ prefix: String) -> String {
            nonces += 1
            return "\(prefix)\(nonces)"
        }

        // MARK: - The TV and another member

        /// The TV paces a playing room: it cues the next pick or the end every few seconds.
        private func pace() {
            tv = Task { @MainActor [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(3.2))
                    guard let self, let room = self.known.playback, room.state == .playing,
                        room.fp == self.fp, self.known.screens > 0
                    else { continue }
                    guard let next = ((room.row + 1)..<self.kinds.count).first(where: { self.kinds[$0] != .word })
                    else { continue }
                    self.receive(
                        .cue(MovePlaybackCue(fp: room.fp, row: next, since: room.rev, nonce: self.nonce("s"))),
                        from: "tv")
                }
            }
        }

        /// Another member plays and pauses the room at one pick, over and over, for the stills.
        private func scriptOther(at row: Int) {
            Task { @MainActor [weak self] in
                var playing = true
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1.6))
                    guard let self else { return }
                    self.receive(
                        .touch(
                            MovePlaybackTouch(
                                fp: self.fp, row: row, state: playing ? .playing : .paused, via: .press,
                                nonce: self.nonce("n"))),
                        from: self.other)
                    playing.toggle()
                }
            }
        }
    }

    /// The remote's review lab on a phone with no launch arguments (the app's PartyRemoteLab):
    /// the link crossy://debug?partyRemote=1 sets its switch, =0 clears it, the LiveActivityLab
    /// pattern. Each state opens the stand-in room as its launch arguments would; out and
    /// Watching together off open the room following, for the person's own touch to reach.
    public enum RoomStandInLab {
        /// The UserDefaults key the link sets.
        public static let key = "debug.partyRemote"
        private static let parameter = "partyRemote"

        /// `crossy://debug?partyRemote=1` turns the lab on, `=0` off. Other links pass by.
        public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
            guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
            else { return }
            switch items.last(where: { $0.name == parameter })?.value {
            case "1": defaults.set(true, forKey: key)
            case "0": defaults.removeObject(forKey: key)
            default: break
            }
        }

        public enum State: String, CaseIterable, Identifiable, Sendable {
            /// The room playing, the TV pacing it.
            case following
            /// Another member plays and pauses it.
            case mover
            /// Following; a tap on the log steps out.
            case out
            /// The room on another build's rows.
            case outOfDate
            /// Following; the TV menu turns Watching together off.
            case watchingOff
            /// Another member has a word up on the TV.
            case shown
            /// The link wired, no TV.
            case noTV

            public var id: String { rawValue }

            public var start: RoomStandIn.Start {
                switch self {
                case .following: .playing
                case .mover: .mover
                case .out, .watchingOff: .following
                case .outOfDate: .outOfDate
                case .noTV: .none
                case .shown: .shown
                }
            }

            /// The launch line the room opens with. The share menu's TVs ride along
            /// (ScreensStandIn): the TV the room is on, or none, with Show on a TV.
            public var arguments: [String] {
                [
                    "-demoRoom", "-demoEndgame", "seven", "-demoParty", start.rawValue,
                    "-demoScreens", self == .noTV ? "none" : "one",
                ]
            }
        }
    }

#endif
