// A board draws a letter in the hand it was written in (PROTOCOL.md section 4, D54): from the same composite as the
// letter itself, in its writer's colour, and in print wherever the hand does not read.

import CrossyDesign
import CrossyHand
import CrossyProtocol
import CrossyStore
import SwiftUI
import XCTest

@testable import CrossyUI

@MainActor
final class BoardHandTests: XCTestCase {
    private let mini = GridPuzzle(rows: 5, cols: 5, blocks: [4, 20])

    /// One line down the middle of its square, a little different for each `x`.
    private static func hand(_ x: Double = 0.5) -> String {
        let line = [HandPoint(x: x, y: 0.2, width: 0.07, time: 0), HandPoint(x: x, y: 0.8, width: 0.07, time: 0.3)]
        return Hand(lines: [line]).text ?? ""
    }

    private func store(_ written: [Int: Cell], status: GameStatus = .ongoing) -> GameStore {
        let store = GameStore()
        let cells = (0..<25).map { written[$0] ?? Cell(v: nil, by: nil) }
        let people = [("ana", "#7F77DD"), ("bee", "#2B9C8F")].map {
            Participant(userId: $0, displayName: $0, color: $1, role: .solver, connected: true)
        }
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "ana", role: .solver),
                    board: Board(
                        seq: 3, status: status, firstFillAt: nil, completedAt: nil, abandonedAt: nil, cells: cells,
                        participants: people, cursors: [], recentCommandIds: [], stats: nil))))
        return store
    }

    private func frame(_ store: GameStore, ground: GridGround = .studio) -> GridFrame {
        GridFrame(store: store, puzzle: mini, selection: nil, ground: ground)
    }

    func test_aHandIsTheStoresComposite_overlayIncluded_INV10() {
        let store = store([0: Cell(v: "S", by: "ana", h: Self.hand()), 6: Cell(v: "A", by: "bee")])
        XCTAssertEqual(Set(frame(store).hands.keys), [0], "a typed letter has none")
        store.placeLetter(cell: 1, value: "O", hand: Self.hand(0.4))
        XCTAssertEqual(Set(frame(store).hands.keys), [0, 1], "one not yet sent is drawn as it will be")
        store.placeLetter(cell: 0, value: "S")
        XCTAssertEqual(Set(frame(store).hands.keys), [1], "the same letter typed over it is print")
        store.clearCell(cell: 1)
        XCTAssertTrue(frame(store).hands.isEmpty)
    }

    func test_aHandThatDoesNotReadIsThePrintedLetter_D54() {
        let store = store([0: Cell(v: "S", by: "ana", h: "not a hand"), 1: Cell(v: "T", by: "bee", h: "AgEC")])
        XCTAssertTrue(frame(store).hands.isEmpty)
        XCTAssertEqual(frame(store).values[0], "S")
    }

    func test_aFriendsHandIsInTheirColour_andYoursInTheBoardsInk() {
        let store = store([
            0: Cell(v: "S", by: "ana", h: Self.hand()), 6: Cell(v: "A", by: "bee", h: Self.hand()),
            7: Cell(v: "B", by: "gone", h: Self.hand()),
        ])
        for ground in [GridGround.studio, .observatory] {
            let hands = frame(store, ground: ground).hands
            XCTAssertNil(hands[0]?.color)
            XCTAssertEqual(
                hands[6]?.color, ground.rosterColor(GridPresence.rosterColor(wireColor: "#2B9C8F", userId: "bee")))
            XCTAssertEqual(
                hands[7]?.color, ground.rosterColor(IdentityRoster.color(for: "gone")), "somebody who has left")
        }
        // Yours over a friend's is yours before the room has answered.
        store.placeLetter(cell: 6, value: "B", hand: Self.hand(0.3))
        XCTAssertNil(frame(store).hands[6]?.color)
    }

    func test_aFinishedBoardIsAllInk() {
        let store = store([6: Cell(v: "A", by: "bee", h: Self.hand())], status: .completed)
        let hand = frame(store).hands[6]
        XCTAssertNotNil(hand)
        XCTAssertNil(hand?.color, "who wrote it is the colour under it")
    }

    func test_aRebusEntryOpenOnAHandwrittenSquareIsWhatShows_R7() {
        let store = store([0: Cell(v: "S", by: "ana", h: Self.hand())])
        let shown = frame(store).composing(RebusEntry.open(cell: 0, value: "S"), pencil: false)
        XCTAssertNil(shown.hands[0])
        XCTAssertEqual(shown.values[0], "S")
    }

    // MARK: - The colour

    func test_aColourReadsOnEverySquareItCanStandOn() {
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let own = ground.rosterColor(identity)
                for paper in [ground.board.cell, ground.board.check, ground.board.cell.mixed(toward: own, amount: 0.4)] {
                    let drawn = HandPaint.color(own, on: paper, ink: ground.tokens.ink)
                    XCTAssertGreaterThanOrEqual(drawn.contrast(with: paper), HandPaint.floor, "\(ground)")
                    let plain = own.mixed(toward: ground.tokens.ink, amount: 0.15)
                    if plain.contrast(with: paper) >= HandPaint.floor { XCTAssertEqual(drawn, plain) }
                }
            }
        }
    }

    // MARK: - The shapes

    func test_aShapeIsMadeOnce() {
        let shapes = HandShapes(most: 4)
        let first = shapes.path(Self.hand())
        XCTAssertNotNil(first)
        XCTAssertEqual(shapes.path(Self.hand()), first)
        XCTAssertEqual(shapes.made, 1)
        XCTAssertNil(shapes.path("not a hand"))
        XCTAssertNil(shapes.path("not a hand"))
        XCTAssertEqual(shapes.made, 2, "one that does not read is not read twice")
        for x in 1...9 { _ = shapes.path(Self.hand(Double(x) / 10)) }
        XCTAssertLessThanOrEqual(shapes.count, 4, "it does not grow without end")
    }

    func test_aLineTooThinToSeeIsAsWideAsAStem() throws {
        let thin = Hand(lines: [[HandPoint(x: 0.5, y: 0.2, width: 0.008, time: 0), HandPoint(x: 0.5, y: 0.8, width: 0.008, time: 0.2)]])
        XCTAssertEqual(thin.path().boundingRect.width, HandPaint.least, accuracy: 0.0001)
    }

    // MARK: - The finished board

    func test_theFinishedBoardKeepsTheHandOfTheLetterThatStands_D54() {
        let store = store([0: Cell(v: "S", by: "ana", h: Self.hand()), 6: Cell(v: "A", by: "bee")], status: .completed)
        XCTAssertEqual(Set(store.finishedHands(mini).keys), [0])
        XCTAssertTrue(self.store([0: Cell(v: "S", by: "ana", h: Self.hand())]).finishedHands(mini).isEmpty)

        func key(_ value: String, by: String, at: Double) -> EndgameKeystroke {
            EndgameKeystroke(cell: 0, userId: by, value: value, atSeconds: at, correct: true, first: false)
        }
        let log = EndgamePlayLog(EndgameKeystrokes(durationSeconds: 9, events: [key("S", by: "bee", at: 1), key("S", by: "ana", at: 5)], rows: []))
        let painter = StagePainter(log: log, colorOf: { _ in GridGround.studio.tokens.ink })
        XCTAssertEqual(painter.board(index: 1, puzzle: mini)[0]?.isLast, false, "written over since")
        XCTAssertEqual(painter.board(index: 2, puzzle: mini)[0]?.isLast, true)
    }
}
