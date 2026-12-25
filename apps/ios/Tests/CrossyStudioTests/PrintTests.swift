import XCTest

@testable import CrossyStudio

// vectors/studio/publish.json's `compiled`, read by the one thing on a phone that works it out: whether
// what people would solve has changed since it was published.
final class PrintTests: XCTestCase {
    func test_whatARoomWouldBeGiven_publishVectors_INVS12() throws {
        try StudioVectors.each("publish.json", count: 23, keys: ["name", "given", "then"]) { c in
            let document = try c.document()
            let made = compiled(document, derive(document))
            assertJSON(made, c.then.object?["compiled"], c.name)
            XCTAssertEqual(printOf(document) == nil, made == nil, c.name)
        }
    }

    /// What `printOf` in apps/web/src/studio/publishing/print.ts gives for the same puzzles.
    func test_theStringIsTheWebsites() throws {
        let website = [
            "across and down, each numbered as a room numbers them": "2bulq8llfb",
            "black squares and voids are both black in a room, with no solution": "12e2z72hwwh",
            "a rebus is one square's solution": "wrvrc0kodg",
            "clue-runs laws 1 to 5: a styled clue has runs, and a plain one has none": "yfm5jqpaz0",
            "counts: plain after a styled clue": "1ldnxeoeug2",
        ]
        var found = 0
        try StudioVectors.each("publish.json", count: 23, keys: ["name", "given", "then"]) { c in
            guard let print = website[c.name] else { return }
            found += 1
            XCTAssertEqual(printOf(try c.document()), print, c.name)
        }
        XCTAssertEqual(found, website.count)
    }

    func test_aNoteIsNotAChange_andAClueOrATitleIs() throws {
        let document = try open(
            draw(
                #"""
                {"grid":["CAT"],"meta":{"title":"Pets"},"answers":{"CAT":{"clues":
                [{"id":"c","parts":[{"t":"Pet"}],"source":"maker","accepted":true}]}}}
                """#))
        let print = try XCTUnwrap(printOf(document))
        let noted = document.applying(.setNotes("Too easy?"))
            .applying(.setAnswer("CAT", AnswerEdit(note: .set("private"))))
        XCTAssertNotEqual(noted, document)
        XCTAssertEqual(printOf(noted), print)
        let edited = document.applying(.editClue("CAT", id: "c", ClueEdit(parts: [.text("Moggy")])))
        XCTAssertNotEqual(printOf(edited), print)
        XCTAssertNotEqual(printOf(document.applying(.setMeta(MetaEdit(title: "Cats")))), print)
        XCTAssertNil(printOf(document.applying(.clear([0]))))
    }
}
