// A show: what a board puts on by itself once its puzzle is solved (PROTOCOL.md section 12, "A show";
// vectors/stage/README.md has every rule). Types alone: CrossyStage reads one and works out what is where. The twin of
// packages/protocol/src/stage.ts. A show is an answer, and only a completed game tells one (INV-6).

/// In squares from the grid's top left corner, both from 0.
public struct StagePlace: Sendable, Hashable {
    public let x: Double
    public let y: Double

    public init(_ x: Double, _ y: Double) {
        self.x = x
        self.y = y
    }
}

public enum StageEase: String, Sendable, CaseIterable {
    case even, glide, settle, past, fall, rush
}

public enum StageSound: String, Sendable, CaseIterable {
    case step, pluck, pop, bell, honk, squeak, tick, tock, thud, paper, creak, whoosh, splash, drone
}

/// Something that is not on the board until it is seen. Its own 0 0 stands at `at`.
public struct StageProp: Sendable, Hashable {
    /// A filled path, or one that is drawn along with a `line` this wide. Both in squares.
    public struct Shape: Sendable, Hashable {
        public let path: String
        public let color: String
        public let line: Double?

        public init(path: String, color: String, line: Double? = nil) {
            self.path = path
            self.color = color
            self.line = line
        }
    }

    public let id: String
    public let at: StagePlace
    public let shapes: [Shape]

    public init(id: String, at: StagePlace, shapes: [Shape]) {
        self.id = id
        self.at = at
        self.shapes = shapes
    }
}

/// One thing that happens, from a time and for a time, in seconds. What it changes holds until it is said anew.
public struct StageEvent: Sendable, Hashable {
    /// A place, or an actor by name.
    public enum Target: Sendable, Hashable {
        case place(StagePlace)
        case actor(String)
    }
    public struct Torch: Sendable, Hashable {
        public let at: StagePlace
        public let wide: Double

        public init(at: StagePlace, wide: Double) {
            self.at = at
            self.wide = wide
        }
    }

    public let at: Double
    public var takes: Double
    public var who: [String] = []
    public var to: StagePlace?
    public var row: Double?
    public var by: StagePlace?
    public var hop: Double?
    public var turn: Double?
    public var swing: Double?
    public var pivot: Target?
    public var size: Double?
    public var see: Double?
    public var shake: Double?
    public var glow: Double?
    public var color: String?
    public var eyes: Double?
    public var look: Target?
    public var paper: Double?
    public var each: Double?
    public var ease: StageEase?
    public var dark: Double?
    public var torch: Torch?
    public var sound: StageSound?
    public var note: Int?

    public init(at: Double, takes: Double) {
        self.at = at
        self.takes = takes
    }
}

public struct StageShow: Sendable, Hashable {
    public let props: [StageProp]
    public let events: [StageEvent]
    /// When everything starts to go back to its place, in seconds.
    public let home: Double
    /// The one moment that stands for the whole, for whoever asks for less motion. In seconds.
    public let still: Double

    public init(props: [StageProp], events: [StageEvent], home: Double, still: Double) {
        self.props = props
        self.events = events
        self.home = home
        self.still = still
    }
}
