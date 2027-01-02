// A whole check vote with no screen (Vote/RoomVote.swift): a store that hears the server, and a clock moved by hand.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

@MainActor
final class RoomVoteTests: XCTestCase {
    private typealias Say = Copy.check.vote.announce
    private let hands = HandClock()
    private let store = GameStore()
    private let puzzle = GridPuzzle(rows: 1, cols: 3, blocks: [])
    private var at = Date(timeIntervalSince1970: 1_800_000_000)
    private var felt: [SolveHaptic] = []
    private var heard: [String] = []
    private lazy var vote = RoomVote(
        store: store,
        senses: VoteSenses(feel: { [unowned self] in felt.append($0) }, say: { [unowned self] in heard.append($0) }),
        sleep: hands.sleep, now: { [unowned self] in at })

    private func pass(_ seconds: Double) async {
        at += seconds
        await hands.pass(.seconds(seconds))
    }

    private func time(_ after: Double = 0) -> String { (at + after).ISO8601Format() }
    private var next: Int { store.seq + 1 }

    private func arrive(_ open: BoardCheckVote? = nil, here: [String] = ["leon", "mara", "me"], letters: Int = 3) {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: .host),
                    board: Board(
                        seq: next, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: (0..<3).map { Cell(v: $0 < letters ? "E" : nil, by: $0 < letters ? "leon" : nil) },
                        checkVote: open,
                        participants: ["leon", "mara", "me", "watcher"].map {
                            Participant(
                                userId: $0, displayName: $0, color: "", role: $0 == "watcher" ? .spectator : .solver,
                                connected: here.contains($0) || $0 == "watcher")
                        },
                        cursors: [], recentCommandIds: [], stats: nil))))
    }

    /// In the room, with a place for a vote and a letter keyboard.
    private func begin() {
        arrive()
        vote.listen()
        vote.told(VoteHands())
    }

    @discardableResult
    private func open(by: String = "mara", _ electorate: [String] = ["leon", "mara", "me"]) -> Int {
        let id = next
        store.receive(
            .checkVoteOpened(
                CheckVoteOpenedMessage(
                    seq: id, by: by, electorate: electorate, needed: electorate.count / 2 + 1, expiresAt: time(30),
                    commandId: "o", at: time())))
        return id
    }

    private func close(_ id: Int, _ outcome: CheckVoteOutcome, _ reason: CheckVoteCloseReason? = nil) {
        store.receive(
            .checkVoteClosed(
                CheckVoteClosedMessage(seq: next, voteSeq: id, outcome: outcome, reason: reason, at: time())))
    }

    private func check(wrong: [Int] = [0, 2]) {
        store.receive(
            .puzzleChecked(
                PuzzleCheckedMessage(seq: next, wrongCells: wrong, checkCount: 1, by: "mara", commandId: "o", at: time())))
    }

    private var commands: [ClientMessage] { store.outbox }

    // MARK: - Asking

    func testOnlyAFullBoardIsAskedAbout_asTheServerHasIt() {
        begin()
        XCTAssertTrue(vote.propose(over: puzzle))
        XCTAssertEqual(commands.count, 1)
        arrive(letters: 2)
        XCTAssertFalse(vote.propose(over: puzzle))
        XCTAssertEqual(commands.count, 1)
    }

    func testWhoeverOnlyWatches_orIsAway_isNobodyToAsk_D32() {
        arrive()
        XCTAssertFalse(vote.isAlone)
        arrive(here: ["me"])
        XCTAssertTrue(vote.isAlone)
    }

    // MARK: - How it ends

    func testAPass_isCheckingThroughTheBreathAndTheWash_andTheCountStands_U6() async {
        begin()
        close(open(), .passed)
        XCTAssertEqual(vote.cameTo, VoteCameTo(text: Copy.check.vote.checking, isPassing: true))
        check()
        XCTAssertEqual(vote.footprint.washStartedAt, at.timeIntervalSinceReferenceDate + RoomVote.breath)
        XCTAssertEqual(felt, [.checkVoteOpened])
        await pass(RoomVote.breath)
        XCTAssertEqual(felt, [.checkVoteOpened, .checkVotePassed])
        XCTAssertEqual(heard.last, Copy.check.vote.checking)
        await pass(1)
        XCTAssertNil(vote.footprint.washStartedAt)
        XCTAssertEqual(vote.cameTo?.text, Copy.check.vote.toFix(count: 2))
        XCTAssertEqual(heard.last, Say.toFix(count: 2))
        await pass(60)
        XCTAssertTrue(vote.footprint.hasWords, "for whoever looks back")
    }

    func testACheckThatTheConnectionTook_isNotWaitedForForEver() async {
        begin()
        close(open(), .passed)
        vote.personActed()
        await pass(RoomVote.checkIsLost - 1)
        XCTAssertTrue(vote.footprint.hasWords, "no key ends it")
        await pass(1)
        XCTAssertNil(vote.cameTo)
        check()
        XCTAssertEqual(felt.last, .checkLanded)
        XCTAssertNil(vote.footprint.washStartedAt)
    }

    func testANewQuestionInTheWash_isNotAnsweredByTheCountOfTheLast() async {
        begin()
        close(open(), .passed)
        check()
        await pass(RoomVote.breath)
        open()
        XCTAssertNil(vote.cameTo)
        await pass(1)
        XCTAssertNil(vote.cameTo)
        XCTAssertNil(vote.footprint.washStartedAt, "the marks are in all the same")
        XCTAssertEqual(heard.last, Say.elector(name: "mara"))
    }

    /// The setting can change while the room stands.
    func testLessMotionIsReadAsTheCheckComes() {
        begin()
        vote.isStill = true
        close(open(), .passed)
        check()
        XCTAssertNil(vote.footprint.washStartedAt)
        XCTAssertEqual(felt.last, .checkVotePassed)
        XCTAssertEqual(vote.cameTo?.text, Copy.check.vote.toFix(count: 2))
    }

    func testWhatItCameTo_isThereLongEnoughToBeRead_andGoesOnceThePersonHasActed() async {
        begin()
        close(open(), .failed, .rejected)
        await pass(1)
        vote.personActed()
        XCTAssertTrue(vote.footprint.hasWords)
        await pass(RoomVote.least - 1)
        XCTAssertFalse(vote.footprint.hasWords)
        close(open(), .failed, .expired)
        await pass(10)
        vote.personActed()
        XCTAssertFalse(vote.footprint.hasWords, "it has been read")
    }

    func testWithNoPlaceForIt_theEndIsHeard_andNothingWaitsToBeRead() {
        begin()
        let id = open()
        vote.told(nil)
        XCTAssertEqual(vote.footprint, VoteFootprint())
        close(id, .failed, .expired)
        XCTAssertEqual(heard.last, Say.closed(reason: "expired"))
        vote.told(VoteHands())
        XCTAssertEqual(vote.footprint, VoteFootprint())
    }

    // MARK: - The hands

    func testThePairHasTheBarsEnd_wheneverTheKeysAreNotToBeHad() async {
        begin()
        XCTAssertEqual(vote.footprint.barEnd, 0)
        open()
        XCTAssertTrue(vote.wantsKeys)
        XCTAssertEqual(vote.footprint.barEnd, 0)
        for hands in [VoteHands(hasLetters: false), VoteHands(isBusy: true), VoteHands(hasVoiceOver: true)] {
            vote.told(hands)
            XCTAssertFalse(vote.wantsKeys)
            XCTAssertGreaterThan(vote.footprint.barEnd, VotePair.width)
        }
        vote.told(VoteHands())
        vote.letterPressed()
        XCTAssertFalse(vote.wantsKeys)
        await pass(KeyTurn.rest)
        XCTAssertTrue(vote.wantsKeys)
    }

    func testTheReaderIsOnTheirSideBeforeTheRoomSaysSo_andWaitsForTheRestByName() {
        begin()
        let id = open()
        XCTAssertEqual(vote.people.map(\.ballot), [.unvoted, .approved, .unvoted])
        vote.keys.give(false)
        XCTAssertEqual(vote.people.map(\.ballot), [.unvoted, .approved, .rejected])
        XCTAssertEqual(vote.question, Copy.check.vote.waitingOne(name: "leon"))
        store.receive(
            .checkVoteCast(CheckVoteCastMessage(seq: next, voteSeq: id, by: "leon", approve: true, commandId: "b", at: time())))
        XCTAssertEqual(vote.question, Copy.check.vote.checking)
    }

    // MARK: - News

    func testAVoteFoundOnArrival_isTheSameVote_withNoBeat_PROTOCOL4() {
        arrive(
            BoardCheckVote(
                openedSeq: 3, by: "mara", electorate: ["leon", "mara", "me"], approvals: ["mara"], rejections: [],
                needed: 2, expiresAt: time(20)))
        vote.listen()
        vote.told(VoteHands())
        XCTAssertTrue(vote.wantsKeys)
        XCTAssertEqual(heard + felt.map { "\($0)" }, [])
        close(3, .failed, .rejected)
        XCTAssertFalse(vote.isOpen)
        XCTAssertEqual(heard, [Say.closed(reason: "rejected")])
    }

    /// The store keeps the newest of each, so several things can be new at once, and there is one order to them.
    func testTheVoteIsReadBeforeWhatBecameOfAnAnswerToIt() throws {
        begin()
        open()
        vote.keys.give(true)
        guard case .castCheckVote(let ballot)? = commands.last else { return XCTFail("nothing was sent") }
        store.receive(
            .error(ErrorMessage(code: .rateLimited, message: "", fatal: false, commandId: ballot.commandId)))
        arrive(
            BoardCheckVote(
                openedSeq: 9, by: "leon", electorate: ["leon", "me"], approvals: ["leon"], rejections: [], needed: 2,
                expiresAt: time(20)))
        vote.catchUp()
        XCTAssertEqual(vote.keys.vote?.id, 9)
        XCTAssertNil(vote.keys.word, "the refused answer was to another question")
        XCTAssertTrue(vote.keys.hasAnswerToGive)
        XCTAssertEqual(commands.count, 1, "and is not sent again to this one")
    }

    func testTenSecondsAreLeft_forWhoeverOwesAnAnswer() async {
        begin()
        close(open(), .failed, .expired)
        await pass(25)
        XCTAssertFalse(heard.contains(Say.tenSeconds), "that one is over")
        open()
        await pass(20)
        XCTAssertEqual(heard.last, Say.tenSeconds)
    }
}
