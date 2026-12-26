// The picture over "Make room for cross-references" (design/settings/UX.md, "Board"), as data: a
// diagram of the board making room, not a small screenshot. An empty grid, your square, three
// friends, and the word your clue names. One thing is seen first: off, the friends; on, the word.
//
// The facts are vectors/settings/makeRoom.json, which MakeRoomPictureTests holds these to. The
// picture pushes contrast past the board's own rule (Salience), in the same direction, and moves
// on the press with no wait. Time arrives as data; MakeRoomPictureView draws it.

import CrossyDesign
import Foundation

enum MakeRoomPicture {
    static let columns = 5
    static let rows = 4
    /// Your square, and where you are before Replay lands you on the clue.
    static let you = 0
    static let before = 18
    /// The word the clue names, and its number.
    static let named = [4, 9, 14, 19]
    static let number = 5
    static let friends: [(color: IdentityColor, square: Int)] = [
        (IdentityRoster.violet, 7), (IdentityRoster.orange, 13), (IdentityRoster.teal, 16),
    ]
    /// The strength friends keep when the switch is on. The board leaves a half.
    static let friendsLeft: Double = 0.3
    /// Replay: you land on the clue, and then the board makes room.
    static let landsAt: TimeInterval = 0.6
    static let makesRoomAt: TimeInterval = 0.9

    static func leg(on: Bool) -> TimeInterval { on ? 0.2 : 0.25 }

    /// The picture at one instant.
    struct Frame: Equatable, Sendable {
        enum Named: Equatable, Sendable {
            case plain
            /// From the light tint (0) to the full colour of your square (1).
            case tinted(Double)
        }

        let you: Int
        let showsClue: Bool
        let named: Named
        /// The friends' strength.
        let friends: Double

        /// On the clue, with the board `level` of the way to having made room.
        static func onTheClue(_ level: Double) -> Frame {
            Frame(
                you: MakeRoomPicture.you, showsClue: true, named: .tinted(level),
                friends: friendsLeft + (1 - friendsLeft) * (1 - level))
        }

        static let away = Frame(
            you: MakeRoomPicture.before, showsClue: false, named: .plain, friends: 1)
    }
}

/// The picture's clock: a press moves it from wherever it is, and Replay plays arriving once.
struct MakeRoomPlay: Equatable, Sendable {
    private(set) var isOn: Bool
    private var from: Double
    private var pressedAt: TimeInterval?
    private var replayedAt: TimeInterval?

    /// The finished picture.
    init(isOn: Bool) {
        self.isOn = isOn
        from = isOn ? 1 : 0
    }

    mutating func press(isOn: Bool, at now: TimeInterval, reduceMotion: Bool) {
        guard !reduceMotion else {
            self = MakeRoomPlay(isOn: isOn)
            return
        }
        from = level(at: now)
        self.isOn = isOn
        pressedAt = now
        replayedAt = nil
    }

    mutating func replay(at now: TimeInterval) {
        self = MakeRoomPlay(isOn: isOn)
        replayedAt = now
    }

    func frame(at now: TimeInterval) -> MakeRoomPicture.Frame {
        if let replayedAt, now < replayedAt + MakeRoomPicture.landsAt { return .away }
        return .onTheClue(level(at: now))
    }

    /// When the picture is finished, or nil when nothing was started.
    var restsAt: TimeInterval? {
        if let replayedAt {
            return replayedAt
                + (isOn
                    ? MakeRoomPicture.makesRoomAt + MakeRoomPicture.leg(on: true)
                    : MakeRoomPicture.landsAt)
        }
        return pressedAt.map { $0 + MakeRoomPicture.leg(on: isOn) }
    }

    private func level(at now: TimeInterval) -> Double {
        if let replayedAt {
            guard isOn else { return 0 }
            return eased(now - replayedAt - MakeRoomPicture.makesRoomAt)
        }
        guard let pressedAt else { return from }
        return from + ((isOn ? 1 : 0) - from) * eased(now - pressedAt)
    }

    /// The board's own easings (SalienceClock): out on the way on, in and out on the way off.
    private func eased(_ elapsed: TimeInterval) -> Double {
        let t = min(1, max(0, elapsed / MakeRoomPicture.leg(on: isOn)))
        return isOn ? 1 - (1 - t) * (1 - t) * (1 - t) : t * t * (3 - 2 * t)
    }
}

/// The picture's colours on a ground: your colour for the word, the friends' own for theirs.
struct MakeRoomPaint: Equatable, Sendable {
    let ground: GridGround
    let you: RGBColor
    let style: BoardMarkStyle

    /// A friend's dot, as a share of the square's side.
    static let dotRadius: Double = 0.18

    /// A friend's coat: the board's, drawn stronger so a glance finds it.
    private var coat: Double { ground.isDark ? 0.26 : 0.17 }
    /// The word's light tint, likewise.
    private var light: Double { ground.isDark ? 0.13 : 0.10 }

    func square(_ square: Int, _ frame: MakeRoomPicture.Frame) -> RGBColor {
        let plain = ground.board.cell
        if MakeRoomPicture.named.contains(square) {
            guard case .tinted(let level) = frame.named else { return plain }
            return plain.mixed(
                toward: you, amount: light + (style.cursorAlpha - light) * level)
        }
        guard let friend = friend(square) else { return plain }
        return plain.mixed(toward: friend, amount: coat * frame.friends)
    }

    /// A friend's dot on their square, or nil where nobody is.
    func dot(_ square: Int, _ frame: MakeRoomPicture.Frame) -> RGBColor? {
        friend(square).map {
            self.square(square, frame).mixed(toward: $0, amount: frame.friends)
        }
    }

    /// The word's number: quiet ink, as strong as the tint under it needs.
    func number(on square: RGBColor) -> RGBColor {
        FlarePaint.pencil(onWash: square, ground: ground)
    }

    private func friend(_ square: Int) -> RGBColor? {
        MakeRoomPicture.friends.first { $0.square == square }
            .map { ground.rosterColor($0.color) }
    }
}
