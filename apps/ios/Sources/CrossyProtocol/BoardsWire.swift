// A dressed puzzle's boards (PROTOCOL.md section 12, "A strip of boards"; vectors/boards/README.md has every rule).
// Types alone: CrossyBoards reads them and works out where everything is. The twin of packages/protocol/src/boards.ts.

// MARK: - A drawing

/// One value, or several that a mark passes through, evenly spaced.
public enum BoardTrack: Sendable, Hashable {
    case one(Double)
    case values([Double])
}

/// Where a mark is drawn: `[x, y, turn, size, late]`, as many of them as were said. Two at the least.
public struct BoardPlace: Sendable, Hashable {
    public let said: [Double]

    public init(_ said: [Double]) { self.said = said }

    public var x: Double { said[0] }
    public var y: Double { said[1] }
    public var turn: Double { said.count > 2 ? said[2] : 0 }
    public var size: Double { said.count > 3 ? said[3] : 1 }
    /// Moves the mark's part of the way.
    public var late: Double { said.count > 4 ? said[4] : 0 }
}

public enum BoardEase: String, Sendable, CaseIterable {
    case even, gentle, settle, past
}

/// From when to when, in parts of the whole.
public struct BoardPart: Sendable, Hashable {
    public let from: Double
    public let to: Double

    public init(_ from: Double, _ to: Double) {
        self.from = from
        self.to = to
    }

    public static let whole = BoardPart(0, 1)
}

/// What a drawing is made of: a path that is filled or drawn along, soft light this far out, or a group of marks.
public struct BoardMark: Sendable, Hashable {
    public indirect enum Ink: Sendable, Hashable {
        /// One of the drawing's paths, by number.
        case path(Int)
        case glow(Double)
        case marks([BoardMark])
    }

    public var ink: Ink
    /// Counts into the thing's colors.
    public var color: BoardTrack?
    public var line: BoardTrack?
    /// The ends of its line are cut off square.
    public var cut = false
    public var see: BoardTrack?
    /// Every place it is drawn at. One, where its own numbers say, when there are none.
    public var at: [BoardPlace]?
    /// The path it is seen inside of.
    public var inside: Int?
    public var x: BoardTrack?
    public var y: BoardTrack?
    public var turn: BoardTrack?
    public var size: BoardTrack?
    /// Which part of `state` it moves in.
    public var when: BoardPart?
    public var ease: BoardEase?

    public init(_ ink: Ink) { self.ink = ink }
}

public struct BoardDrawing: Sendable, Hashable {
    /// What is laid on the frame: nothing outside it is drawn.
    public struct Box: Sendable, Hashable {
        public let x: Double
        public let y: Double
        public let w: Double
        public let h: Double

        public init(x: Double, y: Double, w: Double, h: Double) {
            self.x = x
            self.y = y
            self.w = w
            self.h = h
        }
    }

    public let box: Box
    public let paths: [String]
    public let marks: [BoardMark]

    public init(box: Box, paths: [String], marks: [BoardMark]) {
        self.box = box
        self.paths = paths
        self.marks = marks
    }
}

/// By day and by night, `#rrggbb`, as many of one as of the other.
public struct BoardColors: Sendable, Hashable {
    public let day: [String]
    public let night: [String]

    public init(day: [String], night: [String]) {
        self.day = day
        self.night = night
    }
}

/// Which squares something keeps to. Without it, it is drawn wherever it lies.
public enum BoardSquaresKept: String, Sendable, Codable, CaseIterable {
    case black, open
}

// MARK: - The first board, which everybody is sent

/// A layer of `ClientPuzzle.art` that is drawn from shapes, beside `ArtLayer`, which is a picture. Nothing in it
/// moves: what everybody is sent says nothing of how a board will end (INV-6).
public struct DrawnLayer: Sendable, Hashable {
    public let drawing: BoardDrawing
    public let colors: BoardColors
    public let alt: String?
    public let frame: ArtFrame
    public let on: BoardSquaresKept?
    public let strength: Double?

    public init(
        drawing: BoardDrawing, colors: BoardColors, alt: String?, frame: ArtFrame, on: BoardSquaresKept? = nil,
        strength: Double? = nil
    ) {
        self.drawing = drawing
        self.colors = colors
        self.alt = alt
        self.frame = frame
        self.on = on
        self.strength = strength
    }
}

/// A layer of `ClientPuzzle.art`, whatever draws it.
public enum DressedLayer: Sendable, Hashable {
    case picture(ArtLayer)
    case drawn(DrawnLayer)

    public var frame: ArtFrame {
        switch self {
        case .picture(let layer): layer.frame
        case .drawn(let layer): layer.frame
        }
    }
    public var alt: String? {
        switch self {
        case .picture(let layer): layer.alt
        case .drawn(let layer): layer.alt
        }
    }
    public var on: BoardSquaresKept? {
        switch self {
        case .picture(let layer): layer.on
        case .drawn(let layer): layer.on
        }
    }
    public var strength: Double? {
        switch self {
        case .picture(let layer): layer.strength
        case .drawn(let layer): layer.strength
        }
    }
}

// MARK: - The strip

/// How something comes or goes. Anything but `once` is over the squares, one after another.
public enum BoardWay: String, Sendable, CaseIterable {
    case once, top, foot, left, right, centre, scatter
}

public struct StripThing: Sendable, Hashable {
    public enum Body: Sendable, Hashable {
        case drawing(BoardDrawing)
        /// The hash of a maker's own picture.
        case picture(String)
    }
    /// What it lies over. Without it, it is under both.
    public enum Over: String, Sendable, CaseIterable {
        case dark, letters
    }

    public let id: String
    public let body: Body
    public let on: BoardSquaresKept?
    public let over: Over?
    /// How long its own way takes, for working out what a maker has not said. It is never sent.
    public let ms: Double?

    public init(id: String, body: Body, on: BoardSquaresKept? = nil, over: Over? = nil, ms: Double? = nil) {
        self.id = id
        self.body = body
        self.on = on
        self.over = over
        self.ms = ms
    }

    public var drawing: BoardDrawing? {
        if case .drawing(let drawing) = body { drawing } else { nil }
    }
    public var picture: String? {
        if case .picture(let hash) = body { hash } else { nil }
    }
}

/// What a board says of a thing. What it does not say is as on the board before.
public struct StripThingChange: Sendable, Hashable {
    public var shown: Double?
    public var way: BoardWay?
    public var state: Double?
    public var strength: Double?
    public var colors: BoardColors?
    public var frame: ArtFrame?
    public var alt: String?
    /// Of this board alone.
    public var when: BoardPart?
    public var moves: BoardPart?

    public init() {}
}

public struct StripSquares: Sendable, Hashable {
    public let cells: [Int]
    /// One after another as they are listed, where it is not said.
    public let way: BoardWay?
    public var when: BoardPart?
    /// What the letters of `lit` spell.
    public let line: String?

    public init(cells: [Int], way: BoardWay? = nil, when: BoardPart? = nil, line: String? = nil) {
        self.cells = cells
        self.way = way
        self.when = when
        self.line = line
    }
}

public struct StripBoard: Sendable, Hashable {
    public struct Dark: Sendable, Hashable {
        public let to: Double
        public var when: BoardPart?

        public init(to: Double, when: BoardPart? = nil) {
            self.to = to
            self.when = when
        }
    }

    /// How long it takes to come from the board before, and how long it then stays.
    public var ms: Double?
    public var hold: Double?
    public var things: [String: StripThingChange] = [:]
    public var dark: Dark?
    /// The squares whose letters have left, and those whose letters shine.
    public var gone: StripSquares?
    public var lit: StripSquares?

    public init() {}
}

/// Two boards or more: people solve on the first, and the puzzle ends on the last. A whole strip is an answer, and
/// only a completed game tells it (INV-6).
public struct BoardStrip: Sendable, Hashable {
    public let things: [StripThing]
    public let boards: [StripBoard]

    public init(things: [StripThing], boards: [StripBoard]) {
        self.things = things
        self.boards = boards
    }
}
