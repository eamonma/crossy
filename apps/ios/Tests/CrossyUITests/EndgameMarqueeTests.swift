import CrossyDesign
import XCTest

@testable import CrossyUI

// The Marquee (owner ruling 2026-12-19, ENDGAME.md 5.9): after the finish the titles are a credits
// row at the head of the record, "The proofreader · Mara", billed rarest first, each a press that
// plays its moment alone. On a phone, the lead and "+N" for the rest. Nothing while the reveal plays.

final class EndgameMarqueeTests: XCTestCase {
    private typealias Credits = EndgameTitlesReveal.Credits

    private func person(_ id: String, _ name: String) -> Credits.Person {
        Credits.Person(id: id, name: name, color: RGBColor(0x3BC7B4))
    }

    private var credits: Credits {
        Credits(rows: [
            .init(name: "The sprinter", line: "For rattling off 14 squares in 28 seconds.", people: [person("u1", "Mara")]),
            .init(name: "The rush hour", line: "In one minute, four of us filled in 43 squares.", people: []),
            .init(
                name: "The seesaw", line: "For taking turns on 37 Down, back and forth four times.",
                people: [person("u2", "Ivo"), person("u3", "Sena")]),
        ])
    }

    func test_theCreditsBillTheRarestFirst_theLastPlayedLeads() {
        let m = EndgameMarquee.make(credits)!
        XCTAssertEqual(m.items.map(\.name), ["The seesaw", "The rush hour", "The sprinter"])
        XCTAssertEqual(m.items.map(\.index), [2, 1, 0], "each plays the title it names")
        XCTAssertEqual(m.lead?.name, "The seesaw")
        XCTAssertEqual(m.more.map(\.name), ["The rush hour", "The sprinter"])
    }

    func test_nothingWhileTheRevealPlays_orForARoomWithoutTitles() {
        XCTAssertNil(EndgameMarquee.make(nil))
        XCTAssertNil(EndgameMarquee.make(Credits(rows: [])))
    }

    func test_whoIsSaidAsAList_theRoomsMomentByItsNameAlone() {
        let m = EndgameMarquee.make(credits)!
        XCTAssertEqual(EndgameMarquee.label(m.items[0]), "The seesaw, Ivo and Sena")
        XCTAssertEqual(EndgameMarquee.label(m.items[1]), "The rush hour")
        XCTAssertEqual(EndgameMarquee.names(["Ana", "Ben", "Cleo"]), "Ana, Ben, and Cleo")
    }
}
