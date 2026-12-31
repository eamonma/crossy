// A crew's floor with no crew: so many made up puzzles, laid as the server lays them, for the lab and the tests.

#if DEBUG
    import CrossyFloor
    import CrossyProtocol
    import Foundation
    import simd

    enum FloorFixture {
        static let counts = [1, 3, 10, 25, 40, 50, 200, 300]
        /// The four who solved them.
        static let slots: [UInt8] = [2, 1, 0, 4]
        static let chairs = [
            FloorChair(slot: 2, turn: .pi / 2), FloorChair(slot: 1, turn: .pi), FloorChair(slot: 0, turn: .pi * 1.5),
            FloorChair(slot: 4, turn: 0),
        ]
        private static let sizes = [15, 15, 21, 15, 9, 15, 15, 5, 13, 15, 15, 21, 15, 11, 15, 5, 15, 9, 15, 15]

        static func laid(_ count: Int) -> FloorLaid {
            let puzzles = puzzles(count)
            return FloorLaid(puzzles.map(\.stone), puzzles)
        }

        static let you = "you"
        static let people = zip([you, "ivo", "sena", "tomas"], slots).map { id, slot in
            CrewPerson(
                userId: id, name: ["ivo": "Ivo", "sena": "Sena Aydın", "tomas": "Tomas"][id], avatarUrl: nil, slot: Int(slot),
                joinedAt: "2026-01-04T20:00:00.000Z", asked: false)
        }
        /// A crew that has solved this many or more has one puzzle that joined late: laid among the last of them, at the edge, and
        /// solved long before those.
        static let fewestWithOneLate = 40
        /// Which it was of all of them by the day it was solved, from nought, for each in the order they were laid.
        static func solvedOrder(_ count: Int) -> [Int] {
            guard count >= fewestWithOneLate else { return Array(0..<count) }
            let (late, was) = (count - 4, count / 4)
            return (0..<count).map { $0 == late ? was : $0 >= was && $0 < late ? $0 + 1 : $0 }
        }
        /// When each was solved, the first of them first: of an evening, on three nights in five, and the last of them
        /// the evening before `now`.
        static func evenings(_ count: Int, now: Date, calendar: Calendar = .current) -> [Date] {
            let today = calendar.startOfDay(for: now)
            return (0..<count).map { index in
                let back = count - 1 - index
                let day = calendar.date(byAdding: .day, value: -1 - back * 17 / 10, to: today)!
                return calendar.date(byAdding: .minute, value: 20 * 60 + index * 37 % 170, to: day)!
            }
        }
        /// Two hundred names, each once or nearly.
        private static func title(_ index: Int) -> String {
            let first = ["Night", "Low", "Tin", "Half", "Left", "Small", "Second", "Loose", "Slow", "Paper", "Salt"]
            let last = [
                "Bus", "Tide", "Roof", "Past", "Luggage", "Hours", "Breakfast", "Change", "Burn", "Lanterns", "Water", "Harbour",
                "Kitchen", "Weather", "Letters", "Moon", "Umbrella",
            ]
            if index % 19 == 7 { return "The Long Way Round, With Stops" }
            return "\(first[index % first.count]) \(last[(index + index / 11 * 5) % last.count])"
        }
        static let now = Date(timeIntervalSince1970: 1_798_650_000)

        /// The same puzzles as the server would send them, the first solved first. `people` are who solved them, four.
        static func answer(
            _ count: Int, people: [CrewPerson] = people, now: Date = now
        ) -> (stones: [CrewStone], tiles: [Int: CrewTile]) {
            let puzzles = puzzles(count)
            let (order, evenings) = (solvedOrder(count), evenings(count, now: now))
            let tiles = puzzles.enumerated().map { index, puzzle -> CrewTile in
                let (stone, slotted) = (puzzle.stone, puzzle.squares)
                let mask = (0..<stone.rows).map { y in
                    String((0..<stone.cols).map { slotted[y * stone.cols + $0] == FloorPuzzle.black ? "#" : "." })
                }
                return CrewTile(
                    number: order[index] + 1, stone: .init(x: stone.x, y: stone.y),
                    face: CrewPuzzleFace(
                        gameId: "lab-\(index)", title: title(index), rows: stone.rows, cols: stone.cols, mask: mask),
                    solve: CrewSolve(
                        seconds: Double(180 + index * 97 % 2400),
                        by: people.enumerated().filter { (($0.offset + 3) + index) % 5 != 0 }.map(\.element.userId),
                        others: index % 4 == 1 ? 1 : 0),
                    completedAt: evenings[order[index]].ISO8601Format(), open: index % 6 != 4,
                    people: people.map { .init(userId: $0.userId, slot: $0.slot) },
                    squares: slotted.map { $0 == FloorPuzzle.black ? nil : slots.firstIndex(of: $0) }, order: puzzle.order,
                    lead: puzzle.lead.map { .init(kind: $0.kind, by: index % 2 == 0 ? [index % 4] : [], cell: $0.cell) })
            }
            return (
                tiles.map { CrewStone(number: $0.number, x: $0.stone!.x, y: $0.stone!.y, cols: $0.face.cols, rows: $0.face.rows) }
                    .sorted { $0.number < $1.number },
                Dictionary(uniqueKeysWithValues: tiles.map { ($0.number, $0) })
            )
        }
        static func puzzles(_ count: Int) -> [FloorPuzzle] {
            let sides = (0..<count).map { sizes[($0 * 7) % sizes.count] }
            // The ones that play air hockey each in their own way come first.
            let first = ["closer", "sprinter", "can-opener", "ice-breaker"]
            let kinds = first + EndgameAnimals.kinds.keys.sorted().filter { !first.contains($0) }
            return zip(places(sides), sides).enumerated().map { index, one in
                let (place, side) = one
                var dice = Dice(seed: UInt64(index) + 11)
                let squares = paint(side, &dice)
                let lead: FloorPuzzle.Lead? =
                    index % 3 == 0 || count <= 3
                    ? .init(kind: kinds[(count <= 3 ? index : index / 3) % kinds.count], cell: Int(dice.next() * Float(side * side))) : nil
                return FloorPuzzle(
                    stone: FloorStone(number: index + 1, x: place.x, y: place.y, cols: side, rows: side),
                    squares: squares, order: order(squares, side, &dice), lead: lead)
            }
        }

        struct Dice {
            private var state: UInt64
            init(seed: UInt64) { state = seed &* 0x9E37_79B9_7F4A_7C15 }
            mutating func next() -> Float {
                state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
                return Float((state >> 40) & 0xFFFFFF) / Float(0x1000000)
            }
        }

        /// Black squares even about the middle, and each person's squares together, as words are.
        private static func paint(_ side: Int, _ dice: inout Dice) -> [UInt8] {
            var squares = [UInt8](repeating: 0, count: side * side)
            var hills = [[Float]](repeating: [], count: 4)
            for who in 0..<4 { hills[who] = (0..<64).map { _ in dice.next() } }
            func hill(_ who: Int, _ x: Float, _ y: Float) -> Float {
                let (i, j) = (Int(x), Int(y))
                let (f, g) = (x - Float(i), y - Float(j))
                func at(_ i: Int, _ j: Int) -> Float { hills[who][(j & 7) * 8 + (i & 7)] }
                return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
            }
            for y in 0..<side {
                for x in 0..<side {
                    let near = (0..<4).max {
                        hill($0, Float(x) / 3.4, Float(y) / 6) < hill($1, Float(x) / 3.4, Float(y) / 6)
                    }!
                    squares[y * side + x] = slots[near]
                }
            }
            let bars = side < 7 ? 1 : side * side / 26
            for _ in 0..<bars {
                let (x, y) = (Int(dice.next() * Float(side)), Int(dice.next() * Float(side)))
                let (isDown, long) = (dice.next() > 0.6, side < 7 ? 1 : 1 + Int(dice.next() * 3.4))
                for k in 0..<long {
                    let (i, j) = isDown ? (x, y + k) : (x + k, y)
                    guard i < side, j < side else { continue }
                    squares[j * side + i] = FloorPuzzle.black
                    squares[(side - 1 - j) * side + side - 1 - i] = FloorPuzzle.black
                }
            }
            return squares
        }

        /// Placed much as a crossword is: across the grid in runs, here and there at once.
        private static func order(_ squares: [UInt8], _ side: Int, _ dice: inout Dice) -> [Int] {
            let starts = (0..<side).map { _ in dice.next() }
            let when = squares.indices.map { cell -> Float in
                starts[cell / side] * 0.7 + Float(cell % side) / Float(side) * 0.25 + dice.next() * 0.05
            }
            return squares.indices.filter { squares[$0] != FloorPuzzle.black }.sorted { when[$0] < when[$1] }
        }

        /// Where each lies: nearest the table and closest against the rest, on one lattice of squares, near a
        /// little nearer up and down for a floor the shape of a phone. It stands in for the server's own sums.
        static func places(_ sides: [Int]) -> [(x: Int, y: Int)] {
            let (hole, tall, touch): (Int, Float, Float) = (11, 1.5, 9)
            let half = Int((Float(sides.count + 6).squareRoot() * 15 * tall).rounded(.up)) + 40
            let wide = 2 * half
            var full = [UInt8](repeating: 0, count: wide * wide)
            for y in -hole...hole {
                for x in -hole...hole where Float(x * x + y * y).squareRoot() <= Float(hole) + 0.3 {
                    full[(y + half) * wide + x + half] = 1
                }
            }
            var rects = [(x: -hole, y: -hole, w: 2 * hole + 1, h: 2 * hole + 1)]
            var out: [(x: Int, y: Int)] = []
            full.withUnsafeMutableBufferPointer { full in
                func at(_ x: Int, _ y: Int) -> Int { Int(full[(y + half) * wide + x + half]) }
                func isFree(_ x: Int, _ y: Int, _ w: Int) -> Bool {
                    var k = 0
                    while k < w {
                        if at(x, y + k) + at(x + w - 1, y + k) + at(x + k, y) + at(x + k, y + w - 1) > 0 { return false }
                        k += 1
                    }
                    var j = 4
                    while j < w {
                        var i = 4
                        while i < w {
                            if at(x + i, y + j) > 0 { return false }
                            i += 4
                        }
                        j += 4
                    }
                    return true
                }
                for side in sides {
                    let w = side + 1
                    var (best, least) = ((x: 0, y: hole + 1), Float.infinity)
                    func look(_ x: Int, _ y: Int) {
                        let (mx, my) = (Float(x) + Float(w) / 2, (Float(y) + Float(w) / 2 - 2) / tall)
                        let far = (mx * mx + my * my).squareRoot()
                        guard far - touch < least, isFree(x, y, w) else { return }
                        var touches = 0
                        for k in 0..<w { touches += at(x + k, y - 1) + at(x + k, y + w) + at(x - 1, y + k) + at(x + w, y + k) }
                        let score = far - touch * Float(touches) / Float(4 * w)
                        if score < least { (best, least) = ((x, y), score) }
                    }
                    for r in rects {
                        for t in (1 - w)..<r.h {
                            look(r.x + r.w, r.y + t)
                            look(r.x - w, r.y + t)
                        }
                        for t in (1 - w)..<r.w {
                            look(r.x + t, r.y + r.h)
                            look(r.x + t, r.y - w)
                        }
                    }
                    for j in best.y..<(best.y + w) {
                        for i in best.x..<(best.x + w) { full[(j + half) * wide + i + half] = 1 }
                    }
                    rects.append((best.x, best.y, w, w))
                    out.append(best)
                }
            }
            return out
        }
    }
#endif
