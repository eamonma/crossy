// The reader's side of a check vote in a real room (PROTOCOL.md section 10): one ballot, whatever the hands, the
// connection and the server do.

import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

@MainActor
enum VoteSample {
    static let people: [(id: String, name: String)] = [
        ("me", "Eleanor"), ("mara", "Mara Lindqvist-Hughes"), ("leon", "Leon"), ("ana", "Ana"), ("greg", "Greg Olsen"),
        ("priya", "Priya"), ("tomas", "Tomás"), ("will", "Wilhelmina Fitzwilliam-Oyelaran"), ("sam", "Sam"),
        ("noor", "Noor"), ("jules", "Jules"), ("ingrid", "Ingrid"),
    ]

    static func member(_ i: Int) -> RosterMember {
        RosterMember(
            userId: people[i].id, displayName: people[i].name, wireColor: IdentityRoster.wire(slot: i % 12),
            avatarUrl: nil, isHost: i == 0, isSpectator: false, connected: true)
    }
}

@MainActor
final class VoteKeysTests: XCTestCase {
    private let hands = HandClock()
    private var ids = 0
    private var sent: [String] = []
    private lazy var keys: VoteKeys = {
        let keys = VoteKeys(sleep: hands.sleep, newId: { [unowned self] in ids += 1; return "c\(ids)" })
        keys.cast = { [unowned self] vote, approve, id in sent.append("\(vote) \(approve) \(id)") }
        return keys
    }()

    private func wants(busy: Bool = false, rested: Bool = true, voiceOver: Bool = false) -> Bool {
        keys.wantsKeys(isBusy: busy, isRested: rested, hasVoiceOver: voiceOver)
    }

    private let seats = VoteFaceSeats(
        socket: CGPoint(x: 200, y: 160), keep: CGPoint(x: 90, y: 160), check: CGPoint(x: 310, y: 160), radius: 23,
        half: 30, bounds: CGRect(x: 27, y: 90, width: 346, height: 120))

    // MARK: - Who has the keys

    func testTheLettersComeFirst_andOnlyWhoeverHasAnAnswerToGiveLosesThem() {
        XCTAssertFalse(wants())
        keys.stand(OpenVote(id: 7), isNew: true)
        XCTAssertTrue(wants())
        XCTAssertFalse(wants(rested: false), "somebody is typing")
        XCTAssertFalse(wants(busy: true), "half a rebus, or the clue list")
        XCTAssertFalse(wants(voiceOver: true), "a screen reader's hands are not moved")
        keys.open()
        XCTAssertTrue(wants(busy: true, rested: false, voiceOver: true), "but whoever asks for the keys has them")
        keys.stand(OpenVote(id: 8, isElector: false), isNew: true)
        XCTAssertFalse(wants(), "whoever watches keeps what they have")
        XCTAssertTrue(keys.showsSides)
    }

    func testWhoeverOwesAnAnswerHasNoWayBackButTheOneTheyCameBy() {
        keys.stand(OpenVote(id: 7), isNew: true)
        XCTAssertNil(keys.toLetters)
        keys.open()
        keys.toLetters?()
        XCTAssertFalse(wants())
        keys.open()
        XCTAssertTrue(wants())
    }

    // MARK: - One ballot

    func testAnAnswerIsSentOnce_andHowTheRestAnsweredIsSeenFromThen_PROTOCOL10() async {
        keys.stand(OpenVote(id: 7), isNew: true)
        XCTAssertFalse(keys.showsSides)
        keys.give(true)
        XCTAssertEqual(sent, ["7 true c1"])
        XCTAssertTrue(keys.showsSides)
        keys.give(false)
        keys.give(true)
        keys.stand(OpenVote(id: 7, ballot: true))
        keys.give(false)
        XCTAssertEqual(sent.count, 1)
        XCTAssertTrue(wants(), "a look at who is where")
        await hands.pass(.seconds(VoteKeys.answerSees))
        XCTAssertFalse(wants(), "and the letters are back")
    }

    /// The lab let an answer be moved. The contract does not, and whoever tries is told.
    func testWhoeverTriesToMoveASentAnswer_isToldThatItIsIn_PROTOCOL10() async {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.face.stand(on: seats, isStill: true)
        keys.give(true)
        await hands.pass(.seconds(10))
        keys.open()
        keys.face.down(seats.check)
        XCTAssertEqual(keys.word, .given)
        XCTAssertTrue(wants())
        keys.face.up(seats.keep, speed: .zero)
        XCTAssertEqual(keys.answer, true)
        XCTAssertEqual(sent.count, 1)
        await hands.pass(.seconds(VoteKeys.wordStands))
        XCTAssertNil(keys.word)
        keys.face.choose(false)
        XCTAssertEqual(keys.word, .given, "by name as well")
    }

    // MARK: - The asker

    func testWhoeverAsked_hasAnsweredBySayingSo_andGetsTheirLettersBack() async {
        keys.stand(OpenVote(id: 7, isAsker: true, ballot: true), isNew: true)
        XCTAssertFalse(keys.hasAnswerToGive)
        XCTAssertTrue(wants(), "their own face on Check puzzle")
        await hands.pass(.seconds(VoteKeys.askerSees))
        XCTAssertFalse(wants())
        keys.give(false)
        XCTAssertEqual(sent, [])
    }

    // MARK: - The connection

    func testAVoteFoundInASnapshot_isTheVoteItIs_andOneThatWasAnsweredIsAnswered() {
        keys.stand(OpenVote(id: 7, ballot: false))
        XCTAssertEqual(keys.answer, false)
        XCTAssertFalse(wants(), "nothing is new, so nothing takes the letters")
        keys.stand(OpenVote(id: 9))
        XCTAssertTrue(wants(), "but one that still waits for an answer asks")
    }

    func testTheConnectionTookTheBallotWithIt_soItIsSentAgain_andOnlyThen() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.reconnected()
        XCTAssertEqual(sent, [])
        keys.give(false)
        keys.stand(OpenVote(id: 7))
        keys.reconnected()
        XCTAssertEqual(sent, ["7 false c1", "7 false c2"])
        XCTAssertEqual(keys.answer, false, "it never looked as though it had gone")
        // It had arrived after all, and the server took one of the two.
        keys.refused(.alreadyVoted, commandId: "c2")
        XCTAssertEqual(keys.answer, false)
        keys.stand(OpenVote(id: 7, ballot: false))
        keys.reconnected()
        XCTAssertEqual(sent.count, 2)
    }

    func testTheVoteEndedWhileTheConnectionWasDown_soTheLettersAreBack() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.stand(nil)
        XCTAssertFalse(wants())
        XCTAssertFalse(keys.isOpen)
        keys.give(true)
        XCTAssertEqual(sent, [])
    }

    func testAnsweredOnAnotherDevice_theFaceGoesThere_andNothingIsSent() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.face.stand(on: seats, isStill: true)
        keys.face.down(seats.socket)
        keys.stand(OpenVote(id: 7, ballot: true))
        XCTAssertFalse(keys.face.isHeld)
        XCTAssertEqual(keys.face.hold?.counted, .check)
        XCTAssertEqual(sent, [])
    }

    // MARK: - Refusals

    func testARefusedBallot_isTheirsToGiveAgain_andTheySeeThat() async {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.face.stand(on: seats, isStill: true)
        keys.give(true)
        keys.refused(.rateLimited, commandId: "another")
        XCTAssertEqual(keys.answer, true, "of some other command")
        keys.refused(.rateLimited, commandId: "c1")
        XCTAssertTrue(keys.hasAnswerToGive)
        XCTAssertEqual(keys.word, .notSent)
        XCTAssertNil(keys.face.hold?.counted)
        XCTAssertTrue(wants())
        keys.give(true)
        XCTAssertNil(keys.word)
        XCTAssertEqual(sent, ["7 true c1", "7 true c2"])
    }

    func testABallotForAVoteThatHasJustEnded_saysNothing_theEndIsComing() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.give(true)
        keys.refused(.noVoteOpen, commandId: "c1")
        XCTAssertNil(keys.word)
        XCTAssertEqual(keys.answer, true)
        keys.stand(nil)
        XCTAssertFalse(wants())
    }

    func testSomebodyTheServerCountsOut_watches() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.give(true)
        keys.refused(.notElector, commandId: "c1")
        XCTAssertFalse(keys.hasAnswerToGive)
        XCTAssertFalse(wants(rested: true) && !keys.lingers)
        keys.give(true)
        XCTAssertEqual(sent.count, 1)
    }

    // MARK: - A finger as the vote ends, and two in a row

    func testTheVoteEndsUnderAFinger_andTheFingerHasNothingOfTheNext() {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.face.stand(on: seats, isStill: true)
        keys.face.down(seats.socket)
        keys.face.move(seats.check)
        XCTAssertTrue(wants(rested: false), "never from under a finger")
        keys.stand(nil)
        XCTAssertFalse(wants())
        XCTAssertFalse(keys.face.isHeld)
        keys.face.up(seats.check, speed: .zero)
        XCTAssertEqual(sent, [])
        keys.stand(OpenVote(id: 12), isNew: true)
        keys.face.move(seats.check)
        XCTAssertEqual(keys.face.hold?.at, seats.socket)
        XCTAssertNil(keys.answer)
    }

    func testTwoVotesInARow_haveNothingOfEachOther() async {
        keys.stand(OpenVote(id: 7), isNew: true)
        keys.give(true)
        keys.stand(OpenVote(id: 12), isNew: true)
        XCTAssertTrue(keys.hasAnswerToGive)
        XCTAssertFalse(keys.showsSides)
        await hands.pass(.seconds(5))
        XCTAssertTrue(wants(), "the first one's moment does not end the second")
        keys.refused(.rateLimited, commandId: "c1")
        XCTAssertNil(keys.word)
        keys.give(false)
        XCTAssertEqual(sent, ["7 true c1", "12 false c2"])
    }

    // MARK: - Its end, on any clock

    func testTheEndIsBetweenTheServersOwnTimes_soAWrongClockChangesNothing() {
        let wrong = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertEqual(
            OpenVote.end(opened: "2026-12-29T10:00:00.000Z", expires: "2026-12-29T10:00:30.000Z", now: wrong),
            wrong.addingTimeInterval(30))
        XCTAssertEqual(
            OpenVote.end(opened: "2026-12-29T10:00:00.000Z", expires: "2026-12-29T11:00:00.000Z", now: wrong),
            wrong.addingTimeInterval(30), "no vote is longer")
    }

    func testAVoteFoundInASnapshot_isHurriedOnlyByAClockThatAgrees() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        func end(_ after: Double) -> Date? {
            OpenVote.end(expires: now.addingTimeInterval(after).ISO8601Format(), now: now)
        }
        XCTAssertEqual(end(12), now.addingTimeInterval(12))
        XCTAssertNil(end(-40), "this phone's clock is ahead, or the vote is over, which the server says")
        XCTAssertNil(end(90), "behind")
    }

    // MARK: - Words

    func testTheQuestion_thenWhoIsWaitedFor_byName() {
        func model(_ voted: Int, of count: Int) -> CheckVoteModel {
            CheckVoteModel(
                proposerId: "mara", proposerName: "Mara", electors: (0..<count).map {
                    ElectorChip(userId: VoteSample.people[$0].id, ballot: $0 < voted ? .approved : .unvoted)
                }, viewerRole: .elector, voteSeq: 1)
        }
        func says(_ voted: Int, _ count: Int, answered: Bool = true, _ word: VoteKeys.Word? = nil) -> String {
            VoteWords.question(model(voted, of: count), word: word, hasAnswered: answered) { id in
                VoteSample.people.first { $0.id == id }?.name ?? ""
            }
        }
        XCTAssertEqual(says(1, 3, answered: false), "Mara wants to check the puzzle")
        XCTAssertEqual(says(2, 3), "Waiting for Leon")
        XCTAssertEqual(says(2, 4), "Waiting for Leon and Ana")
        XCTAssertEqual(says(2, 12), "Waiting for 10 people")
        XCTAssertEqual(says(3, 3), "Checking…")
        XCTAssertEqual(says(2, 3, .given), "Your answer is in")
        XCTAssertEqual(says(1, 3, answered: false, .notSent), "Your answer didn't go through. Answer again.")
    }

    func testTheReadersOwnAnswerIsInBeforeTheRoomSaysItBack() {
        let model = CheckVoteModel(
            proposerId: "mara", proposerName: "Mara",
            electors: [ElectorChip(userId: "mara", ballot: .approved), ElectorChip(userId: "me", ballot: .unvoted)],
            viewerRole: .elector, voteSeq: 1)
        XCTAssertEqual(model.answered(by: "me").electors.filter { !$0.ballot.hasVoted }, [])
        XCTAssertEqual(model.electors.filter { !$0.ballot.hasVoted }.count, 1)
    }
}
