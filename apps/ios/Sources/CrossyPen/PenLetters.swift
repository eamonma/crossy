// Cutting what a pen draws into letters: which square each is in, when it is finished, and what is rubbed out. It is given
// lines as they come and told when the pen has been up a while, and says what came of them. Pure: it has no clock, reads no
// letter and changes no board.

public struct PenLetters: Equatable, Sendable {
    public enum Event: Equatable, Sendable {
        /// The pen is writing in this square.
        case stands(on: Int)
        /// A whole letter, in squares from its own square's corner.
        case letter([PenStroke], in: Int)
        case rubbedOut([Int], by: PenStroke)
        /// A line that is part of no letter.
        case nothing(PenStroke)
    }

    public struct Letter: Equatable, Sendable {
        public let square: Int
        /// In squares from its corner.
        public var strokes: [PenStroke]
    }

    /// What there is on the board now, which a pen cannot know.
    public struct Board {
        /// There is something in the square to rub out.
        let isFull: (Int) -> Bool
        /// The square still holds the last letter written there by this pen.
        let stands: (Int) -> Bool

        public init(isFull: @escaping (Int) -> Bool, stands: @escaping (Int) -> Bool) {
            (self.isFull, self.stands) = (isFull, stands)
        }
    }

    /// The pen is up this long and the letter is finished. Inside a letter one person was up 0.09 s as a rule, and 0.4 once
    /// in 133 times.
    public static let pause = 0.42
    /// And this long and they are not in the middle of a word. The board may change size then, and a line that is begun
    /// while it does is bent, so it is well past the time between two letters.
    public static let rest = 1.2

    public let grid: PenGrid
    /// The letter under way.
    public private(set) var open: Letter?
    /// The last letter in each square, for a bar that is put in late.
    private var last: [Int: [PenStroke]] = [:]

    public init(grid: PenGrid) { self.grid = grid }

    /// A line on its way, in squares from the board's corner.
    public mutating func draws(_ stroke: PenStroke) -> [Event] {
        var events: [Event] = []
        if let open, grid.hasLeft(open.square, for: stroke) { events += finishes() }
        // The clue is there before the letter is.
        if stroke.length > 0.2, !PenGrid.isTooLarge(stroke), let square = grid.square(of: stroke, open: open?.square) {
            events.append(.stands(on: square))
        }
        return events
    }

    /// The pen is up, and the line is whole.
    public mutating func drew(_ stroke: PenStroke, on board: Board) -> [Event] {
        if PenGrid.isScribble(stroke) { return rubs(stroke, on: board) }
        guard !PenGrid.isTooLarge(stroke), let square = grid.square(of: stroke, open: open?.square) else {
            return [.nothing(stroke)]
        }
        var events: [Event] = []
        if let open, open.square != square { events += finishes() }
        let corner = grid.corner(of: square)
        let own = stroke.moved(by: -corner.x, -corner.y)
        if open != nil {
            open?.strokes.append(own)
        } else if let before = last[square], PenGrid.isAddition(own, to: before), board.stands(square) {
            open = Letter(square: square, strokes: before + [own])
        } else {
            open = Letter(square: square, strokes: [own])
        }
        return events + [.stands(on: square)]
    }

    /// The pen has been up for `pause`, or the pen is being put away.
    public mutating func finishes() -> [Event] {
        guard let open else { return [] }
        self.open = nil
        last[open.square] = open.strokes
        return [.letter(open.strokes, in: open.square)]
    }

    /// What is under way is no letter after all.
    public mutating func drops() -> Letter? {
        defer { open = nil }
        return open
    }

    private mutating func rubs(_ stroke: PenStroke, on board: Board) -> [Event] {
        let squares = grid.squares(under: stroke).filter { $0 == open?.square || board.isFull($0) }
        guard let first = squares.first else { return [.nothing(stroke)] }
        var events: [Event] = []
        if let open {
            // A letter somewhere else is finished, as it is when a letter is begun somewhere else.
            if squares.contains(open.square) { self.open = nil } else { events += finishes() }
        }
        for square in squares { last[square] = nil }
        return events + [.stands(on: first), .rubbedOut(squares, by: stroke)]
    }
}
