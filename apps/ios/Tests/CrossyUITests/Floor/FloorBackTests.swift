import CrossyCopy
import CrossyFloor
import CrossyLongPlayer
import Metal
import SwiftUI
import XCTest
import simd

@testable import CrossyUI

/// The back of a puzzle on its way to the hand: baked off the main thread, one at a time, and shown as it is lit there.
@MainActor
final class FloorBackTests: XCTestCase {
    private static func key(_ id: String, isDark: Bool = false, title: String = "Second Breakfast") -> FloorBackKey {
        let there = There(people: [.init(name: "Maya Chen", slot: 0), .init(name: "Ivo", slot: 1)], there: [], others: 0, othersSaid: "")
        let facts = BackFacts(
            number: "No. 47", title: title, facts: ["22 Dec 2026", "41 min"], there: there, rows: 9, cols: 9,
            mask: [String](repeating: ".........", count: 9), slots: [0, 1], squares: (0..<81).map { $0 / 5 % 2 },
            order: Array(0..<81))
        return FloorBackKey(gameId: id, isDark: isDark, facts: facts)
    }

    /// Only one puzzle is in the hand, so of those asked for while one is baked only the last is wanted.
    func test_itBakesOneAtATime_andThenOnlyTheLastThatWasAskedFor() async {
        let oven = Oven()
        var out: [String] = []
        /// Until so many are out: how many turns that takes is up to the machine.
        func come(_ count: Int) async {
            let end = ContinuousClock.now + .seconds(30)
            while out.count < count, ContinuousClock.now < end { await Task.yield() }
        }
        let baker = FloorBaker<String>(bake: { await oven.bake($0) }, out: { out.append($0.gameId + $1) })
        for id in ["a", "b", "c", "c"] { baker.want(Self.key(id)) }
        await oven.open("a")
        await oven.open("c")
        await come(2)
        XCTAssertEqual(out, ["a!", "c!"])
        let asked = await oven.asked
        XCTAssertEqual(asked, ["a", "c"])
        // The one that is being baked is asked for again, and nothing else is.
        baker.want(Self.key("d"))
        baker.want(Self.key("e"))
        baker.want(Self.key("d"))
        await oven.open("d")
        await come(3)
        // Whatever else had been put in would come now.
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(out, ["a!", "c!", "d!"])
    }
    private actor Oven {
        private(set) var asked: [String] = []
        private var waits: [String: CheckedContinuation<String?, Never>] = [:]
        func bake(_ key: FloorBackKey) async -> String? {
            asked.append(key.gameId)
            return await withCheckedContinuation { waits[key.gameId] = $0 }
        }
        /// Done with this one, once it is in.
        func open(_ id: String) async {
            while waits[id] == nil { await Task.yield() }
            waits.removeValue(forKey: id)?.resume(returning: "!")
        }
    }

    /// At rest the back is over the card, where that has most to say: a long name, everyone who was there, and the way
    /// into the room.
    func test_atRest_theBackIsClearOfTheCard_onASmallPhoneAndALargeOne() throws {
        let said = FloorSaid(
            "A Short History of Nearly Every Sandwich", "September 30, 2026, in 2 hours 14 minutes",
            "You, Maximiliana Oyelaran-Whitlock, Bartholomew Featherstonehaugh, and 3 others")
        for (width, height, safe) in [(Float(375), Float(667), Float(0)), (393, 852, 34), (440, 956, 34)] {
            let card = FloorCard(said: said, isDark: false, button: Copy.crews.page.openPuzzle)
                .padding(.leading, 16).padding(.trailing, CGFloat(FloorBell.keeps(width, card: 420))).frame(width: CGFloat(width))
            let high = Float(try XCTUnwrap(ImageRenderer(content: card).cgImage).height)
            for (cols, rows) in [(15, 15), (5, 5), (13, 21), (21, 21)] {
                let plan = FloorPlan([FloorStone(number: 1, x: -7, y: 12, cols: cols, rows: rows)])
                var world = FloorWorld(plan: plan, tones: [])
                world.frame = FloorFrame(
                    size: SIMD2(width, height), top: 116, left: 12, bottom: safe + FloorBell.strip, right: 12)
                world.takeUp(0)
                for _ in 0..<600 { world.step(1 / 120) }
                world.turnOver()
                for _ in 0..<600 { world.step(1 / 120) }
                XCTAssertEqual(try XCTUnwrap(world.held).isOver, true)
                let foot = try XCTUnwrap(world.backCorners.map(\.y).max())
                XCTAssertLessThan(foot + 8, height - safe - 18 - high, "\(cols) by \(rows) on \(width)")
            }
        }
    }

    /// Words the shared lettering has no strokes for are the phone's to draw, and are cut into the clay all the same.
    func test_aNameInAnotherAlphabet_isDrawnInThePhonesOwnFace() {
        let words = "さくら"
        XCTAssertGreaterThan(FloorBackFace.width(words), 2)
        XCTAssertLessThan(FloorBackFace.width(words), 6)
        var facts = Self.key("a").facts
        facts = BackFacts(
            number: facts.number, title: words, facts: facts.facts, there: facts.there, rows: 9, cols: 9, mask: facts.mask,
            slots: facts.slots, squares: facts.squares, order: facts.order)
        let plan = LongPlayer.plan(facts, own: FloorBackFace.width)
        let faces = FloorBackFace.faces(plan)
        XCTAssertEqual(faces.map(\.words), [words])
        let inked = faces[0].ink.filter { $0 > 200 }.count
        XCTAssertGreaterThan(inked, faces[0].ink.count / 40)
        XCTAssertLessThan(inked, faces[0].ink.count / 2)
        // Its foot is at y, and hardly anything is under that.
        let under = faces[0].ink.suffix((faces[0].tall - Int(faces[0].y) - 6) * faces[0].wide)
        XCTAssertTrue(under.allSatisfy { $0 < 60 }, "it stands the right way up")
        let bare = LongPlayer.bake(plan, dark: false)
        let cut = LongPlayer.bake(plan, dark: false, faces: faces)
        XCTAssertNotEqual(bare.coat, cut.coat)
    }

    #if canImport(Metal)
        /// Eight million bytes each, so only the last three that were looked at are kept.
        func test_theLastThreeAreKept_andOneThatIsBakedAgainIsTheLast() throws {
            guard let device = MTLCreateSystemDefaultDevice() else { throw XCTSkip("no Metal device") }
            let backs = FloorBacks(device)
            let plan = LongPlayer.plan(Self.key("a").facts, own: FloorBackFace.width)
            let baked = LongPlayer.bake(plan, dark: false, points: 32)
            func keep(_ id: String) throws { backs.keep(Self.key(id), try XCTUnwrap(FloorBack(baked, on: device))) }
            func kept(_ ids: String...) -> [Bool] { ids.map { backs.has(Self.key($0)) } }
            for id in ["a", "b", "c", "a"] { try keep(id) }
            XCTAssertEqual(kept("a", "b", "c"), [true, true, true], "the same one again is one")
            try keep("d")
            XCTAssertEqual(kept("a", "b", "c", "d"), [true, false, true, true])
            XCTAssertFalse(backs.has(Self.key("a", isDark: true)), "the night's is another")
            XCTAssertFalse(backs.has(Self.key("a", title: "Left Luggage")), "and so is one that says something else")
        }
    #endif
}
