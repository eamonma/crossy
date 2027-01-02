// Asking and being asked in a room with no screen (Asks/RoomAsking.swift): a store that hears the server, the room's
// routes answered by a stand-in, and what the room is told by hand.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation
import SwiftUI
import XCTest

@testable import CrossyUI

@MainActor
final class RoomAskingTests: XCTestCase {
    private let store = GameStore()
    private let port = AskStandIn()
    private let notice = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "room")
    private var felt: [SolveHaptic] = []
    private var heard: [String] = []
    private var waysMade = 0
    private lazy var senses = RoomSenses(
        feel: { [unowned self] in felt.append($0) }, say: { [unowned self] in heard.append($0) })
    private lazy var selection = SelectionModel(store: store, puzzle: AskSample.puzzle)
    private lazy var flare = RoomFlare(store: store, selection: selection, notice: notice, senses: senses)
    private lazy var asks: AskRoomModel = {
        let asks = AskRoomModel(port: port)
        asks.stand(in: notice)
        asks.senses = senses
        return asks
    }()
    private lazy var asking = RoomAsking(store: store, selection: selection, flare: flare)
    private var sight = AskSight(puzzle: AskSample.puzzle, clues: AskSample.clues)

    private func clue(_ number: Int, _ way: Direction = .across) -> ClueEntry {
        AskSample.clues.entry(ClueName(number: number, direction: way))!
    }

    private func arrive(as role: Role = .host, letters: Set<Int> = [], status: GameStatus = .ongoing) {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: role),
                    board: Board(
                        seq: store.seq + 1, status: status, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: (0..<9).map { Cell(v: letters.contains($0) ? "E" : nil, by: letters.contains($0) ? "ana" : nil) },
                        participants: ["me", "leon", "ana"].map {
                            Participant(
                                userId: $0, displayName: $0.capitalized, color: IdentityRoster.wire(slot: 2),
                                role: $0 == "me" ? role : .solver, connected: $0 != "leon")
                        },
                        cursors: [], recentCommandIds: [], stats: nil))))
    }

    private func begin(as role: Role = .host, letters: Set<Int> = []) {
        arrive(as: role, letters: letters)
        flare.told(FlareSight(puzzle: AskSample.puzzle, clues: AskSample.clues))
        asking.told(sight)
        asking.meets(asks)
        asking.listen()
    }

    private func asked(by who: String, about clue: ClueEntry, at second: Int = 1, isFilled: Bool = false) {
        store.receive(
            .asked(AskedNotice(by: who, clue: clue.ref, askedAt: AskSample.time(second), wasFilled: isFilled)))
        asking.catchUp()
    }

    private func tile() -> BarTile? {
        asking.tile(slot: CGRect(x: 0, y: 0, width: 400, height: 70), type: SlotTypeScale(SlotTextSize(.large)))
    }

    /// Everything that was sent has been answered.
    private func settle() async { for _ in 0..<200 { await Task.yield() } }

    // MARK: - Who can be asked

    func testASquareHeld_hasTheMenuOfItsWord_andTheCursorGoesThere_A1() throws {
        begin()
        let hold = try XCTUnwrap(asking.hold { self.waysMade += 1 })
        let square = try XCTUnwrap(hold.held(4))
        XCTAssertEqual(square.menu.clue, clue(4))
        XCTAssertEqual(selection.selection.cell, 0, "not until the menu is up")
        hold.onOpen(square)
        XCTAssertEqual(selection.selection, GridSelection(cell: 4, isAcross: true))
        XCTAssertEqual(waysMade, 1)
    }

    func testWhoeverWatches_orHasNobodyToAsk_orIsDone_hasNoMenu_A4() {
        begin(as: .spectator)
        XCTAssertNil(asking.hold {})
        XCTAssertNil(asking.byName {})
        arrive()
        XCTAssertNotNil(asking.hold {})
        arrive(status: .completed)
        XCTAssertNil(asking.hold {})
        let alone = RoomAsking(store: store, selection: selection, flare: flare)
        alone.told(sight)
        XCTAssertNil(alone.hold {}, "a room with no asking in it")
    }

    func testAMenuAskedForByName_goesWithTheGame_A4_A5() {
        begin()
        asking.byName { self.waysMade += 1 }?.onAsk(clue(5))
        XCTAssertEqual(asking.named?.menu.clue, clue(5))
        XCTAssertEqual(waysMade, 1)
        XCTAssertEqual(selection.selection.cell, 0, "it moves no cursor")
        arrive(status: .completed)
        asking.catchUp()
        XCTAssertNil(asking.named)
    }

    func testOnePress_asksOnePerson_orCallsEverybody_A6_A7() async {
        begin(letters: [6, 7, 8])
        asking.choose(.person("leon"), about: clue(5))
        await settle()
        XCTAssertEqual(port.asked, [AskRequest(userId: "leon", clue: clue(5).ref, filled: true)])
        XCTAssertEqual(felt, [.asked])
        asking.choose(.everyone, about: clue(4))
        XCTAssertEqual(store.outbox.last, .flare(FlareMessage(cell: 3, direction: .across)))
        XCTAssertTrue(flare.isResting)
        asking.choose(.person("nobody"), about: clue(4))
        await settle()
        XCTAssertEqual(port.asked.count, 1)
    }

    // MARK: - Being asked

    func testAnAsk_isMarked_spoken_andHasWords_andMovesNobody_A11_A14() {
        begin()
        asked(by: "ana", about: clue(5))
        XCTAssertTrue(asking.footprint.hasWords)
        XCTAssertEqual(asking.footprint.marks[clue(5).id]?.people.map(\.userId), ["ana"])
        XCTAssertEqual(heard, [Copy.asking.askedClue(names: "Ana", label: clue(5).spokenName, clue: clue(5).text)])
        XCTAssertTrue(asking.leadsThere)
        XCTAssertNil(tile())
        XCTAssertEqual(selection.selection.cell, 0)
    }

    func testTheLineIsSeen_onlyWhileNothingIsOverItAndNobodyBeforeIt_A14() {
        begin()
        asked(by: "ana", about: clue(5))
        XCTAssertTrue(asks.line.isSeen)
        sight.isBarFree = false
        asking.told(sight)
        XCTAssertFalse(asks.line.isSeen)
        XCTAssertTrue(asking.footprint.hasWords, "who has them is not an ask's to say")
        (sight.isBarFree, sight.isInSight) = (true, false)
        asking.told(sight)
        XCTAssertFalse(asks.line.isSeen || asking.footprint.hasWords)
        sight.isInSight = true
        asking.told(sight)
        XCTAssertTrue(asks.line.isSeen && asking.footprint.hasWords)
    }

    func testAPressMakesItSmall_andAPressOnThatOpensIt_A25_A27() {
        begin()
        asked(by: "ana", about: clue(5))
        asked(by: "leon", about: clue(4), at: 2)
        asking.personActed()
        XCTAssertFalse(asking.footprint.hasWords)
        XCTAssertEqual(tile()?.tag, clue(4).tag)
        XCTAssertEqual(tile()?.more, 1)
        asking.openLine()
        XCTAssertTrue(asking.footprint.hasWords)
    }

    func testGoingThere_andBack_A14() {
        begin(letters: [6])
        asked(by: "ana", about: clue(5))
        XCTAssertTrue(asking.press())
        XCTAssertEqual(selection.selection, GridSelection(cell: 7, isAcross: true), "its first empty square")
        asking.catchUp()
        XCTAssertEqual(tile()?.face, .back)
        XCTAssertTrue(asking.press())
        XCTAssertEqual(selection.selection.cell, 0)
        XCTAssertNil(asking.line)
        XCTAssertFalse(asking.press())
    }

    func testTheMarkAndTheLineGo_asTheClueIsFilledIn_A13() {
        begin(letters: [6, 7])
        asked(by: "ana", about: clue(5))
        store.placeLetter(cell: 8, value: "E", commandId: "c")
        asking.catchUp()
        XCTAssertEqual(asking.footprint.marks, [:])
        XCTAssertNil(asking.line)
    }

    func testGoingFromAFilledClue_orFromTheRoom_endsItsAsk_A13() async {
        begin(letters: [6, 7, 8])
        asked(by: "ana", about: clue(5), isFilled: true)
        selection.jump(to: GridSelection(cell: 6, isAcross: true))
        asking.catchUp()
        await settle()
        XCTAssertEqual(port.visited, [])
        asking.leave()
        await settle()
        XCTAssertEqual(port.visited.map(\.clue), [clue(5).ref])
    }

    func testTheEndOfTheGame_takesEverything_A13_A26() async {
        begin()
        asked(by: "ana", about: clue(5))
        asked(by: "ana", about: clue(4), at: 2)
        asking.dismiss(clue(4))
        store.receive(.gameAbandoned(GameAbandonedMessage(seq: store.seq + 1, at: "", by: "ana")))
        asking.catchUp()
        await settle()
        XCTAssertNil(asking.line)
        XCTAssertEqual(asking.footprint.marks, [:])
        XCTAssertEqual(port.dismissed.map(\.clue), [clue(4).ref], "nothing is left to undo")
    }

    // MARK: - Opening

    func testWhatWaits_isReadOnceTheRoomHasSaidWhoThisIs_A15() async {
        port.waits = RoomAsks(muted: true, asks: [AskSample.ask(5, .across, by: "ana")])
        asking.told(sight)
        asking.meets(asks)
        await asking.refresh()
        XCTAssertEqual(port.reads, 0)
        arrive()
        await asking.refresh()
        XCTAssertEqual(port.reads, 1)
        XCTAssertEqual(asking.footprint.marks.count, 1)
        XCTAssertFalse(asking.footprint.hasWords)
        XCTAssertEqual(asking.muted?.wrappedValue, true)
        asks.hasPhone = false
        XCTAssertNil(asking.muted)
    }

    /// Pressed their way here by an ask, before the puzzle has loaded.
    func testItLandsOnTheClue_onceThereIsABoard_andOnce_A18_A19() {
        asks.land(on: clue(5).ref)
        sight.isOpen = false
        begin(letters: [6, 7, 8])
        XCTAssertFalse(asking.lands())
        sight.isOpen = true
        asking.told(sight)
        XCTAssertTrue(asking.isLandingReady)
        XCTAssertTrue(asking.lands())
        XCTAssertEqual(selection.selection, GridSelection(cell: 6, isAcross: true))
        XCTAssertFalse(asking.lands())
        asks.land(on: clue(4).ref)
        arrive(status: .completed)
        XCTAssertFalse(asking.lands(), "a finished room opens as one")
        XCTAssertEqual(selection.selection.cell, 6)
        XCTAssertNil(asks.landing)
    }

    /// The asking outlives its screen, and a room that is opened again meets the same.
    func testAnotherAsking_isHeardFromItsStart() {
        begin()
        sight.isInSight = false
        asking.told(sight)
        sight.isInSight = true
        asking.told(sight)
        let other = AskRoomModel(port: port)
        asking.meets(other)
        XCTAssertTrue(other.line.isSeen)
        store.receive(.asked(AskedNotice(by: "ana", clue: clue(5).ref, askedAt: AskSample.time(1))))
        XCTAssertEqual(other.book.asks.count, 1)
        XCTAssertEqual(asks.book.asks.count, 0)
    }
}
