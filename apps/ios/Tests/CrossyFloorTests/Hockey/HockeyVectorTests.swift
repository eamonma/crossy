import XCTest

@testable import CrossyFloor

/// Every case of vectors/air-hockey. The numbers there outrank what is here (CLAUDE.md), and packages/air-hockey passes
/// the same ones.
final class HockeyVectorTests: XCTestCase {
    private static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // Hockey
        .deletingLastPathComponent()  // CrossyFloorTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
    private static let folder = root.appendingPathComponent("vectors/air-hockey", isDirectory: true)
    private func read<File: Decodable>(_ file: String) throws -> File {
        try JSONDecoder().decode(File.self, from: Data(contentsOf: Self.folder.appendingPathComponent(file)))
    }
    private func near(_ got: SIMD2<Double>, _ wanted: SIMD2<Double>, _ within: Double, _ what: String, line: UInt = #line) {
        XCTAssertLessThanOrEqual((got - wanted).length, within * 2, "\(what): \(got), not \(wanted)", line: line)
    }
    /// A hand that swings to and fro.
    private struct Hand: Decodable {
        let at: SIMD2<Double>
        let swing: SIMD2<Double>
        let rate: SIMD2<Double>
        func swung(_ t: Double) -> SIMD2<Double> { at + swing * SIMD2(sin(rate.x * t), sin(rate.y * t)) }
    }

    /// Every app reads the same numbers. A change to one of them is a change to that file, copied here whole.
    func test_theNumbersAreThePackagesOwnFile() throws {
        XCTAssertEqual(
            try Data(contentsOf: Self.root.appendingPathComponent("apps/ios/Sources/CrossyFloor/Resources/air-hockey.json")),
            try Data(contentsOf: Self.root.appendingPathComponent("packages/air-hockey/air-hockey.json")),
            "cp packages/air-hockey/air-hockey.json apps/ios/Sources/CrossyFloor/Resources/")
    }

    func test_thereIsNoFileThatIsNotRead() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.folder.path).filter { !$0.hasPrefix(".") }
        XCTAssertEqual(files.sorted(), ["README.md", "glass.json", "mind.json", "rink.json"])
    }

    func test_theRink_andTheDice() throws {
        struct File: Decodable {
            struct Dice: Decodable { let seed: UInt32, next: [Double] }
            struct Wall: Decodable { let at: SIMD2<Double>, out: Double, way: SIMD2<Double>, isOpen: Bool }
            struct Keep: Decodable { let at: SIMD2<Double>, side: HockeyRink.Side, then: SIMD2<Double> }
            struct Serve: Decodable { let near: SIMD2<Double>, far: SIMD2<Double> }
            let within: Double, pace: Double, mouth: Double
            let dice: [Dice], wall: [Wall], keep: [Keep], posts: [SIMD2<Double>], serve: Serve
        }
        let file: File = try read("rink.json")
        let rink = HockeyRink()
        XCTAssertEqual(rink.pace, file.pace, accuracy: file.within)
        XCTAssertEqual(rink.mouth, file.mouth, accuracy: file.within)
        for (post, wanted) in zip(rink.posts, file.posts) { near(post, wanted, file.within, "post") }
        near(rink.serve(.near), file.serve.near, file.within, "serve")
        near(rink.serve(.far), file.serve.far, file.within, "serve")
        for one in file.wall {
            let (out, way) = rink.wall(one.at)
            XCTAssertEqual(out, one.out, accuracy: file.within)
            near(way, one.way, file.within, "way out from \(one.at)")
            XCTAssertEqual(rink.isOpen(one.at), one.isOpen)
        }
        for one in file.keep { near(rink.keep(one.at, one.side), one.then, file.within, "kept from \(one.at)") }
        for one in file.dice {
            var dice = HockeyDice(seed: one.seed)
            for next in one.next { XCTAssertEqual(dice.next(), next, accuracy: 1e-11) }
        }
    }

    func test_theGlassGoesAsItGoes() throws {
        struct File: Decodable {
            struct Then: Decodable { let at: SIMD2<Double>, speed: SIMD2<Double> }
            struct Knocks: Decodable { let wall: Double, side: Int, post: Double, mallet: Double }
            struct Case: Decodable {
                let name: String, at: SIMD2<Double>, speed: SIMD2<Double>, hand: Hand?, then: [Then]
                let goal: HockeyRink.Side?, knocks: Knocks
            }
            let within: Double, every: Int, glass: [Case]
        }
        let file: File = try read("glass.json")
        XCTAssertEqual(file.glass.count, 11)
        let rink = HockeyRink()
        for one in file.glass {
            var puck = HockeyPuck(at: one.at, speed: one.speed)
            var mallet = one.hand.map { HockeyMallet(at: $0.swung(0)) }
            var knocks = HockeyKnocks()
            for (i, then) in one.then.enumerated() {
                for k in 1...file.every {
                    let t = Double(i * file.every + k) * HockeyRink.step
                    if let hand = one.hand { mallet!.move(to: hand.swung(t), HockeyRink.step) }
                    puck.step(among: mallet.map { [$0] } ?? [], in: rink, HockeyRink.step, &knocks)
                }
                near(puck.at, then.at, file.within, "\(one.name), \(i)")
                near(puck.speed, then.speed, file.within * 10, "\(one.name), speed \(i)")
            }
            XCTAssertEqual(puck.goal, one.goal, one.name)
            XCTAssertEqual(knocks.side, one.knocks.side, one.name)
            for (got, wanted) in [(knocks.wall, one.knocks.wall), (knocks.post, one.knocks.post), (knocks.mallet, one.knocks.mallet)] {
                XCTAssertEqual(got, wanted, accuracy: file.within * 10, one.name)
            }
        }
    }

    func test_theAnimalsPlayAsTheyPlay() throws {
        struct File: Decodable {
            struct Shot: Decodable { let at: SIMD2<Double>, speed: SIMD2<Double> }
            struct Goals: Decodable { let far: Int, near: Int }
            struct Then: Decodable { let glass: SIMD2<Double>, mallet: SIMD2<Double> }
            struct Case: Decodable { let way: HockeyStyle, seed: UInt32, ahead: Int, goals: Goals, then: [Then] }
            let within: Double, every: Int, hand: Hand, serve: Shot, again: Shot, minds: [Case], plays: [String: HockeyStyle]
        }
        let file: File = try read("mind.json")
        XCTAssertEqual(Set(file.minds.map(\.way.name)).count, 4)
        let rink = HockeyRink()
        for one in file.minds {
            let what = "\(one.way.name) \(one.seed), \(one.ahead) ahead"
            var mind = HockeyMind(one.way, in: rink, seed: one.seed)
            mind.ahead = one.ahead
            var hand = HockeyMallet(at: file.hand.swung(0))
            var puck = HockeyPuck(at: file.serve.at, speed: file.serve.speed)
            var (goals, knocks) = ([HockeyRink.Side: Int](), HockeyKnocks())
            for (i, then) in one.then.enumerated() {
                for k in 1...file.every {
                    hand.move(to: file.hand.swung(Double(i * file.every + k) * HockeyRink.step), HockeyRink.step)
                    mind.step(puck, HockeyRink.step)
                    puck.step(among: [mind.mallet, hand], in: rink, HockeyRink.step, &knocks)
                    guard let goal = puck.goal else { continue }
                    goals[goal, default: 0] += 1
                    puck = HockeyPuck(at: file.again.at, speed: file.again.speed)
                }
                near(puck.at, then.glass, file.within, "\(what): glass at \(i + 1)")
                near(mind.mallet.at, then.mallet, file.within, "\(what): mallet at \(i + 1)")
            }
            XCTAssertEqual([goals[.far] ?? 0, goals[.near] ?? 0], [one.goals.far, one.goals.near], what)
        }
        for (kind, way) in file.plays { XCTAssertEqual(HockeyStyle.of(kind), way, kind) }
    }
}
