import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// The Marquee (owner ruling 2026-12-19, ENDGAME.md 5.9): after the finish the titles are a credits
// row at the head of the record, "The proofreader · Mara", billed rarest first, each a press that
// plays its moment alone. All of them stand in one line that scrolls sideways, as on the website, with no
// name cut short. Nothing while the reveal plays.

final class EndgameMarqueeTests: XCTestCase {
    private typealias Credits = EndgameTitlesReveal.Credits

    private func person(_ id: String, _ name: String) -> Credits.Person {
        Credits.Person(id: id, name: name, color: CrossyDesign.RGBColor(0x16C2A5))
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

@MainActor
final class EndgameMarqueeRowTests: XCTestCase {
    private typealias Credits = EndgameTitlesReveal.Credits

    private func marquee(_ titles: [(String, [String])]) -> EndgameMarquee {
        EndgameMarquee(
            items: titles.enumerated().map { i, title in
                .init(
                    index: i, name: title.0,
                    people: title.1.enumerated().map {
                        Credits.Person(id: "u\($0.offset)", name: $0.element, color: CrossyDesign.RGBColor(0x16C2A5))
                    })
            })
    }

    private func size(_ marquee: EndgameMarquee, scale: CGFloat = 1) -> CGSize {
        let renderer = ImageRenderer(
            content: EndgameMarqueeRow(marquee: marquee, ground: .studio, scale: scale) { _ in })
        renderer.scale = 1
        return CGSize(width: renderer.cgImage?.width ?? 0, height: renderer.cgImage?.height ?? 0)
    }

    func test_everyTitleStandsInOneLine_wholeHoweverLongItsNames() {
        let one = marquee([("The potluck", ["Mara"])])
        let long = marquee([
            ("The potluck", ["Maximiliana Oyelaran-Whitcombe", "Bartholomew Featherstonehaugh"]),
            ("The seesaw", ["Ivo", "Sena"]), ("The rush hour", []),
        ])
        XCTAssertEqual(size(one).height, EndgameMarqueeView.least)
        XCTAssertEqual(size(long).height, EndgameMarqueeView.least, "no name goes beneath a title")
        XCTAssertGreaterThan(size(long).width, 440, "it runs past the widest phone, so it scrolls")
    }

    func test_underLargeTextTheRowGrows() {
        let row = marquee([("The seesaw", ["Ivo", "Sena"])])
        XCTAssertGreaterThan(size(row, scale: 1.35).width, size(row).width * 1.15)
        XCTAssertGreaterThanOrEqual(size(row, scale: 1.35).height, size(row).height)
    }
}
