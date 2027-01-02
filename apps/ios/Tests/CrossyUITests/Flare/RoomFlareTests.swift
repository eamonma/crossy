// Calls to the room with no screen (Flare/RoomFlare.swift): a store that hears the server, and a clock moved by hand.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation
import SwiftUI
import XCTest

@testable import CrossyUI

@MainActor
final class RoomFlareTests: XCTestCase {
    private let hands = HandClock()
    private let store = GameStore()
    /// Three words across and five down.
    private let puzzle = GridPuzzle(rows: 3, cols: 5, blocks: [])
    private lazy var clues = ClueBook(
        across: (0..<3).map { row in
            ClueEntry(number: row * 5 + 1, text: "Clue \(row)", cells: (0..<5).map { row * 5 + $0 }, isAcross: true)
        },
        down: (0..<5).map { col in
            ClueEntry(number: col + 1, text: "Down \(col)", cells: (0..<3).map { $0 * 5 + col }, isAcross: false)
        })
    private var at = Date(timeIntervalSinceReferenceDate: 800_000_000)
    /// How far the clock goes on each time it is read, as it does for somebody whose phone is busy.
    private var creep = 0.0
    private var felt: [SolveHaptic] = []
    private var heard: [String] = []
    private var fanClosed = 0
    private lazy var selection = SelectionModel(store: store, puzzle: puzzle)
    private let notice = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "room")
    private lazy var flare = RoomFlare(
        store: store, selection: selection, notice: notice,
        senses: RoomSenses(feel: { [unowned self] in felt.append($0) }, say: { [unowned self] in heard.append($0) }),
        sleep: hands.sleep, now: { [unowned self] in read() })
    private lazy var sight = FlareSight(puzzle: puzzle, clues: clues)

    private func read() -> Date {
        let was = at
        at += creep
        return was
    }

    private func pass(_ seconds: Double) async {
        at += seconds
        await hands.pass(.seconds(seconds))
    }

    private func arrive(as role: Role = .host, here: [String] = ["ana", "leon", "me"]) {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: role),
                    board: Board(
                        seq: store.seq + 1, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: (0..<15).map { _ in Cell(v: nil, by: nil) },
                        participants: ["ana", "leon", "me"].map {
                            Participant(
                                userId: $0, displayName: $0.capitalized, color: "", role: $0 == "me" ? role : .solver,
                                connected: here.contains($0))
                        },
                        cursors: [], recentCommandIds: [], stats: nil))))
    }

    private func begin(as role: Role = .host) {
        arrive(as: role)
        flare.onKeyCalled = { [unowned self] in fanClosed += 1 }
        flare.told(sight)
        flare.listen()
    }

    private func calls(_ who: String, at cell: Int, _ way: Direction = .across) {
        store.receive(.flare(FlareNotice(userId: who, cell: cell, direction: way)))
    }

    private func abandon() {
        store.receive(.gameAbandoned(GameAbandonedMessage(seq: store.seq + 1, at: "", by: "ana")))
        flare.catchUp()
    }

    private var called: [FlareMessage] {
        store.outbox.compactMap { if case .flare(let one) = $0 { one } else { nil } }
    }

    private func tile() -> BarTile? {
        flare.tile(slot: CGRect(x: 0, y: 0, width: 400, height: 70), type: SlotTypeScale(SlotTextSize(.large)))
    }

    // MARK: - Being called

    func testACall_standsFiveSeconds_fades_andIsGone_F10() async {
        begin()
        calls("ana", at: 11)
        XCTAssertTrue(flare.footprint.hasWords)
        XCTAssertEqual(flare.footprint.marks?.marks.wash, [10, 11, 12, 13, 14])
        XCTAssertEqual(flare.line?.here, Copy.room.flare.here(names: "Ana", count: 1))
        XCTAssertEqual(heard.count, 1)
        await pass(FlareBook.holdSeconds - 0.5)
        XCTAssertFalse(flare.isLeaving)
        await pass(0.6)
        XCTAssertTrue(flare.isLeaving)
        XCTAssertTrue(flare.footprint.isStanding)
        await pass(0.5)
        XCTAssertFalse(flare.footprint.isStanding)
        XCTAssertNil(flare.footprint.marks)
        XCTAssertEqual(selection.selection.cell, 0, "it moves nobody (F13)")
    }

    /// The marks' end comes between the clock being read for what is over and being read for what is next.
    func testItIsGone_whenItsEndPassesInTheMiddleOfALook_F10() async {
        begin()
        calls("ana", at: 11)
        // The wake at the start of the fade is late, and runs as the fade ends.
        at += FlareBook.holdSeconds + FlareBook.fadeSeconds - 0.001
        creep = 0.01
        await hands.pass(.seconds(FlareBook.holdSeconds + 0.1))
        creep = 0
        await pass(1)
        XCTAssertNil(flare.footprint.marks)
    }

    /// A press just after the end, before the clock has woken for it.
    func testItIsGone_whenTheReaderPressesAsItEnds_F10() async {
        begin()
        calls("ana", at: 1)
        await pass(FlareBook.holdSeconds + 0.1)
        at += FlareBook.fadeSeconds
        XCTAssertEqual(flare.press(), .none)
        XCTAssertNil(flare.footprint.marks)
        await pass(1)
        XCTAssertNil(flare.footprint.marks)
    }

    /// Its time was up while the reader was out of the room.
    func testItIsGone_whenTheReaderComesBackAfterIt_F10() async {
        begin()
        calls("ana", at: 11)
        flare.leave()
        await pass(60)
        flare.listen()
        XCTAssertNil(flare.footprint.marks)
    }

    func testTheBoardAndTheStickersStepBackForABreath_F9() async {
        begin()
        calls("ana", at: 11)
        XCTAssertEqual(flare.footprint.stickerDim, BoardDuck.depth)
        XCTAssertNotNil(flare.footprint.duck.current)
        await pass(0.8)
        XCTAssertEqual(flare.footprint.stickerDim, 0)
        await pass(0.3)
        XCTAssertNil(flare.footprint.duck.current)
        XCTAssertTrue(flare.footprint.isStanding)
        flare.isStill = true
        calls("ana", at: 1)
        XCTAssertNil(flare.footprint.duck.current, "not with less motion (F17)")
        XCTAssertEqual(flare.footprint.stickerDim, 0)
    }

    /// The stickers' way back belongs to the newest call.
    func testASecondCallInTheFirstOnesBreath_hasItsWholeBreath_F14() async {
        begin()
        calls("ana", at: 11)
        await pass(0.5)
        calls("leon", at: 6)
        await pass(0.5)
        XCTAssertEqual(flare.footprint.stickerDim, BoardDuck.depth)
        await pass(0.5)
        XCTAssertEqual(flare.footprint.stickerDim, 0)
    }

    func testWhatCoversTheBoard_endsACall_andTakesNone_F16() {
        begin()
        calls("ana", at: 11)
        sight.isInSight = false
        flare.told(sight)
        XCTAssertFalse(flare.footprint.isStanding)
        calls("ana", at: 11)
        sight.isInSight = true
        flare.told(sight)
        XCTAssertFalse(flare.footprint.isStanding)
        XCTAssertEqual(heard.count, 1)
    }

    /// Whoever watches has no key to lose, and the call goes for them as for everybody.
    func testTheEndOfTheGameTakesTheCall_forWhoeverWatchesToo_F10() {
        begin(as: .spectator)
        calls("ana", at: 11)
        XCTAssertTrue(flare.footprint.isStanding)
        abandon()
        XCTAssertFalse(flare.footprint.isStanding)
        XCTAssertNil(flare.footprint.duck.current)
    }

    /// The live room stands before its puzzle has loaded.
    func testThePuzzleIsTheOneTheRoomHasNow() {
        arrive()
        flare.told(FlareSight(puzzle: GridPuzzle(rows: 1, cols: 1, blocks: []), clues: .empty, isInSight: false))
        flare.listen()
        flare.told(sight)
        calls("ana", at: 11)
        XCTAssertEqual(flare.line?.clue, "Clue 2")
    }

    // MARK: - In the bar

    func testThePressGivesTheClueItsPlace_andWhoCalledIsSmall_F10() {
        begin()
        calls("ana", at: 11)
        XCTAssertNil(tile())
        flare.personActed()
        XCTAssertFalse(flare.footprint.hasWords)
        XCTAssertTrue(flare.footprint.isStanding)
        XCTAssertEqual(tile()?.face, .people([store.member("ana")]))
        XCTAssertEqual(tile()?.leads, true)
    }

    func testACallToTheReadersOwnWord_neverHasTheWords_andLeadsNowhere_F12() {
        begin()
        calls("ana", at: 1)
        XCTAssertFalse(flare.footprint.hasWords)
        XCTAssertEqual(tile()?.leads, false)
        XCTAssertEqual(flare.press(), .none)
    }

    func testGoing_andTheWayBackForFourSeconds_F12() async {
        begin()
        calls("ana", at: 11)
        let there = GridSelection(cell: 11, isAcross: true)
        XCTAssertEqual(flare.press(), .go(there))
        XCTAssertEqual(selection.selection, there)
        XCTAssertEqual(tile()?.face, .back)
        XCTAssertEqual(flare.press(), .back(GridSelection(cell: 0, isAcross: true)))
        XCTAssertEqual(selection.selection.cell, 0)
        XCTAssertFalse(flare.footprint.isStanding)
        calls("ana", at: 11)
        await pass(3)
        _ = flare.press()
        await pass(3)
        XCTAssertTrue(flare.footprint.isStanding, "longer than the marks, for the way back")
        await pass(1.1)
        XCTAssertFalse(flare.footprint.isStanding)
        XCTAssertEqual(flare.press(), .none)
        XCTAssertEqual(selection.selection, there)
    }

    // MARK: - Calling

    func testAHoldCallsOnce_closesTheFan_andRests_F3_F5() async {
        begin()
        flare.keyDown()
        XCTAssertEqual(flare.face(on: .studio, fill: nil)?.holding, true)
        await pass(FlareCall.holdSeconds)
        XCTAssertEqual(called, [FlareMessage(cell: 0, direction: .across)])
        XCTAssertEqual(fanClosed, 1)
        XCTAssertEqual(felt, [.flareSent])
        flare.keyUp(fromSlide: false)
        XCTAssertEqual(notice.said?.text, RoomNotice.flareSent(label: clues.across[0].spokenName).text)
        XCTAssertTrue(flare.isResting)
        flare.keyActivated()
        flare.callEveryone(to: GridSelection(cell: 6, isAcross: true))
        XCTAssertEqual(called.count, 1)
        await pass(FlareCall.restSeconds + 0.1)
        XCTAssertFalse(flare.isResting)
        flare.callEveryone(to: GridSelection(cell: 6, isAcross: true))
        XCTAssertEqual(called.last, FlareMessage(cell: 6, direction: .across))
        XCTAssertEqual(fanClosed, 1, "a clue's menu has closed itself")
    }

    func testATapSaysHow_andASlideSaysNothing_F3() async {
        begin()
        flare.keyDown()
        flare.keyUp(fromSlide: true)
        XCTAssertNil(notice.said)
        flare.keyDown()
        await pass(0.1)
        flare.keyUp(fromSlide: false)
        XCTAssertEqual(notice.said?.text, RoomNotice.flareHoldHint.text)
        await pass(1)
        XCTAssertEqual(called, [])
    }

    func testTheEndOfTheGame_orLeavingTheRoom_endsAHold_F2() async {
        begin()
        flare.keyDown()
        abandon()
        XCTAssertNil(flare.face(on: .studio, fill: nil))
        await pass(1)
        XCTAssertEqual(called, [])
        arrive()
        flare.keyDown()
        flare.leave()
        await pass(1)
        XCTAssertEqual(called, [])
    }

    func testOnlyWhoeverPlaysHasAKey_F2() {
        XCTAssertFalse(flare.isOffered, "not before the room has said who this is")
        begin(as: .spectator)
        XCTAssertFalse(flare.isOffered)
        arrive(as: .solver)
        XCTAssertTrue(flare.isOffered)
    }

    func testWhoeverIsAwayIsOfferedWithTheWords_whereTheyCanBeAsked_A8() {
        begin()
        arrive(here: ["me", "ana"])
        flare.keyActivated()
        XCTAssertNil(notice.said?.away)
        sight.canAsk = true
        flare.told(sight)
        at += FlareCall.restSeconds
        flare.keyActivated()
        XCTAssertEqual(notice.said?.away?.people.map(\.userId), ["leon"])
    }
}
