// Snake on the settled pattern, as rules and nothing else (apps/web/src/slop/snake/snake.ts): no screen, no
// clock, and no chance of its own (a roll comes in). The black squares are walls and the edges wrap round. A
// crash costs the length and never the game, since the only thing at stake is where a cursor starts. Nothing
// here knows a letter.

public enum SnakeWay: Int, Sendable, CaseIterable {
    case up, right, down, left
    var back: SnakeWay { SnakeWay(rawValue: (rawValue + 2) % 4)! }
}

public enum SnakeTreat: Sendable, CaseIterable { case ham, shrimp, can }

public struct Snake: Sendable, Equatable {
    public struct Food: Sendable, Equatable {
        public let cell: Int
        public let treat: SnakeTreat
        public init(cell: Int, treat: SnakeTreat) {
            self.cell = cell
            self.treat = treat
        }
    }
    /// How long it is before it has eaten.
    public static let firstLength = 3

    public let size: Int
    let walls: Set<Int>
    /// Head first. A square can be in the list twice while the snake uncoils.
    public internal(set) var cells: [Int]
    /// Nil until the first swipe.
    public internal(set) var way: SnakeWay?
    var turns: [SnakeWay] = []
    /// Squares still to grow by.
    var grow = 0
    public internal(set) var food: [Food] = []
    public private(set) var best = Snake.firstLength
    /// It stands at a wall. One step's grace to turn, and then it is a crash.
    public private(set) var isStalled = false
    public private(set) var crashes = 0
    public private(set) var eaten = 0
    /// The squares the last crash cost, for showing the loss.
    public private(set) var lost: [Int] = []

    public init(size: Int, walls: Set<Int>, at start: Int? = nil, roll: () -> Double) {
        self.size = size
        self.walls = walls
        cells = []
        cells = Array(repeating: start ?? fairest(), count: Self.firstLength)
        feed(roll)
    }

    public func ahead(_ cell: Int, _ way: SnakeWay) -> Int {
        let row = cell / size
        let col = cell % size
        switch way {
        case .up: return ((row + size - 1) % size) * size + col
        case .down: return ((row + 1) % size) * size + col
        case .left: return row * size + (col + size - 1) % size
        case .right: return row * size + (col + 1) % size
        }
    }

    /// How many squares it can go that way before a wall.
    func run(_ cell: Int, _ way: SnakeWay) -> Int {
        var n = 0
        var at = ahead(cell, way)
        while n < size, !walls.contains(at) {
            n += 1
            at = ahead(at, way)
        }
        return n
    }

    /// The fairest square to begin on: whichever way is first, the wall is as far off as it can be.
    func fairest() -> Int {
        let middle = Double(size - 1) / 2
        var best = 0
        var score = -Double.infinity
        for cell in 0..<size * size where !walls.contains(cell) {
            let least = SnakeWay.allCases.map { run(cell, $0) }.min() ?? 0
            let rows = Double(cell / size) - middle
            let cols = Double(cell % size) - middle
            let now = Double(min(least, 5)) * 100 - (rows * rows + cols * cols).squareRoot()
            if now > score { (score, best) = (now, cell) }
        }
        return best
    }

    private mutating func feed(_ roll: () -> Double) {
        while food.count < (size > 10 ? 2 : 1) {
            let taken = Set(cells).union(food.map(\.cell))
            let open = (0..<size * size).filter { !walls.contains($0) && !taken.contains($0) }
            guard !open.isEmpty else { return }
            let cell = open[Int(roll() * Double(open.count))]
            food.append(Food(cell: cell, treat: SnakeTreat.allCases[Int(roll() * 3)]))
        }
    }

    /// A swipe or a key. Two are remembered, so a quick turn and turn again both count. False when it was
    /// not taken.
    @discardableResult
    public mutating func turn(_ next: SnakeWay) -> Bool {
        guard let way else {
            // A first swipe into a wall is not a first move.
            guard !walls.contains(ahead(cells[0], next)) else { return false }
            self.way = next
            return true
        }
        let last = turns.last ?? way
        if next == last || (next == last.back && Set(cells).count > 1) || turns.count >= 2 { return false }
        turns.append(next)
        return true
    }

    /// One square on.
    public mutating func step(roll: () -> Double) {
        guard let way else { return }
        let head = cells[0]
        let asked = turns.first
        // A turn into a wall is not taken, so a swipe a little early does no harm.
        let isFree = asked.map { !walls.contains(ahead(head, $0)) } ?? false
        let go = isFree ? asked! : way
        let next = ahead(head, go)
        if walls.contains(next) {
            guard isStalled else {
                self.way = go
                isStalled = true
                lost = []
                return
            }
            // It costs the length and never the game: it goes on at once, the way with the most room.
            func room(_ way: SnakeWay) -> Double { Double(run(head, way)) - (way == go.back ? 0.5 : 0) }
            shrink(head, SnakeWay.allCases.filter { $0 != go }.max { room($0) < room($1) }!)
            return
        }
        let body = grow > 0 ? cells : Array(cells.dropLast())
        if body.dropLast().contains(next), next != head {
            shrink(head, go)
            return
        }
        if isFree || turns.count > 1 { turns.removeFirst() }
        let meal = food.firstIndex { $0.cell == next }
        best = max(best, cells.count + (grow > 0 ? 1 : 0))
        cells = [next] + body
        self.way = go
        grow = max(0, grow - 1) + (meal == nil ? 0 : 1)
        isStalled = false
        lost = []
        if let meal {
            food.remove(at: meal)
            eaten += 1
            feed(roll)
        }
    }

    private mutating func shrink(_ head: Int, _ way: SnakeWay) {
        lost = cells.dropFirst().filter { $0 != head }
        cells = [head]
        self.way = way
        grow = Self.firstLength - 1
        isStalled = false
        crashes += 1
        turns = []
    }
}
