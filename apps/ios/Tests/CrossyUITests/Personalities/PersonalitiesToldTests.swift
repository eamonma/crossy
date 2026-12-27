import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What everyone was like as this phone says it (design/post-game/PERSONALITIES.md): the reader's own
// sentence, everyone else's as one sentence with a part for each person, and whose squares are lit.

final class PersonalitiesToldTests: XCTestCase {
    private func said(_ id: String, _ name: String, _ line: String = "Placed 12 squares.") -> PersonalitySaid {
        PersonalitySaid(userId: id, name: name, line: line)
    }

    private let names = ["u1": "Mara", "u2": "Sena", "u3": "Ivo", "u4": "Dario"]
    private var four: [PersonalitySaid] {
        [
            said("u2", "a metronome"), said("u1", "a meddler"), said("u3", "a homebody"),
            said("u4", "a late bloomer"),
        ]
    }

    private func text(_ told: PersonalitiesTold) -> String {
        told.everyone(nameOf: { self.names[$0] }).map(\.text).joined()
    }

    // MARK: - The words

    func test_yoursSaysTonightOnTheEveningAndThisPuzzleAnyOtherTime() {
        XCTAssertEqual(PersonalitiesTold(four, me: "u1", tonight: true)?.yours, "You were a meddler tonight.")
        XCTAssertEqual(
            PersonalitiesTold(four, me: "u1", tonight: false)?.yours, "You were a meddler in this puzzle.")
    }

    func test_everyoneIsYouFirstAndThenTheOrderSent() throws {
        let told = try XCTUnwrap(PersonalitiesTold(four, me: "u1", tonight: true))
        XCTAssertEqual(
            text(told),
            "You were a meddler tonight. Sena was a metronome, Ivo was a homebody, and Dario was a late bloomer."
        )
        XCTAssertEqual(
            told.everyone(nameOf: { self.names[$0] }).compactMap(\.userId), ["u1", "u2", "u3", "u4"],
            "each person's part can be pressed, and nothing between them")
    }

    func test_twoOfOneKindAreEachSaidWhole() throws {
        let told = try XCTUnwrap(
            PersonalitiesTold([said("u2", "a wanderer"), said("u3", "a wanderer")], me: nil, tonight: false))
        XCTAssertEqual(text(told), "Sena was a wanderer and Ivo was a wanderer.")
    }

    func test_somebodyWhoPlacedNothingReadsEveryoneElsesAtOnce() throws {
        let told = try XCTUnwrap(PersonalitiesTold(four, me: "u9", tonight: true))
        XCTAssertNil(told.mine)
        XCTAssertTrue(text(told).hasPrefix("Sena was a metronome, Mara was a meddler"))
        XCTAssertTrue(told.shows(open: false), "with none of their own there is nothing to open")
    }

    func test_somebodyWhoLeftIsSomeone() throws {
        let told = try XCTUnwrap(
            PersonalitiesTold([said("gone", "a cameo"), said("u1", "a wanderer")], me: "u1", tonight: false))
        XCTAssertTrue(text(told).hasSuffix("Someone was a cameo."))
    }

    func test_aNameThatLooksLikeAMarkOrAFormatIsSetAsWritten() throws {
        let odd = PersonalitiesTold([said("u2", "a cameo"), said("u3", "a cameo")], me: nil, tonight: false)
        let text = try XCTUnwrap(odd).everyone(nameOf: { $0 == "u2" ? "1 %@ {people}" : "0, and 1" })
            .map(\.text).joined()
        XCTAssertEqual(text, "1 %@ {people} was a cameo and 0, and 1 was a cameo.")
    }

    func test_nobodyIsNothingToSay() {
        XCTAssertNil(PersonalitiesTold([], me: "u1", tonight: true))
    }

    func test_whoeverThisPhoneCannotSayIsLeftOut_neverShownRaw() {
        func sentence(_ key: String, _ args: [String: EndgameJSON] = [:]) -> EndgameSentence {
            EndgameSentence(key: key, args: args)
        }
        let known = EndgamePersonality(
            userId: "u1", kind: "one-from-the-future", name: sentence("wanderer.name"),
            line: sentence("wanderer.lineAll"))
        let people = [
            EndgamePersonality(
                userId: "u2", kind: "wanderer", name: sentence("juggler.name"), line: sentence("wanderer.lineAll")),
            EndgamePersonality(
                userId: "u3", kind: "wanderer", name: sentence("wanderer.name"),
                line: sentence("wanderer.lineAll", ["colour": .object(["count": .number(1)])])),
            // A title's key is not a personality's.
            EndgamePersonality(
                userId: "u4", kind: "sprinter", name: sentence("sprinter.name"), line: sentence("wanderer.lineAll")),
            known,
        ]
        XCTAssertEqual(
            PersonalityWords.said(people),
            [said("u1", "a wanderer", "Left squares in every row of the grid.")])
    }

    func test_theOtherPersonsNameOpensTheSentenceInARoomOfTwo() throws {
        let two = try XCTUnwrap(
            PersonalitiesTold([said("u1", "a cameo"), said("u2", "a wanderer")], me: "u1", tonight: false))
        XCTAssertEqual(two.button(open: false, nameOf: { self.names[$0] }), "Sena")
        let many = try XCTUnwrap(PersonalitiesTold(four, me: "u1", tonight: false))
        XCTAssertEqual(many.button(open: false, nameOf: { self.names[$0] }), "Everyone")
        for told in [two, many] { XCTAssertEqual(told.button(open: true, nameOf: { self.names[$0] }), "Only you") }
        let alone = try XCTUnwrap(PersonalitiesTold([said("u1", "a cameo")], me: "u1", tonight: false))
        XCTAssertNil(alone.button(open: false, nameOf: { self.names[$0] }))
        XCTAssertNil(PersonalitiesTold(four, me: nil, tonight: false)?.button(open: false, nameOf: { self.names[$0] }))
    }

    // MARK: - Who is lit

    func test_aPressLightsAndASecondPressPutsTheBoardBack() {
        var press = PersonalityPress()
        XCTAssertNil(press.lit(live: false, mine: "u1"))
        press.press("u3", lit: press.lit(live: false, mine: "u1"))
        XCTAssertEqual(press.lit(live: false, mine: "u1"), "u3")
        press.press("u4", lit: "u3")
        XCTAssertEqual(press.lit(live: false, mine: "u1"), "u4", "one person at a time")
        press.press("u4", lit: "u4")
        XCTAssertNil(press.lit(live: false, mine: "u1"))
    }

    func test_justAfterTheCeremonyTheReadersOwnAreLit_andAPressOrPlayingPutsThemBack() {
        var press = PersonalityPress()
        XCTAssertEqual(press.lit(live: true, mine: "u1"), "u1")
        XCTAssertNil(press.lit(live: true, mine: nil), "somebody who placed nothing lights nobody")
        press.press("u1", lit: "u1")
        XCTAssertNil(press.lit(live: true, mine: "u1"))
        var played = PersonalityPress()
        played.release()
        XCTAssertNil(played.lit(live: true, mine: "u1"), "and they do not light again by themselves")
    }

    func test_theLightIsThatPersonsPlacedSquares() {
        let owners = [0: "u1", 1: "u2", 4: "u1"]
        let gold = CrossyDesign.RGBColor(0xC29C0C)
        XCTAssertEqual(
            PersonalityLight(userId: "u1", owners: owners, color: gold),
            PersonalityLight(userId: "u1", color: gold, cells: [0, 4]))
        XCTAssertNil(PersonalityLight(userId: "u3", owners: owners, color: gold))
        XCTAssertNil(PersonalityLight(userId: nil, owners: owners, color: gold))
    }

    // MARK: - The titles' glazed squares while one person is lit

    func test_onlyTheGlazedSquaresTheyEarnedAndPlacedStayGlazed_inTheirColourAlone() {
        let glazes = [3: ["u1", "u2"], 4: ["u1"], 5: ["u2"], 6: ["u1"]]
        let light = PersonalityLight(userId: "u1", color: CrossyDesign.RGBColor(0xC29C0C), cells: [3, 4, 5])
        XCTAssertEqual(PersonalityLight.glazes(glazes, light: light), [3: ["u1"], 4: ["u1"]])
        XCTAssertEqual(PersonalityLight.glazes(glazes, light: nil), glazes)
    }

    // MARK: - The paint

    func test_aLitLetterAndAPressedPartRead_everyColour_everyGround() {
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let color = ground.rosterColor(identity)
                for lit in [false, true] {
                    let paint = PersonalityPaint(color, lit: lit, on: ground)
                    XCTAssertGreaterThanOrEqual(
                        paint.fill.contrast(with: paint.ink), 4.5, "\(ground) \(identity.name) lit \(lit)")
                }
            }
        }
    }
}
