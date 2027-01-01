// A strip of boards: what each has, and where everything is at a given millisecond. A change holds from its board on,
// until a later board changes the same property.

import CrossyProtocol

/// A thing on a board, or at one moment. What is drawn for it is found by its id.
public struct ThingAt: Sendable, Hashable {
    public let id: String
    public var shown: Double
    public var way: BoardWay
    public var state: Double
    public var strength: Double
    public var colors: BoardColors?
    public var frame: ArtFrame

    public init(
        id: String, shown: Double = 1, way: BoardWay = .once, state: Double = 0, strength: Double = 1,
        colors: BoardColors? = nil, frame: ArtFrame
    ) {
        self.id = id
        self.shown = shown
        self.way = way
        self.state = state
        self.strength = strength
        self.colors = colors
        self.frame = frame
    }
}

/// A square, and how far its letter has gone or how brightly it shines.
public struct SquareAt: Sendable, Hashable {
    public let cell: Int
    public let p: Double
}

public struct BoardMoment: Sendable, Hashable {
    /// The board that is there, or on its way.
    public var k: Int
    /// What is there, the lowest first.
    public var things: [ThingAt]
    public var dark: Double
    public var gone: [SquareAt]
    public var lit: [SquareAt]

    public init(k: Int = 0, things: [ThingAt] = [], dark: Double = 0, gone: [SquareAt] = [], lit: [SquareAt] = []) {
        self.k = k
        self.things = things
        self.dark = dark
        self.gone = gone
        self.lit = lit
    }
}

/// All that is on one board, its own and what holds from the boards before.
public struct BoardOn: Sendable, Hashable {
    public let things: [ThingAt]
    /// The maker's words for each of them.
    public let alts: [String?]
    public let dark: Double
    public let gone: [Int]
    public let lit: [Int]
    public let line: String?
}

/// What has been said of a thing by some board, whether or not it is there.
struct Held {
    var shown = 0.0
    var way = BoardWay.once
    var state = 0.0
    var strength = 1.0
    var colors: BoardColors?
    var frame: ArtFrame?
    var alt: String?

    mutating func take(_ said: StripThingChange) {
        shown = said.shown ?? shown
        way = said.way ?? way
        state = said.state ?? state
        strength = said.strength ?? strength
        colors = said.colors ?? colors
        frame = said.frame ?? frame
        alt = said.alt ?? alt
    }

    /// Nil for one that is not there.
    func thing(_ id: String) -> ThingAt? {
        guard shown > 0, let frame else { return nil }
        return ThingAt(
            id: id, shown: shown, way: way, state: state, strength: strength, colors: colors, frame: frame)
    }
}

extension BoardStrip {
    /// How long a board takes to come, where nothing says.
    static let ms = 1000.0

    func held(_ thing: StripThing, _ k: Int) -> Held {
        var held = Held()
        for i in 0...k {
            guard var said = boards[i].things[thing.id] else { continue }
            // What the first board says that is never on it: it would take a letter, or tell of the end.
            if i == 0, let shown = said.shown { said.shown = shown > 0 && thing.over != .letters ? 1 : 0 }
            held.take(said)
        }
        return held
    }

    /// The last board up to `k` that says something of the letters or the light. The first never does.
    private func lastSaid<Said>(_ k: Int, _ key: KeyPath<StripBoard, Said?>) -> Said? {
        boards.prefix(k + 1).dropFirst().last { $0[keyPath: key] != nil }?[keyPath: key]
    }

    public func board(_ k: Int) -> BoardOn {
        let lit = lastSaid(k, \.lit)
        let cells = lit?.cells ?? []
        let all = things.compactMap { thing in
            let held = held(thing, k)
            return held.thing(thing.id).map { ($0, held.alt) }
        }
        return BoardOn(
            things: all.map(\.0), alts: all.map(\.1), dark: lastSaid(k, \.dark)?.to ?? 0,
            gone: lastSaid(k, \.gone)?.cells ?? [], lit: cells, line: cells.isEmpty ? nil : lit?.line)
    }

    // MARK: - Along one clock

    /// The whole of it, in ms.
    public var length: Double {
        boards.dropFirst().reduce(0) { $0 + ($1.ms ?? Self.ms) + ($1.hold ?? 0) }
    }

    /// Where everything is, `ms` after the last letter landed.
    public func moment(at ms: Double, on grid: BoardGrid) -> BoardMoment {
        let last = boards.count - 1
        var (k, from) = (0, 0.0)
        // The board whose time it is: on its way until `ms` of its own, and then there until `hold` is over.
        while k < last, ms > from {
            k += 1
            let takes = (boards[k].ms ?? Self.ms) + (boards[k].hold ?? 0)
            if k == last || ms <= from + takes { break }
            from += takes
        }
        let board = boards[k]
        let takes = board.ms ?? Self.ms
        if k == 0 || ms - from >= takes { return still(k) }
        let p = (ms - from) / takes
        let (a, b) = (self.board(k - 1), self.board(k))
        return BoardMoment(
            k: k,
            things: things.compactMap { thing in
                Self.between(
                    held(thing, k - 1).thing(thing.id), held(thing, k), thing.id, board.things[thing.id], p)
            },
            dark: lerp(a.dark, b.dark, BoardEasing.gentle((board.dark?.when ?? .whole).along(p))),
            gone: Self.between(grid, a.gone, b.gone, board.gone, p),
            lit: Self.between(grid, a.lit, b.lit, board.lit, p))
    }

    private func still(_ k: Int) -> BoardMoment {
        let board = board(k)
        func whole(_ cells: [Int]) -> [SquareAt] { cells.map { SquareAt(cell: $0, p: 1) } }
        return BoardMoment(
            k: k, things: board.things, dark: board.dark, gone: whole(board.gone), lit: whole(board.lit))
    }

    private static func between(
        _ before: ThingAt?, _ held: Held, _ id: String, _ said: StripThingChange?, _ p: Double
    ) -> ThingAt? {
        let q = (said?.when ?? .whole).along(p)
        let moved = (said?.moves ?? said?.when ?? .whole).along(p)
        let after = held.thing(id)
        let shown = lerp(before?.shown ?? 0, after?.shown ?? 0, q)
        guard shown > 0, var thing = after ?? before else { return nil }
        thing.shown = shown
        thing.way = held.way
        // What goes, goes as it was. What comes is as it will be, its own way still to go.
        guard let after else { return thing }
        guard let before else {
            thing.state = after.state * moved
            return thing
        }
        let t = BoardEasing.gentle(q)
        thing.state = lerp(before.state, after.state, moved)
        thing.strength = lerp(before.strength, after.strength, t)
        thing.colors = mixed(before.colors, after.colors, q)
        let (a, b) = (before.frame, after.frame)
        thing.frame = ArtFrame(
            x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t))
        return thing
    }

    /// Where some go and some come, the going has this much of the time.
    private static let going = 0.25

    private static func between(
        _ grid: BoardGrid, _ was: [Int], _ now: [Int], _ said: StripSquares?, _ p: Double
    ) -> [SquareAt] {
        let q = (said?.when ?? .whole).along(p)
        let (wasThere, isThere) = (Set(was), Set(now))
        let leaving = was.filter { !isThere.contains($0) }
        let coming = now.filter { !wasThere.contains($0) }
        let both = !leaving.isEmpty && !coming.isEmpty
        let gone = clamp(both ? q / going : q)
        let come = clamp(both ? (q - going) / (1 - going) : q)
        var i = -1
        let there = now.map { cell -> SquareAt in
            guard !wasThere.contains(cell) else { return SquareAt(cell: cell, p: 1) }
            i += 1
            return SquareAt(cell: cell, p: grid.listed(coming, i, said?.way, come))
        }
        let left = leaving.map { SquareAt(cell: $0, p: 1 - BoardEasing.gentle(gone)) }
        return (there + left).filter { $0.p > 0 }
    }

    private static let lessMotionMs = 600.0
    /// Where somebody asks for less motion: how solid the last board is over the first. Nothing else changes.
    public static func lessMotion(at ms: Double) -> Double { BoardEasing.gentle(clamp(ms / lessMotionMs)) }
}
