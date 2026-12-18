#if DEBUG
import Foundation
import XCTest

@testable import CrossyUI

// Glaze on a phone (debug only), the twin of the web prototype's node 1b.1.1
// (apps/web/src/demo/reveal: glaze.ts, tree.test.ts). Written before TitlesGlaze.swift.
//
// The title is Anvil's, step for step; only the deed's squares change. They lift out of the board
// as plain unglazed porcelain (bisque) with the deed, in the replay's order, and hang colourless
// through the beat. At the name the glaze runs over them in the person's colour, in the flood's
// order, and each drops back flush, all within 600 ms of the name. A title for two or more glazes in
// equal diagonal bands of every person's colour; the room's moment, which names nobody, lifts in
// bisque and glazes in no one's colour. At rest
// exactly the earned squares stay glazed. Under Reduce Motion nothing lifts or drops: the squares
// crossfade to bisque, then to glaze at the name.

final class TitlesGlazeTests: XCTestCase {
    private typealias A = TitlesAnvil
    private typealias G = TitlesGlaze

    private var groupRooms: [TitlesProto.Room] { TitlesProtoFixtures.rooms.filter { !$0.isSolo } }
    private var soloRoom: TitlesProto.Room { TitlesProtoFixtures.room("solo-daily")! }

    private func seqOf(_ room: TitlesProto.Room) -> A.Sequence {
        A.sequence(room: room, beat: room.isSolo ? A.Scene.solo.beat : A.Timing.beat)
    }
    private func tiles(_ seq: A.Sequence, _ t: Double, reduced: Bool = false) -> [G.Tile] {
        G.tiles(seq: seq, pos: A.position(seq, at: t), t: t, reduced: reduced)
    }
    private func reveals(_ seq: A.Sequence) -> [A.Card] {
        seq.cards.filter { $0.kind == .reveal && !$0.cells.isEmpty }
    }

    // MARK: - Anvil's steps and timings, with the squares lifting and glazing on them

    func test_INV19_glazeKeepsAnvilsStepsAndTimings_liftWithTheDeedDropWithin600msOfTheName() {
        XCTAssertLessThanOrEqual(G.dropBudget, 0.6)
        for room in groupRooms + [soloRoom] {
            let seq = seqOf(room)
            for card in reveals(seq) {
                let deed = card.step(.deed)!
                let beat = card.step(.beat)!
                // The name, or alone, the title: the reveal's landing.
                let landing = card.steps.last!
                let own = { (t: Double) in self.tiles(seq, t).filter { card.cells.contains($0.cell) } }
                // Before the deed the squares are the board's own: no tile has come up.
                XCTAssertTrue(own(deed.start - 0.01).allSatisfy { $0.opacity == 0 }, room.key)
                // Through the beat every one hangs up, bisque, colourless.
                let mid = own((beat.start + beat.end) / 2)
                XCTAssertEqual(mid.count, Set(card.cells).count, room.key)
                for x in mid {
                    XCTAssertEqual(x.lift, 1, accuracy: 1e-9, room.key)
                    XCTAssertEqual(x.opacity, 1, accuracy: 1e-9, room.key)
                    XCTAssertEqual(x.glaze, 0, room.key)
                    XCTAssertEqual(x.who, [], room.key)
                }
                // The glaze lands with the name, and the drop is done within 600 ms of it.
                let after = own(landing.start + G.dropBudget)
                XCTAssertEqual(after.count, Set(card.cells).count, room.key)
                for x in after {
                    XCTAssertEqual(x.lift, 0, room.key)
                    XCTAssertEqual(x.glaze, 1, accuracy: 1e-9, room.key)
                    XCTAssertEqual(x.turn, 0, room.key)
                }
                // Still glazed and flush to the landing's end.
                for x in own(landing.end - 0.01) {
                    XCTAssertEqual(x.lift, 0, room.key)
                    XCTAssertEqual(x.glaze, 1, accuracy: 1e-9, room.key)
                }
            }
        }
    }

    func test_theLiftRunsInTheReplaysOrder() {
        let seq = seqOf(TitlesProtoFixtures.room("five-quick")!)
        let card = reveals(seq).first { Set($0.cells).count > 2 }!
        let at = card.step(.deed)!.start + 0.15
        let lift = Dictionary(uniqueKeysWithValues: tiles(seq, at).map { ($0.cell, $0.lift) })
        let order = card.cells.reduce(into: [Int]()) { if !$0.contains($1) { $0.append($1) } }
        for (a, b) in zip(order, order.dropFirst()) {
            XCTAssertGreaterThanOrEqual(lift[a]!, lift[b]!)
        }
        XCTAssertGreaterThan(lift[order[0]]!, lift[order.last!]!)
    }

    // MARK: - Nothing before the name says who

    func test_nobodysColourShowsBeforeTheName_onTheBoardTheFacesOrTheTiles() {
        var leaks: [String] = []
        var seen = 0
        for room in groupRooms {
            let seq = seqOf(room)
            for reduced in [false, true] {
                for card in seq.cards where card.kind == .reveal {
                    let name = card.step(.name)!.start
                    var t = card.start - 0.2
                    while t < name {
                        defer { t += 0.05 }
                        let pos = A.position(seq, at: t)
                        guard pos.card == card else { continue }
                        let light = A.light(
                            seq: seq, room: room, pos: pos, t: t, reduced: reduced, dim: 0.84,
                            tiles: .glaze)
                        for cell in 0..<(room.rows * room.cols) {
                            let l = light(cell)
                            if l.who != nil || l.tint != 0 { leaks.append("\(room.key) cell \(cell) at \(t)") }
                            // Under Glaze the deed's squares are tiles: the board under them is a plain socket.
                            if card.cells.contains(cell), l.lit != 0 {
                                leaks.append("\(room.key) socket \(cell) lit at \(t)")
                            }
                        }
                        let face = A.faceLight(seq: seq, pos: pos, t: t, reduced: reduced)
                        for p in room.people where face(p.userId) != 0 {
                            leaks.append("\(room.key) \(p.name)'s face at \(t)")
                        }
                        for x in G.tiles(seq: seq, pos: pos, t: t, reduced: reduced) {
                            if x.opacity > 0 { seen += 1 }
                            if x.glaze != 0 || !x.who.isEmpty {
                                leaks.append("\(room.key) tile \(x.cell) at \(t)")
                            }
                        }
                    }
                }
            }
        }
        XCTAssertEqual(leaks, [])
        // The bisque tiles were there to see: the sweep looked at them, not at nothing.
        XCTAssertGreaterThan(seen, 0)
    }

    // MARK: - At rest, the board keeps the evidence

    func test_restsGlazedOnExactlyTheEarnedSquares_aSquareEarnedTwiceInTheGlazeItTookLast() {
        for room in TitlesProtoFixtures.rooms {
            let seq = seqOf(room)
            var want: [Int: [String]] = [:]
            for c in seq.cards where c.kind == .reveal {
                for cell in c.cells { want[cell] = c.userIds }
            }
            for reduced in [false, true] {
                let rest = tiles(seq, seq.restAt + 5, reduced: reduced)
                var got: [Int: [String]] = [:]
                for x in rest where x.glaze > 0 && x.opacity > 0 { got[x.cell] = x.who }
                XCTAssertEqual(got, want, room.key)
                for x in rest {
                    XCTAssertEqual(x.lift, 0)
                    XCTAssertEqual(x.glaze, 1)
                }
                // The tiles carry the colour: the board under them takes none of its own.
                let light = A.light(
                    seq: seq, room: room, pos: A.position(seq, at: seq.restAt + 5), t: seq.restAt + 5,
                    reduced: reduced, dim: 0.84, tiles: .glaze)
                for cell in 0..<(room.rows * room.cols) {
                    XCTAssertEqual(light(cell).tint, 0, "\(room.key) \(cell)")
                }
            }
        }
    }

    func test_aSharedTitleGlazesInEqualDiagonalBandsOfEveryPersonsColour() {
        let rooms = groupRooms.filter { $0.titles.reveal.contains { $0.userIds.count > 1 } }
        XCTAssertFalse(rooms.isEmpty)
        for room in rooms {
            let seq = seqOf(room)
            for card in reveals(seq) where card.shared {
                XCTAssertGreaterThan(card.userIds.count, 1)
                for x in tiles(seq, card.step(.name)!.start + G.dropBudget) where card.cells.contains(x.cell) {
                    XCTAssertEqual(x.who, card.userIds, room.key)
                }
            }
        }
        // Each band takes an equal length of the tile's diagonal: no one's share is larger.
        for n in 1...5 {
            let bands = G.bands(n)
            XCTAssertEqual(bands.count, n)
            XCTAssertEqual(bands.first!.from, 0, accuracy: 1e-12)
            XCTAssertEqual(bands.last!.to, 1, accuracy: 1e-12)
            for b in bands { XCTAssertEqual(b.to - b.from, 1 / Double(n), accuracy: 1e-12) }
            for (a, b) in zip(bands, bands.dropFirst()) { XCTAssertEqual(a.to, b.from, accuracy: 1e-12) }
        }
    }

    func test_theRoomsMomentLiftsInBisqueAndGlazesInNoOnesColour() {
        let rooms = groupRooms.filter { $0.titles.reveal.contains { $0.userIds.isEmpty && !$0.cells.isEmpty } }
        XCTAssertFalse(rooms.isEmpty)
        for room in rooms {
            let seq = seqOf(room)
            let card = reveals(seq).first { $0.userIds.isEmpty }!
            let mid = tiles(seq, (card.step(.beat)!.start + card.step(.beat)!.end) / 2)
            XCTAssertEqual(mid.map(\.cell).sorted(), Array(Set(card.cells)).sorted(), room.key)
            XCTAssertTrue(mid.contains { $0.lift > 0 }, room.key)
            var seen = 0
            var t = card.start
            while t < card.end {
                for x in tiles(seq, t) {
                    XCTAssertEqual(x.who, [], room.key)
                    seen += 1
                }
                t += 0.1
            }
            XCTAssertGreaterThan(seen, 0)
        }
    }

    // MARK: - Reduce Motion

    func test_underReduceMotionNothingLiftsOrDrops_theSquaresCrossfadeToBisqueThenGlaze() {
        for room in groupRooms {
            let seq = seqOf(room)
            var t = 0.0
            while t < seq.restAt + 3 {
                for x in tiles(seq, t, reduced: true) {
                    XCTAssertEqual(x.lift, 0)
                    XCTAssertEqual(x.turn, 0)
                }
                t += 0.05
            }
            for card in reveals(seq) {
                let deed = card.step(.deed)!
                let name = card.step(.name)!
                let at = { (t: Double) in
                    self.tiles(seq, t, reduced: true).filter { card.cells.contains($0.cell) }
                }
                // A crossfade, not a cut: partway in shortly after the deed begins.
                XCTAssertEqual(at(deed.start + 0.15).count, Set(card.cells).count)
                for x in at(deed.start + 0.15) {
                    XCTAssertGreaterThan(x.opacity, 0)
                    XCTAssertLessThan(x.opacity, 1)
                    XCTAssertEqual(x.glaze, 0)
                }
                for x in at(name.start - 0.01) {
                    XCTAssertEqual(x.opacity, 1)
                    XCTAssertEqual(x.glaze, 0)
                }
                for x in at(name.start + 0.6) { XCTAssertEqual(x.glaze, 1) }
            }
        }
    }

    // MARK: - Sound and the lab

    func test_soundStaysSilent_thePorcelainClickIsNamedAfterTheBellAsTheSquaresDrop() {
        let seq = seqOf(TitlesProtoFixtures.room("five-quick")!)
        let name = reveals(seq)[0].step(.name)!.start
        XCTAssertEqual(A.cue(seq, at: name + 0.05, tiles: .glaze), TitlesAnvilText.cueLand)
        XCTAssertEqual(A.cue(seq, at: name + G.dropBudget / 2 + 0.05, tiles: .glaze), TitlesAnvilText.cueClick)
        // Anvil's own squares are flat: the bell alone.
        XCTAssertEqual(A.cue(seq, at: name + G.dropBudget / 2 + 0.05, tiles: .flat), TitlesAnvilText.cueLand)
        XCTAssertEqual(A.cue(seq, at: name + G.dropBudget / 2 + 0.05), TitlesAnvilText.cueLand)
    }

    func test_theBundledStillsAreTheWebKilnsOwnBytesAndDecode() throws {
        let kiln = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
            .deletingLastPathComponent()  // apps
            .appendingPathComponent("web/src/demo/reveal/kiln")
        for still in TitlesGlazeStills.Still.allCases {
            let bundled = try Data(contentsOf: XCTUnwrap(TitlesGlazeStills.url(still)))
            let web = try Data(contentsOf: kiln.appendingPathComponent("\(still.rawValue).webp"))
            XCTAssertEqual(bundled, web, still.rawValue)
            XCTAssertNotNil(TitlesGlazeStills.all[still], still.rawValue)
        }
    }

    func test_glazeIsOnByDefault_approved() {
        let empty = UserDefaults(suiteName: "TitlesGlazeTests.empty")!
        empty.removePersistentDomain(forName: "TitlesGlazeTests.empty")
        XCTAssertEqual(A.Options.read(empty).tiles, .glaze)
        let off = UserDefaults(suiteName: "TitlesGlazeTests.off")!
        off.set(false, forKey: "titlesGlaze")
        XCTAssertEqual(A.Options.read(off).tiles, .flat)
        off.removePersistentDomain(forName: "TitlesGlazeTests.off")
    }
}
#endif
