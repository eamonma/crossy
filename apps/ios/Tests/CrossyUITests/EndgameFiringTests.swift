import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Fired late (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9): at the finish the board
// turns to bisque, unglazed kiln tiles, in one wave from the top left; that is also the quiet
// phone's plain state, in place of the grey bloom. Through the reveal each title glazes its own
// squares at its name and they stay glazed; under the closing line the rest of the board glazes in
// one wave, then lets go, and the board rests on the flat mosaic with the titles' squares kept
// glazed. Never a fully glazed board at rest. Reduce Motion: no wave, the board in its end state.

final class EndgameFiringTests: XCTestCase {
    private typealias F = EndgameFiring
    private typealias R = EndgameTitlesReveal

    /// A 5 by 5 with two blocks, at the corners of its middle row.
    private let board = F.Board(cols: 5, rows: 5, blocks: [10, 14])
    private let cast = ["u1", "u2", "u3"]
    /// Who put each open square right first: rows by person.
    private var owner: [Int: String] {
        var out: [Int: String] = [:]
        for cell in 0..<25 where ![10, 14].contains(cell) { out[cell] = cast[(cell / 5) % 3] }
        return out
    }

    private func said(_ kind: String, _ ids: [String], _ cells: [Int], name: String) -> EndgameTitleSaid {
        EndgameTitleSaid(
            title: EndgameTitle(
                kind: kind, userIds: ids, atSeconds: 10, cells: cells,
                name: EndgameSentence(key: "\(kind).name", args: [:]),
                line: EndgameSentence(key: "\(kind).line", args: [:])),
            name: name, line: "For rattling off five squares in four seconds.")
    }

    /// A feat, the room's moment, and a pair, the rarest last.
    private var titles: [EndgameTitleSaid] {
        [
            said("sprinter", ["u1"], [0, 1, 2, 3], name: "The sprinter"),
            said("rush-hour", [], [20, 21], name: "The rush hour"),
            said("seesaw", ["u2", "u3"], [6, 7, 8], name: "The seesaw"),
        ]
    }

    private var seq: R.Sequence { R.sequence(titles, cast: cast, solo: false, beat: R.Timing.beat) }

    private func reveals(_ s: R.Sequence) -> [R.Card] { s.cards.filter { $0.kind == .reveal } }
    private var closing: R.Card { seq.cards.first { $0.kind == .closing }! }

    private func staged(_ t: Double, finishAt: Double? = -2.85, reduced: Bool = false) -> [F.Tile] {
        F.staging(
            board: board, seq: seq, pos: R.position(seq, at: t), t: t, finishAt: finishAt,
            owner: owner, reduced: reduced)
    }

    private func tile(_ tiles: [F.Tile], _ cell: Int) -> F.Tile? { tiles.first { $0.cell == cell } }

    /// Whether a tile shows anyone's colour on screen.
    private func coloured(_ t: F.Tile) -> Bool {
        guard t.opacity > 0, t.glaze > 0, let coat = t.coat else { return false }
        switch coat {
        case .people(let ids): return !ids.isEmpty
        case .thin(let id): return id != nil
        case .ink: return false
        }
    }

    private func times(_ from: Double, _ to: Double, by step: Double = 0.05) -> [Double] {
        stride(from: from, to: to, by: step).map { $0 }
    }

    // MARK: - The finish turns the board to bisque

    func test_theFinishTurnsTheBoardToBisqueInOneWave_fromTheTopLeft() {
        XCTAssertTrue(
            F.finish(board: board, since: 0, reduced: false).allSatisfy { $0.opacity == 0 },
            "nothing has come up as the last letter lands")
        // Mid-wave the top left square is up before the bottom right.
        let mid = F.finish(board: board, since: F.start + 0.3, reduced: false)
        XCTAssertGreaterThan(tile(mid, 0)!.opacity, 0)
        XCTAssertEqual(tile(mid, 24)!.opacity, 0)
        XCTAssertGreaterThan(tile(mid, 0)!.lift, 0)
        // Once it has passed, every open square is a flush bisque tile, and every block glazed ink.
        let done = F.finish(board: board, since: F.start + F.waveLength(F.spread) + 0.01, reduced: false)
        for t in done {
            XCTAssertEqual(t.opacity, 1, accuracy: 1e-9)
            XCTAssertEqual(t.lift, 0, accuracy: 1e-9)
            if board.blocks.contains(t.cell) {
                XCTAssertEqual(t.coat, .ink)
                XCTAssertEqual(t.glaze, 1, accuracy: 1e-9)
            } else {
                XCTAssertEqual(t.glaze, 0, accuracy: 1e-9, "bisque: no glaze on an open square")
            }
        }
    }

    func test_theFinishWearsNoOnesColour() {
        for s in times(0, 3) {
            XCTAssertFalse(F.finish(board: board, since: s, reduced: false).contains(where: coloured))
        }
    }

    func test_reduceMotion_theFinishHasNoWave_noLift_everySquareAtOnce() {
        for s in times(0, 3) {
            let tiles = F.finish(board: board, since: s, reduced: true)
            XCTAssertTrue(tiles.allSatisfy { $0.lift == 0 && $0.turn == 0 })
            XCTAssertEqual(Set(tiles.map(\.opacity)).count, 1, "every square at once, no diagonal")
        }
    }

    // MARK: - Through the reveal

    func test_nothingBeforeATitlesNameWearsItsColour_thenItsSquaresStayGlazed() {
        let cards = reveals(seq)
        let sprinter = cards[0]
        let name = sprinter.step(.name)!.start
        for t in times(0, name) {
            XCTAssertFalse(staged(t).contains(where: coloured), "at \(t)")
        }
        // Once the name has landed and the tiles have dropped, its squares rest glazed in the
        // person's colour, flush, and the rest of the board is still clay.
        let after = sprinter.end + 0.01
        let tiles = staged(after)
        for cell in [0, 1, 2, 3] {
            XCTAssertEqual(tile(tiles, cell)?.coat, .people(["u1"]))
            XCTAssertEqual(tile(tiles, cell)!.glaze, 1, accuracy: 1e-9)
            XCTAssertEqual(tile(tiles, cell)!.lift, 0, accuracy: 1e-9)
        }
        for cell in [5, 6, 12, 24] {
            XCTAssertEqual(tile(tiles, cell)!.glaze, 0, accuracy: 1e-9, "clay until the closing line")
        }
    }

    func test_theRoomsMomentGlazesNoOne_itsSquaresStayClay() {
        let rush = reveals(seq)[1]
        for t in times(rush.start, rush.end + 0.3) {
            for cell in [20, 21] {
                if let tl = tile(staged(t), cell) { XCTAssertFalse(coloured(tl), "at \(t)") }
            }
        }
    }

    func test_aSharedTitleGlazesInEachNamedPersonsColour() {
        let seesaw = reveals(seq)[2]
        let tiles = staged(seesaw.end + 0.01)
        for cell in [6, 7, 8] { XCTAssertEqual(tile(tiles, cell)?.coat, .people(["u2", "u3"])) }
    }

    func test_thePlayAgainBoardIsBisqueFromTheStart() {
        let tiles = staged(0, finishAt: nil)
        for t in tiles where !board.blocks.contains(t.cell) {
            XCTAssertEqual(t.opacity, 1, accuracy: 1e-9)
            XCTAssertEqual(t.glaze, 0, accuracy: 1e-9)
        }
    }

    // MARK: - The closing line fires the rest

    func test_underTheClosingLine_theRestGlazesInOneWave_inEachSolversColour() {
        let start = closing.start + F.closingAfter
        let mid = staged(start + 0.8)
        let thin = mid.filter {
            if case .thin = $0.coat { return $0.glaze > 0 }
            return false
        }
        XCTAssertFalse(thin.isEmpty, "the wave glazes the open squares as it passes")
        for t in thin { XCTAssertEqual(t.coat, .thin(owner[t.cell])) }
        // The titles' squares sit still through it.
        for cell in [0, 1, 2, 3, 6, 7, 8] {
            XCTAssertEqual(tile(mid, cell)!.lift, 0, accuracy: 1e-9)
            XCTAssertEqual(tile(mid, cell)!.glaze, 1, accuracy: 1e-9)
        }
    }

    func test_atRest_theBoardIsTheFlatMosaic_onlyTheTitlesSquaresGlazed() {
        let end = closing.start + F.closingAfter + F.firedLength(F.spread * F.closingSpread) + 0.01
        let tiles = staged(max(end, seq.restAt + 0.01)).filter { $0.opacity > 0 }
        XCTAssertEqual(Set(tiles.map(\.cell)), [0, 1, 2, 3, 6, 7, 8], "never a fully glazed board at rest")
        let resting = R.resting(titles)
        for r in resting {
            XCTAssertEqual(tile(tiles, r.cell)?.coat, .people(r.who))
            XCTAssertEqual(tile(tiles, r.cell)!.lift, 0, accuracy: 1e-9)
        }
    }

    func test_reduceMotion_theClosingNeverLifts() {
        for t in times(closing.start, seq.restAt + 3) {
            XCTAssertTrue(staged(t, reduced: true).allSatisfy { $0.lift == 0 }, "at \(t)")
        }
    }

    // MARK: - The quiet phone, and a room with no titles

    func test_quietPhone_staysBisqueUntilItsRevealIsOver_thenGlazesAndRestsOnTheMosaic() {
        let glazes = F.glazes(titles)
        let fireAt = 20.0
        for s in times(0, fireAt) {
            XCTAssertFalse(
                F.quiet(board: board, since: s, fireAt: fireAt, glazes: glazes, owner: owner, reduced: false)
                    .contains(where: coloured), "at \(s)")
        }
        let held = F.quiet(board: board, since: fireAt - 0.01, fireAt: fireAt, glazes: glazes, owner: owner, reduced: false)
        XCTAssertTrue(held.filter { !board.blocks.contains($0.cell) }.allSatisfy { $0.glaze == 0 && $0.opacity == 1 })
        let rest = F.quiet(
            board: board, since: fireAt + F.firedLength(F.spread) + 0.01, fireAt: fireAt, glazes: glazes,
            owner: owner, reduced: false
        ).filter { $0.opacity > 0 }
        XCTAssertEqual(Set(rest.map(\.cell)), [0, 1, 2, 3, 6, 7, 8])
        XCTAssertTrue(F.over(since: fireAt + F.firedLength(F.spread) + 0.01, fireAt: fireAt, spread: F.spread))
        XCTAssertFalse(F.over(since: fireAt + 0.5, fireAt: fireAt, spread: F.spread))
    }

    func test_aRoomWithNoTitles_firesAndRestsOnTheMosaicAlone() {
        let rest = F.quiet(
            board: board, since: 5 + F.firedLength(F.spread) + 0.01, fireAt: 5, glazes: [:], owner: owner,
            reduced: false)
        XCTAssertTrue(rest.allSatisfy { $0.opacity == 0 })
    }

    func test_aTitleEarnedTwiceRestsInTheGlazeItTookLast() {
        let twice = [
            said("sprinter", ["u1"], [0, 1], name: "The sprinter"),
            said("closer", ["u2"], [1], name: "The closer"),
        ]
        XCTAssertEqual(F.glazes(twice)[1], ["u2"])
        XCTAssertEqual(F.glazes(twice)[0], ["u1"])
        XCTAssertNil(F.glazes([said("rush-hour", [], [3], name: "The rush hour")])[3], "the room's moment rests no tile")
    }

    func test_theBisqueReplacesTheGreyBloom_theBoardUnderItBloomsInNoOnesColourUntilItLetsGo() {
        XCTAssertTrue(F.plainBloom(live: true, endgame: true, released: false))
        XCTAssertFalse(F.plainBloom(live: true, endgame: true, released: true), "the colours come back at rest")
        XCTAssertFalse(F.plainBloom(live: false, endgame: true, released: false), "a room opened afterwards")
        XCTAssertFalse(F.plainBloom(live: true, endgame: false, released: false), "no endgame: today's bloom")
    }

    // MARK: - The board's light

    func test_theVeilLiftsUnderTheClosingLine_soItsWaveIsSeen() {
        let card = reveals(seq)[0]
        XCTAssertEqual(F.veil(seq: seq, pos: R.position(seq, at: card.start + 0.2), t: card.start + 0.2, reduced: false).board, F.dim)
        let up = closing.start + 0.7
        XCTAssertEqual(F.veil(seq: seq, pos: R.position(seq, at: up), t: up, reduced: false).board, 0, accuracy: 1e-9)
    }
}
