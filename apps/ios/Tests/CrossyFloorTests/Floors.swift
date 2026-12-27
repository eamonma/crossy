import CrossyFloor

/// Small floors to test on.
enum Floors {
    /// The table's own squares, one stone right of them, one left, one toward the reader and a far one past that.
    static let few = FloorPlan([
        FloorStone(number: 1, x: 12, y: -7, cols: 15, rows: 15),
        FloorStone(number: 2, x: -27, y: -7, cols: 15, rows: 15),
        FloorStone(number: 3, x: -7, y: 12, cols: 15, rows: 15),
        FloorStone(number: 4, x: -2, y: 28, cols: 5, rows: 5),
    ])
    /// So many puzzles round the table, the nearest first.
    static func crew(_ count: Int) -> FloorPlan {
        let places = (-9...9).flatMap { y in (-9...9).map { x in SIMD2(x, y) } }.filter { $0 != .zero }
        let near = places.enumerated().sorted {
            let (a, b) = ($0.element.x * $0.element.x + $0.element.y * $0.element.y, $1.element.x * $1.element.x + $1.element.y * $1.element.y)
            return a == b ? $0.offset < $1.offset : a < b
        }
        return FloorPlan(
            near.prefix(count).enumerated().map { index, place in
                FloorStone(number: index + 1, x: place.element.x * 18 - 7, y: place.element.y * 18 - 7, cols: 15, rows: 15)
            })
    }
    static let phone = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 60, right: 12)

    static func world(_ plan: FloorPlan = few, animals: [FloorWorld.Standing] = []) -> FloorWorld {
        var world = FloorWorld(plan: plan, tones: [])
        world.frame = phone
        world.stand(animals)
        return world
    }
}

extension FloorWorld {
    /// Runs it for so many seconds at 120 frames a second, and says what was felt.
    @discardableResult
    mutating func run(_ seconds: Float) -> [FloorTold] {
        var told: [FloorTold] = []
        for _ in 0..<Int(seconds * 120) {
            step(1 / 120)
            told += takeTold()
        }
        return told
    }
    /// Runs it until nothing moves, or for `most` seconds.
    mutating func runOut(_ most: Float = 20) -> Bool {
        for _ in 0..<Int(most * 120) where step(1 / 120) == false { return true }
        return false
    }
}
