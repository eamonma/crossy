// The endgame's one bar (owner ruling 2026-12-12). The bar belongs to the room, not to a view:
// Paper, Story and the list read the same bar, full width inside 16 pt margins, on Paper's
// baseline (two points over the home indicator's band, where iOS floats its own bars), one
// height. Story rises between the board and the bar and stops above it; a pull down moves the
// sheet and never the bar.
//
// Two pieces of glass. React is a circle at the leading edge, in the same frame in every view:
// it never moves and is never drawn twice. The transport beside it morphs in place as a word
// opens or closes: Paper's speed, previous, play and next; Story's play and tape; the list's
// previous and next. The faces change in place, one cross-fade; nothing slides across the bar
// (owner, 2026-12-13: play does not travel).
// Opening the fan from the circle divides the transport's glass into the five keys, the verb
// row's grammar.
//
// Pure: the frames, the faces' places and the finger's key, so the drawing (EndgameDockView)
// and the hit tests cannot disagree.

import CoreGraphics
import CrossyDesign

/// The bar's frames, in the space it was measured in (the room's, or the bar's own: `local`).
struct EndgameDock: Equatable {
    /// The margin either side, and the space between the circle and the transport.
    static let margin: CGFloat = 16
    static let gap: CGFloat = 8
    /// The space between the five keys of an open fan, and how near glass must come to blend
    /// (less than the gap, so the divided keys stand apart).
    static let keyGap: CGFloat = 6
    static let blend: CGFloat = 2
    /// Where Story stops, short of the bar's top.
    static let clear: CGFloat = 6
    /// Paper's speed: its lead from the capsule's curve, and its slot.
    static let speedLead: CGFloat = 4
    static let speedWidth: CGFloat = 60

    let bar: CGRect

    init(bar: CGRect) {
        self.bar = bar
    }

    /// The bar on a page: Paper's baseline over the home indicator's band, whatever the text size.
    init(page: EndgamePageFrame, numbers: EndgamePaperNumbers = .ios) {
        let height = numbers.transport
        let frame = page.frame
        bar = CGRect(
            x: frame.minX + Self.margin,
            y: frame.maxY - page.safeBottom - numbers.transportLift - height,
            width: max(0, frame.width - Self.margin * 2), height: height)
    }

    var corner: CGFloat { bar.height / 2 }

    /// The react circle, at the bar's leading edge.
    var react: CGRect { CGRect(x: bar.minX, y: bar.minY, width: bar.height, height: bar.height) }

    /// The transport: the rest of the bar past one gap.
    var transport: CGRect {
        let x = react.maxX + Self.gap
        return CGRect(x: x, y: bar.minY, width: max(0, bar.maxX - x), height: bar.height)
    }

    /// A word up on the TV (RoomFollower.folds): the room's play key alone, a circle the bar's
    /// height in the bar's middle, in place of react and the transport.
    var foldKey: CGRect {
        CGRect(x: bar.midX - bar.height / 2, y: bar.minY, width: bar.height, height: bar.height)
    }

    /// The same bar with its origin at the bar's top leading corner: the view's own space.
    var local: EndgameDock { EndgameDock(bar: CGRect(origin: .zero, size: bar.size)) }

    // MARK: The faces

    /// What the transport holds.
    enum Faces: Equatable {
        /// Speed, previous, play, next.
        case paper
        /// Play and the tape.
        case story
        /// Previous and next: the list, where nothing plays.
        case steps
    }

    /// The transport's faces: Story's while a word is open, until its close commits. A pull down
    /// keeps them (a morph runs on release, never under a finger); the close's commit morphs them
    /// back while the sheet is still on its way down.
    static func faces(wordOpen: Bool, closing: Bool, steps: Bool) -> Faces {
        if wordOpen, !closing { return .story }
        return steps ? .steps : .paper
    }

    /// Paper's faces in the transport's own space: the speed at the leading end, a hairline, then
    /// previous, play and next sharing the rest.
    struct PaperFaces: Equatable {
        let speed: CGRect
        /// The hairline's x.
        let rule: CGFloat
        let previous: CGRect
        let play: CGRect
        let next: CGRect

        init(width: CGFloat, height: CGFloat) {
            speed = CGRect(x: EndgameDock.speedLead, y: 0, width: EndgameDock.speedWidth, height: height)
            rule = speed.maxX
            let start = rule + 1
            let cell = max(0, width - start) / 3
            previous = CGRect(x: start, y: 0, width: cell, height: height)
            play = CGRect(x: start + cell, y: 0, width: cell, height: height)
            next = CGRect(x: start + cell * 2, y: 0, width: cell, height: height)
        }
    }

    /// Story's faces: play leads, the tape takes the rest short of the capsule's trailing curve.
    struct StoryFaces: Equatable {
        static let play: CGFloat = 50
        static let trailing: CGFloat = 14

        let play: CGRect
        let tape: CGRect

        init(width: CGFloat, height: CGFloat) {
            play = CGRect(x: 0, y: 0, width: Self.play, height: height)
            tape = CGRect(
                x: Self.play, y: 0, width: max(0, width - Self.play - Self.trailing), height: height)
        }
    }

    /// The list's faces: previous and next, halves either side of a hairline.
    struct StepFaces: Equatable {
        let previous: CGRect
        let rule: CGFloat
        let next: CGRect

        init(width: CGFloat, height: CGFloat) {
            rule = width / 2
            previous = CGRect(x: 0, y: 0, width: max(0, rule - 0.5), height: height)
            next = CGRect(x: rule + 0.5, y: 0, width: max(0, width - rule - 0.5), height: height)
        }
    }

    // MARK: The change of faces

    /// How the faces change as a word opens or closes: in place, never across the bar. Play sits
    /// in Paper's middle and at Story's lead, and moving it between the two read as motion with no
    /// meaning (owner, device review 2026-12-13), so each face fades where it stands.
    struct FacesChange: Equatable {
        enum Fade: Equatable {
            /// The chrome spring's timing: a quick cross-fade with no overshoot.
            case chrome
            /// A plain fade over these seconds: Reduce Motion's.
            case plain(Double)

            /// The chrome spring's response, in seconds.
            var response: Double { Motion.Springs.chromeResponse }
        }

        /// Whether a face slides from its place in one view to its place in the other. Never.
        let travels: Bool
        let fade: Fade
    }

    static func facesChange(reduceMotion: Bool) -> FacesChange {
        FacesChange(travels: false, fade: reduceMotion ? .plain(0.15) : .chrome)
    }

    // MARK: Divided

    /// The transport divided in two, a key's gap apart (the remote stepped out: Back to the room
    /// and Play from here), the fan's grammar.
    var halves: (left: CGRect, right: CGRect) {
        let w = max(0, (transport.width - Self.keyGap) / 2)
        return (
            CGRect(x: transport.minX, y: bar.minY, width: w, height: bar.height),
            CGRect(x: transport.minX + w + Self.keyGap, y: bar.minY, width: w, height: bar.height)
        )
    }

    // MARK: The fan

    private func keyWidth(count: Int) -> CGFloat {
        let n = CGFloat(max(1, count))
        return max(0, (transport.width - Self.keyGap * (n - 1)) / n)
    }

    /// An emoji key's frame: riding inside the transport's glass while closed, its own place
    /// across the transport while open.
    func slotFrame(_ index: Int, open: Bool, count: Int = 5) -> CGRect {
        guard open else { return transport }
        let w = keyWidth(count: count)
        return CGRect(
            x: transport.minX + CGFloat(index) * (w + Self.keyGap), y: bar.minY, width: w,
            height: bar.height)
    }

    /// The transport's own glass: the whole transport while closed; gathered into the middle key
    /// while the five stand, so it never fills the gaps between them.
    func glass(open: Bool, count: Int = 5) -> CGRect {
        open ? slotFrame(max(0, count - 1) / 2, open: true, count: count) : transport
    }

    /// The key under a finger, through the open geometry from the first touch: the fan's slack
    /// above and below and past its trailing end. The circle is no key.
    func slot(at point: CGPoint, count: Int = 5) -> Int? {
        guard count > 0 else { return nil }
        let slack = ReactionFanLayout.holdSlack
        guard point.y >= bar.minY - slack, point.y <= bar.maxY + slack,
            point.x >= transport.minX - Self.gap / 2, point.x <= transport.maxX + slack
        else { return nil }
        let w = keyWidth(count: count)
        let index = Int(((point.x - transport.minX) / (w + Self.keyGap)).rounded(.down))
        return min(max(index, 0), count - 1)
    }
}
