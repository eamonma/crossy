// What is where at a moment, as plain data in the order it is painted.

import CrossyProtocol

/// In squares and degrees: where a thing's middle is, or a prop's own 0 0, and how it is turned and grown there.
public struct StagePose: Sendable, Hashable {
    public let x: Double
    public let y: Double
    public let turn: Double
    public let size: Double

    public init(x: Double, y: Double, turn: Double, size: Double) {
        self.x = x
        self.y = y
        self.turn = turn
        self.size = size
    }
}

public enum StageFace: String, Sendable, CaseIterable {
    case serif, tall, typed, heavy, italic, plain
}

/// A scrap of a magazine behind a letter. Its corners are from the letter's middle.
public struct StageScrap: Sendable, Hashable {
    public let color: String
    public let face: StageFace
    public let corners: [StagePlace]

    /// Each color of paper, and what is printed on it.
    private static let papers = [
        ("#f6efdc", "#1b1a18"), ("#d8352a", "#fff7e8"), ("#1d2a4d", "#f8e7b8"), ("#f4c02e", "#1b1a18"),
        ("#cfe0dd", "#122a2c"), ("#f0a8b8", "#391019"),
    ]
    static func printed(_ n: Int) -> String { papers[5 * n % 6].1 }

    init(_ n: Int) {
        func off(_ k: Int) -> Double { (Double((73 * n + 41 * k) % 17) / 17 - 0.5) * 0.16 }
        color = Self.papers[5 * n % 6].0
        face = StageFace.allCases[7 * n % 6]
        corners = [(-1.0, -1.0), (1, -1), (1, 1), (-1, 1)].enumerated().map { i, at in
            StagePlace(0.46 * at.0 + off(2 * i + 1), 0.46 * at.1 + off(2 * i + 2))
        }
    }
}

public struct StageEyes: Sendable, Hashable {
    /// How high they are, and how wide.
    public let open: Double
    public let wide: Double
    /// Which way, as a step of 1, or none.
    public let look: StagePlace
}

public struct StagePainted: Sendable, Hashable {
    public enum What: Sendable, Hashable {
        case letter(String, ink: StageInk, paper: StageScrap?)
        /// A black square. A nil color is the app's own black, and `round` is how round its corners are.
        case square(color: String?, round: Double, eyes: StageEyes?)
        case prop([StageProp.Shape])
        case dark(torch: StageEvent.Torch?)
    }

    /// Which square of the grid, row by row, or which prop.
    public let n: Int
    public let at: StagePose
    public let see: Double
    public let what: What

    public init(n: Int, at: StagePose, see: Double, what: What) {
        self.n = n
        self.at = at
        self.see = see
        self.what = what
    }
}

public struct StageScene: Sendable, Hashable {
    public struct Paper: Sendable, Hashable {
        public let n: Int
        public let color: String
    }

    /// How far the whole board has gone, and its turn and size about its middle.
    public let board: StagePose
    /// The letters' squares whose paper has a color.
    public let cells: [Paper]
    /// The first lies lowest.
    public let painted: [StagePainted]
}
