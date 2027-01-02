// Reacting in a room with no screen (Reactions/RoomReactions.swift): a store that hears the server, and a clock moved by
// hand.

import CrossyProtocol
import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

@MainActor
final class RoomReactionsTests: XCTestCase {
    private let hands = HandClock()
    private let store = GameStore()
    /// Five by five, with the middle square black.
    private let puzzle = GridPuzzle(rows: 5, cols: 5, blocks: [12])
    private let five = ReactionPolicy.defaultSet
    private var at = Date(timeIntervalSinceReferenceDate: 800_000_000)
    private var felt: [SolveHaptic] = []
    private lazy var selection = SelectionModel(store: store, puzzle: puzzle)
    private lazy var flare = RoomFlare(
        store: store, selection: selection,
        notice: RoomNoticeModel(places: Places(announce: { _ in }), gameId: "room"),
        senses: RoomSenses(feel: { _ in }, say: { _ in }), sleep: hands.sleep, now: { [unowned self] in at })
    private lazy var reactions = RoomReactions(
        store: store, selection: selection, flare: flare,
        senses: RoomSenses(feel: { [unowned self] in felt.append($0) }), sleep: hands.sleep, now: { [unowned self] in at })

    private func pass(_ seconds: Double) async {
        at += seconds
        await hands.pass(.seconds(seconds))
    }

    private func begin() {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: .host),
                    board: Board(
                        seq: 1, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: (0..<25).map { _ in Cell(v: nil, by: nil) },
                        participants: [
                            Participant(userId: "me", displayName: "Me", color: "", role: .host, connected: true)
                        ], cursors: [], recentCommandIds: [], stats: nil))))
        reactions.told(puzzle)
        reactions.listen()
        flare.told(FlareSight(puzzle: puzzle, clues: .empty))
    }

    private func said(_ emoji: String, at cell: Int) {
        store.receive(.reaction(ReactionMessage(userId: "ana", emoji: emoji, cell: cell)))
    }

    private var sent: [ReactMessage] {
        store.outbox.compactMap { if case .react(let one) = $0 { one } else { nil } }
    }

    private func stand() {
        reactions.play(.hold)
        reactions.play(.release(over: nil, onKey: true))
    }

    // MARK: - Sending

    func testItGoesWhereTheReaderStands_orWhereAnEndgameSays_andIsOnTheBoardAtOnce() {
        begin()
        selection.jump(to: GridSelection(cell: 7, isAcross: true))
        reactions.fire(five[0])
        reactions.fire(five[1], at: 3)
        XCTAssertEqual(sent, [ReactMessage(emoji: five[0], cell: 7), ReactMessage(emoji: five[1], cell: 3)])
        XCTAssertEqual(reactions.stickers.stickers.map(\.cell), [7, 3])
        XCTAssertEqual(felt, [.reactionSent, .reactionSent])
    }

    func testOnlyOneOfTheirOwnFive_andFiveInASecond() {
        begin()
        reactions.fire("🦩")
        XCTAssertEqual(sent, [])
        for _ in 0..<7 { reactions.fire(five[0]) }
        XCTAssertEqual(sent.count, 5)
        XCTAssertEqual(felt.count, 5)
        at += 1
        reactions.fire(five[0])
        XCTAssertEqual(sent.count, 6)
    }

    // MARK: - The fan

    func testAFanThatStands_isOverAfterThreeSeconds_andAnotherHasItsOwn() async {
        begin()
        stand()
        await pass(2)
        reactions.play(.tapEmoji(0))
        XCTAssertFalse(reactions.fan.isOpen)
        stand()
        await pass(2)
        XCTAssertTrue(reactions.fan.isOpen)
        await pass(1.1)
        XCTAssertFalse(reactions.fan.isOpen)
    }

    /// The phone's own clock can be a little behind the one that wakes it, and the fan is not left standing for that.
    func testAFanIsOver_wherePhonesTwoClocksDoNotAgree() async {
        begin()
        stand()
        at += ReactionFanModel.tapOpenIdleSeconds - 0.005
        await hands.pass(.seconds(ReactionFanModel.tapOpenIdleSeconds))
        await pass(0.05)
        XCTAssertFalse(reactions.fan.isOpen)
    }

    func testAFanUnderAFinger_staysAsLongAsTheFinger() async {
        begin()
        reactions.play(.slide(2))
        await pass(60)
        reactions.tapAway()
        XCTAssertEqual(reactions.fan.highlighted, 2)
        reactions.play(.release(over: 2, onKey: false))
        XCTAssertEqual(sent.map(\.emoji), [five[2]])
    }

    /// The finger that called has done what it came for: it opens nothing until it is up.
    func testACallClosesTheFan_andItsFingerIsSpent_F5() async {
        begin()
        reactions.play(.slide(nil))
        reactions.play(.callDown)
        await pass(FlareCall.holdSeconds)
        XCTAssertFalse(reactions.fan.isOpen)
        reactions.play(.slide(0))
        XCTAssertFalse(reactions.fan.isOpen)
        reactions.play(.release(over: 0, onKey: false))
        XCTAssertEqual(sent, [])
        reactions.play(.slide(0))
        XCTAssertTrue(reactions.fan.isOpen)
    }

    func testAnotherFive_closesTheFan_andTheSameFiveDoesNot_D25() {
        begin()
        stand()
        reactions.offer(five)
        XCTAssertTrue(reactions.fan.isOpen)
        let own = ["🎉"] + five.dropFirst()
        reactions.offer(own)
        XCTAssertFalse(reactions.fan.isOpen)
        reactions.fire("🎉")
        XCTAssertEqual(sent.map(\.emoji), ["🎉"])
    }

    // MARK: - Somebody else's

    func testAnythingIsDrawn_andFeltBesideTheReadersWord() {
        begin()
        said("🦩", at: 7)
        XCTAssertEqual(felt, [.reactionLanded], "one square from it")
        said("🦩", at: 24)
        XCTAssertEqual(felt.count, 1)
        XCTAssertEqual(reactions.stickers.stickers.map(\.cell), [7, 24])
    }

    func testNotFelt_wherePeopleTurnedThatOff() {
        let was = ReactionSettings.receiveHapticsEnabled
        defer { ReactionSettings.receiveHapticsEnabled = was }
        ReactionSettings.receiveHapticsEnabled = false
        begin()
        said("🦩", at: 1)
        XCTAssertEqual(felt, [])
        XCTAssertEqual(reactions.stickers.stickers.count, 1)
    }

    func testOnNoSquare_itIsNothing_andThePuzzleIsTheOneTheRoomHasNow() {
        reactions.told(GridPuzzle(rows: 1, cols: 1, blocks: []))
        begin()
        for cell in [-1, 12, 25] { said("🔥", at: cell) }
        XCTAssertEqual(reactions.stickers.stickers.count, 0)
        said("🔥", at: 24)
        XCTAssertEqual(reactions.stickers.stickers.count, 1)
    }
}
