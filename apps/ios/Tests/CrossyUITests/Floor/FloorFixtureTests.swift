import CrossyFloor
import XCTest
import simd

@testable import CrossyUI

/// The made up floors keep the wire's own promises (PROTOCOL.md section 12d), so what is tried on them is what a
/// crew's floor will be.
final class FloorFixtureTests: XCTestCase {
    func test_everyCount_hasAnEmptySquareBetweenStones_andKeepsTheTablesClear() {
        for count in FloorFixture.counts {
            let stones = FloorFixture.puzzles(count).map(\.stone)
            XCTAssertEqual(stones.map(\.number), Array(1...count))
            var taken = Set<SIMD2<Int>>()
            for stone in stones {
                for y in stone.y..<(stone.y + stone.rows) {
                    for x in stone.x..<(stone.x + stone.cols) {
                        XCTAssertGreaterThan(x * x + y * y, 121, "in the table's squares")
                        XCTAssertTrue(taken.insert(SIMD2(x, y)).inserted, "two on one square")
                    }
                }
            }
            for (i, a) in stones.enumerated() {
                for b in stones.dropFirst(i + 1) {
                    let across = max(a.x - (b.x + b.cols), b.x - (a.x + a.cols))
                    let down = max(a.y - (b.y + b.rows), b.y - (a.y + a.rows))
                    XCTAssertGreaterThanOrEqual(max(across, down), 1, "\(a.number) and \(b.number) have no joint")
                }
            }
        }
    }

    /// A gap among the stones is no edge: the crystal slides over it.
    func test_noFloorHasAHoleTheCrystalWouldStopAt() {
        for count in FloorFixture.counts {
            XCTAssertEqual(holes(in: FloorPlan(FloorFixture.puzzles(count).map(\.stone))), 0, "\(count) puzzles")
        }
    }

    /// The same on the floors the server makes (vectors/crews/stones.json, `run`), after every puzzle laid.
    func test_theServersOwnFloorsHaveNoneEither() throws {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../../../vectors/crews/stones.json").standardized
        let all = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        let runs = try XCTUnwrap(all["run"] as? [[String: Any]])
        XCTAssertEqual(runs.count, 4)
        for run in runs {
            let sizes = try XCTUnwrap((run["given"] as? [String: Any])?["sizes"] as? [[Int]])
            let places = try XCTUnwrap(run["then"] as? [[Int]])
            let stones = zip(sizes, places).enumerated().map { index, one in
                FloorStone(number: index + 1, x: one.1[0], y: one.1[1], cols: one.0[0], rows: one.0[1])
            }
            for count in [1, 2, 4, 7, 12, stones.count] {
                XCTAssertEqual(holes(in: FloorPlan(Array(stones.prefix(count)))), 0, "\(run["name"] ?? "") at \(count)")
            }
        }
    }

    /// Points of bare ground with floor all round them.
    private func holes(in plan: FloorPlan) -> Int {
        let step: Float = 0.1
        let (low, high) = (SIMD2(plan.edges.left, plan.edges.top) - 0.5, SIMD2(plan.edges.right, plan.edges.bottom) + 0.5)
        let (w, h) = (Int((high.x - low.x) / step), Int((high.y - low.y) / step))
        var isBare = (0..<(w * h)).map { i -> Bool in
            let p = low + SIMD2(Float(i % w), Float(i / w)) * step
            return plan.nearest(to: p) != p
        }
        var next = [0]
        isBare[0] = false
        while let i = next.popLast() {
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (x, y) = (i % w + dx, i / w + dy)
                guard x >= 0, y >= 0, x < w, y < h, isBare[y * w + x] else { continue }
                isBare[y * w + x] = false
                next.append(y * w + x)
            }
        }
        return isBare.filter { $0 }.count
    }

    func test_animalsStandOnTheirOwnSlab() {
        let puzzles = FloorFixture.puzzles(50)
        let plan = FloorPlan(puzzles.map(\.stone))
        var count = 0
        for (index, puzzle) in puzzles.enumerated() {
            guard let spot = puzzle.spot(on: plan.slabs[index]) else { continue }
            XCTAssertEqual(plan.slab(at: spot), index)
            count += 1
        }
        XCTAssertGreaterThan(count, 10)
    }

    func test_aPuzzlesLightIsTheColourOfWhoeverDidMostOfIt() {
        let people = FloorLook(.observatory).people
        let one = FloorPuzzle(
            stone: FloorStone(number: 1, x: 12, y: 0, cols: 2, rows: 1), squares: [1, FloorPuzzle.black], lead: nil)
        let tone = one.tone(people)
        XCTAssertGreaterThan(tone.x, tone.z * 2, "orange")
    }

    /// A crew of forty or more has one that joined late: laid at the edge, and counted among the first.
    func test_oneJoinedLate_isCountedByItsDay_andLiesWithTheLast() throws {
        for count in [40, 200] {
            let answer = FloorFixture.answer(count)
            XCTAssertEqual(answer.stones.map(\.number), Array(1...count))
            let days = try (1...count).map { try XCTUnwrap(answer.tiles[$0]).completedAt }
            XCTAssertEqual(days, days.sorted(), "numbered by the day they were solved")
            let late = try XCTUnwrap(answer.tiles.values.first { $0.face.gameId == "lab-\(count - 4)" })
            XCTAssertEqual(late.number, count / 4 + 1)
        }
        let few = FloorFixture.answer(3)
        XCTAssertEqual((1...3).map { few.tiles[$0]?.face.gameId }, ["lab-0", "lab-1", "lab-2"])
    }
}
