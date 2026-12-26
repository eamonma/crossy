import CrossyCopy
import CrossyCrews
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What crews, their people and their invitations are called. Which names are said is
// vectors/crews/names.json (CrossyCrewsTests); this holds the words round them. The twin of
// apps/web/src/crews/words.test.ts.

final class CrewWordsTests: XCTestCase {
    private func people(_ names: String?...) -> [NamedPerson] {
        names.enumerated().map { NamedPerson(userId: "u\($0)", name: $1) }
    }

    func test_aCrew_isTheNameSomebodyGave_orItsOtherPeople() {
        XCTAssertEqual(CrewWords.name("Sunday crew", people("Maya"), you: "u0"), "Sunday crew")
        let three = people("Maya Lin", "Theo", "Priya")
        XCTAssertEqual(CrewWords.name(nil, three, you: "u0"), "Theo and Priya")
        XCTAssertEqual(CrewWords.name(nil, three, you: nil), "Maya Lin, Theo, and Priya")
        XCTAssertEqual(CrewWords.name(nil, people("Wes"), you: "u0"), Copy.crews.new)
        XCTAssertEqual(CrewWords.name(nil, people("Wes", nil), you: "u0"), Copy.common.someone)
        let seven = people("A", "B", "C", "D", "E", "F", "G")
        XCTAssertEqual(CrewWords.name(nil, seven, you: "u0"), "B, C, D, E, and 2 more")
    }

    func test_aPersonIsCalledByTheWholeOfTheirName_andSomeoneForNone() {
        let called = CrewWords.calledAtTable(people("Sam Hill", "Sam Reed", "Bea Fox", ""))
        XCTAssertEqual(called["u0"], "Sam Hill")
        XCTAssertEqual(called["u1"], "Sam Reed")
        XCTAssertEqual(called["u2"], "Bea Fox")
        XCTAssertEqual(called["u3"], Copy.common.someone)
    }

    func test_inASentence_theReaderComesFirst_andPastFiveAreCounted() {
        let called = CrewWords.calledAtTable(people("Ana", "Ben", "Cleo", "Dot", "Eve", "Fin"))
        XCTAssertEqual(CrewWords.people(["u1", "u0"], called, you: "u0"), "You and Ben")
        XCTAssertEqual(
            CrewWords.people(["u0", "u1", "u2", "u3", "u4", "u5"], called), "Ana, Ben, Cleo, Dot, and 2 more")
    }

    func test_howLongAPuzzleTook_isWhatAPersonWouldSay() {
        XCTAssertEqual(CrewWords.time(20), "under a minute")
        XCTAssertEqual(CrewWords.time(61), "1 minute")
        XCTAssertEqual(CrewWords.time(41 * 60), "41 minutes")
        XCTAssertEqual(CrewWords.time(3599), "1 hour")
        XCTAssertEqual(CrewWords.time(3600 + 12 * 60), "1 hour 12 minutes")
    }

    func test_howLongAgo_isTheWebs() {
        let now = Date(timeIntervalSince1970: 1_797_969_600)  // 2026-12-22T20:00:00Z
        XCTAssertEqual(CrewWords.ago("2026-12-22T19:59:30.000Z", now: now), "just now")
        XCTAssertEqual(CrewWords.ago("2026-12-22T19:55:00.000Z", now: now), "5 minutes ago")
        XCTAssertEqual(CrewWords.ago("2026-12-21T20:00:00.000Z", now: now), "yesterday")
        XCTAssertEqual(CrewWords.ago("2026-12-10T20:00:00.000Z", now: now), "2 weeks ago")
    }

    func test_aPuzzleWithNoName_isItsSize() {
        XCTAssertEqual(CrewWords.puzzle(Sample.face(title: "Loose Change")), "Loose Change")
        XCTAssertEqual(
            CrewWords.puzzle(Sample.face(title: "  ")), Copy.common.untitledRoom(cols: 3, rows: 3))
    }

    /// Making takes minutes, and a puzzle on the table can stay for days.
    func test_underACrewsName_whatIsBeingMadeComesFirst_thenWhatIsBeingSolved_thenTheReadersSwitch() {
        let now = Date(timeIntervalSince1970: 1_797_969_600)
        func line(_ crew: Crew, _ you: String = "priya") -> String { CrewWords.line(crew, you: you, now: now) }
        let (on, making) = ([Sample.on()], [Sample.making()])
        XCTAssertEqual(line(Sample.crew(invitations: .muted, on: on, making: making)), "Maya Lindqvist is making a puzzle")
        XCTAssertEqual(line(Sample.crew(invitations: .muted, on: on, making: making), "maya"), "You're making a puzzle")
        XCTAssertEqual(line(Sample.crew(invitations: .muted, on: on)), "Solving Loose Change")
        XCTAssertEqual(line(Sample.crew(invitations: .muted)), Copy.crews.card.muted)
        XCTAssertEqual(line(Sample.crew(lastSolvedAt: "2026-12-21T20:00:00.000Z")), "Last solved yesterday")
    }

    // MARK: The page's line says only what the picture does not

    func test_theCrewsPage_saysNothingWhereThePictureHasSaidEverything() {
        XCTAssertNil(CrewWords.pageLine(Sample.crew(), you: "priya", chairsAreNamed: true))
        XCTAssertEqual(
            CrewWords.pageLine(Sample.crew(name: nil, [Sample.priya]), you: "priya", chairsAreNamed: true), Copy.crews.page.alone)
        let asked = Sample.crew(name: nil, [Sample.priya, Sample.person("theo", "Theo", asked: true)])
        // Each chair of a small crew says so itself.
        XCTAssertNil(CrewWords.pageLine(asked, you: "priya", chairsAreNamed: true))
        XCTAssertEqual(
            CrewWords.pageLine(asked, you: "priya", chairsAreNamed: false), "Theo has been invited.")
        let on = Sample.crew(on: [
            CrewPuzzleOn(
                face: Sample.face(), startedBy: "maya", startedAt: "2026-12-22T19:00:00.000Z",
                here: ["maya", "priya"], inRoom: false)
        ])
        XCTAssertEqual(CrewWords.pageLine(on, you: "priya", chairsAreNamed: true), "Maya Lindqvist is solving Loose Change.")
    }

    /// Null is not nobody: the server could not find out who is there, and nothing is said about it.
    func test_whoIsThere_notKnown_isLeftUnsaid() {
        let unknown = CrewWords.say(Sample.puzzle("p", here: nil), you: "priya")
        XCTAssertEqual(unknown, CrewSaid("Maya Lindqvist started Loose Change", "For Sunday crew."))
        let known = CrewWords.say(Sample.puzzle("p", here: ["maya", "priya"]), you: "priya")
        XCTAssertEqual(known.line, "For Sunday crew. Maya Lindqvist is solving now.")
    }

    // MARK: A puzzle being made

    func test_aPuzzleBeingMade_saysWhoIsMakingOne_andWhoIsWaiting_PROTOCOL12d() {
        let bare = CrewWords.say(Sample.wait("w"), you: "priya")
        XCTAssertEqual(bare, CrewSaid("Maya Lindqvist is making a puzzle", "For Sunday crew."))
        let waited = CrewWords.say(Sample.wait("w", here: ["maya", "priya"]), you: "priya")
        XCTAssertEqual(waited.line, "For Sunday crew. Maya Lindqvist is in the waiting room.")
        XCTAssertEqual(CrewWords.say(Sample.wait("w", by: nil), you: "priya").title, "Someone is making a puzzle")
    }

    /// The words come once Slop has passed them, and only under the heading, which never says them.
    func test_theWordsOfAPuzzleBeingMade_areSaidOnceTheyMayBe_andNeverInTheHeading_PROTOCOL12d() {
        let said = CrewWords.say(Sample.wait("w", words: "birds of the north"), you: "priya")
        XCTAssertEqual(said.title, "Maya Lindqvist is making a puzzle")
        XCTAssertEqual(said.line, "For Sunday crew. About “birds of the north”.")
    }

    func test_aPuzzleBeingMade_isJoinedAsAPuzzle_andPassedInWordsOfItsOwn() {
        let row = CrewInvitation.waiting(Sample.waiting(Sample.wait("w")))
        XCTAssertEqual(row.joinTitle, Copy.crews.page.joinPuzzle)
        XCTAssertEqual(CrewWords.passed([Sample.wait("w")]), "You chose Not now for Maya Lindqvist's puzzle")
        XCTAssertEqual(
            CrewInvitation.waiting(Sample.waiting(Sample.question("q"))).joinTitle, Copy.crews.waiting.joinCrew)
    }

    func test_theCrewsPage_saysWhoIsMakingAPuzzle_andWhatItWillBe() {
        let crew = Sample.crew()
        XCTAssertEqual(
            CrewWords.say(making: Sample.making(), of: crew, you: "priya"),
            CrewSaid("Maya Lindqvist is making a puzzle", "9 × 9, Medium."))
        XCTAssertEqual(
            CrewWords.say(making: Sample.making(by: "priya", words: "birds"), of: crew, you: "priya"),
            CrewSaid("You're making a puzzle", "9 × 9, Medium. About “birds”."))
        // Somebody who has left the crew since.
        XCTAssertEqual(
            CrewWords.say(making: Sample.making(by: "wes"), of: crew, you: "priya").title, "Someone is making a puzzle")
    }

    func test_anInvitation_fromSomebodyWhoHasGone() {
        XCTAssertEqual(CrewWords.say(Sample.puzzle("p", by: nil), you: "priya").title, "Loose Change is in progress")
        let left = CrewWords.say(
            Sample.question("q", by: .init(userId: "wes", name: "Wes", inCrew: false)), you: "x")
        XCTAssertEqual(left.title, "You're invited to Sunday crew")
        XCTAssertEqual(left.line, "Wes invited you, then left the crew. With Maya Lindqvist, Theo Adeyemi, and Priya Raman.")
    }

    func test_whatEnded_saysWhoAndHowLong_INV6() {
        let solved = EndedInvitation(
            invitation: Sample.puzzle("e"), end: .solved(CrewSolve(seconds: 2460, by: ["maya", "theo"], others: 1)))
        XCTAssertEqual(
            CrewWords.say(ended: solved),
            CrewSaid("Loose Change is solved", "Maya Lindqvist, Theo Adeyemi, and 1 other finished in 41 minutes."))
        let closed = EndedInvitation(invitation: Sample.puzzle("e"), end: .closed(by: nil))
        XCTAssertEqual(CrewWords.say(ended: closed).line, Copy.crews.over.closedByNobody)
    }

    // MARK: Every code of section 12d has something to say

    func test_everyCrewsCode_hasASentenceOfItsOwn() {
        let codes: [APIErrorCode] = [
            .crewNotFound, .crewLinkNotFound, .invitationNotFound, .crewKept, .gameEnded, .invitationEnded,
            .crewLinkReplaced, .crewFull, .crewLimit, .nameTooLong, .nameInvalid, .denied, .fullAccountRequired,
        ]
        for code in codes {
            XCTAssertNotEqual(
                CrewWords.whyNot(CrewsFailure(.code(code))), Copy.common.errors.unknown, code.rawValue)
        }
        for how in ["solved", "closed", "crewGone", "withdrawn", "neverMade"] {
            XCTAssertNotEqual(
                CrewWords.whyNot(CrewsFailure(.code(.invitationEnded), how: how)), Copy.common.errors.unknown)
        }
        let never = [
            CrewsFailure(.code(.invitationEnded), how: "neverMade"), CrewsFailure(.code(.slopOver), how: "neverMade"),
            CrewsFailure(.code(.slopNotFound)),
        ]
        for one in never { XCTAssertEqual(CrewWords.whyNot(one), "The puzzle was never made.") }
        XCTAssertEqual(CrewWords.whyNot(CrewsFailure(.notOpen)), Copy.crews.error.notYet)
    }
}
