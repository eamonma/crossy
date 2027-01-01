// One moment of a show as this app lays it on a board: what is no longer as the board has it, and nothing else, so a
// show that moves ten letters of two hundred draws ten. Pure. The twin of apps/web/src/art/ending/stagePainter.ts.
//
//   floor   the squares that are not as the board has them, each of which is drawn whole
//   over    what has left its square, the dark, and what is above the dark, the lowest first

import CoreGraphics
import CrossyProtocol
import CrossyStage

struct ShowMoment: Equatable {
    /// A square that is not as the board has it.
    struct Square: Equatable {
        let cell: Int
        /// Its paper, where somebody colored it.
        let paper: String?
        /// How much of its number is seen.
        let counts: Double
        /// Who stands in it, in place.
        let who: StagePainted?
    }

    /// How the whole board is turned, and how large it is, about its middle.
    let board: StagePose
    let floor: [Square]
    let over: [StagePainted]

    private static let hair = 1e-4
    /// Half of the diagonal of a square, and a hair for what is drawn at its edge.
    private static let reach = 0.78
    /// A number whose letter has left is still there, and hardly.
    static let least = 0.2

    /// As far past the grid as anything of a show is seen, in squares.
    static let far = 4.0
    /// And as a letter or a black square is, whole for the first of these.
    private static let gone = 2.2

    init(_ scene: StageScene, on puzzle: GridPuzzle, isDay: Bool) {
        board = scene.board
        // Whoever stands in its own square can be drawn there. Somebody at rest who is over what has left its place
        // stays over it.
        var resting: [Int: StagePainted] = [:]
        var over: [StagePainted] = []
        var moved: [StagePose] = []
        var isCovered = false
        var counts: [Int: Double] = [:]
        for one in scene.painted {
            if case .letter = one.what {
                let there = one.see * (1 - Self.away(one.at, from: Self.middle(one.n, puzzle)))
                counts[one.n] = (max(Self.least, there) * 20).rounded() / 20
            }
            if one.isStuff {
                isCovered = true
            } else if !isCovered, Self.isAtRest(one, puzzle) {
                let isUnder = moved.allSatisfy {
                    hypot($0.x - one.at.x, $0.y - one.at.y) > Self.reach * (1 + $0.size)
                }
                if isUnder {
                    resting[one.n] = one
                    continue
                }
            } else if !isCovered {
                moved.append(one.at)
            }
            if one.isStuff {
                over.append(one)
            } else {
                // Whoever stages a show has the board before them and not the page under it. So what is sent off the
                // board leaves the page as it goes, and does not lie about on it.
                let see = one.see * Self.near(one.at, puzzle)
                if see > 0 { over.append(one.seen(see)) }
            }
        }
        self.over = over

        let papers = scene.cells.reduce(into: [Int: String]()) { $0[$1.n] = $1.color }
        floor = (0..<puzzle.cellCount).compactMap { cell in
            let (one, paper) = (resting[cell], papers[cell])
            if let one, one.see == 1, paper == nil, one.ownColor(isDay: isDay) == nil { return nil }
            return Square(cell: cell, paper: paper, counts: counts[cell] ?? Self.least, who: one)
        }
    }

    /// Everything is as the board has it.
    var isRest: Bool { floor.isEmpty && over.isEmpty && board == Self.home }
    static let home = StagePose(x: 0, y: 0, turn: 0, size: 1)

    /// How far a letter is from how it stands at rest, 0 to 1. On the board it stands low in its square, clear of the
    /// number, and one that turns or grows has to do so about its own middle.
    static func away(_ at: StagePose, from home: CGPoint) -> Double {
        min(1, max(hypot(at.x - home.x, at.y - home.y) / 0.6, abs(at.size - 1) / 0.25, abs(at.turn) / 20))
    }
    static func middle(_ cell: Int, _ puzzle: GridPuzzle) -> CGPoint {
        CGPoint(x: Double(cell % puzzle.cols) + 0.5, y: Double(cell / puzzle.cols) + 0.5)
    }

    private static func near(_ at: StagePose, _ puzzle: GridPuzzle) -> Double {
        let past = max(-at.x, at.x - Double(puzzle.cols), -at.y, at.y - Double(puzzle.rows))
        return min(1, max(0, (gone - past) / (gone - 1)))
    }
    private static func isAtRest(_ one: StagePainted, _ puzzle: GridPuzzle) -> Bool {
        let home = middle(one.n, puzzle)
        guard abs(one.at.x - home.x) < hair, abs(one.at.y - home.y) < hair, abs(one.at.turn) < hair,
            abs(one.at.size - 1) < hair
        else { return false }
        switch one.what {
        case .letter(_, _, let paper): return paper == nil
        case .square(_, let round, let eyes): return round == 0 && eyes == nil
        default: return false
        }
    }
}

extension StagePainted {
    /// It belongs to the show and not to a square.
    fileprivate var isStuff: Bool {
        switch what {
        case .prop, .dark: true
        case .letter, .square: false
        }
    }
    fileprivate func ownColor(isDay: Bool) -> String? {
        switch what {
        case .letter(_, let ink, _): isDay ? ink.day : ink.night
        case .square(let color, _, _): color
        default: nil
        }
    }
    fileprivate func seen(_ see: Double) -> StagePainted {
        see == self.see ? self : StagePainted(n: n, at: at, see: see, what: what)
    }
}

/// How much room a show may want on each side, in squares. Much of what it says is relative, so this is at most.
extension StageShow {
    var reach: Double {
        if !props.isEmpty { return ShowMoment.far }
        return events.reduce(0) { most, event in
            if event.to != nil || event.swing != nil { return ShowMoment.far }
            if event.who.contains("board"), (event.turn ?? 0) != 0 || (event.size ?? 1) > 1 { return ShowMoment.far }
            let goes = max(0, abs(event.by?.x ?? 0), abs(event.by?.y ?? 0))
            return min(
                ShowMoment.far, max(most, goes + (event.hop ?? 0) + (event.size ?? 1) + (event.shake ?? 0)))
        }
    }
}
