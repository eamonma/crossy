import XCTest

@testable import CrossyStudio

// vectors/studio/look/kept.json: a puzzle dressed on the website and worked on here. This app knows nothing of
// looks, so it keeps one whole, as it keeps any field it does not know (INV-S15).

final class LookTests: XCTestCase {
    private func dressed(_ document: StudioDocument, _ look: JSONValue?) throws -> StudioDocument {
        guard let look else { return document }
        var json = try XCTUnwrap(document.json.object)
        json["look"] = look
        return try open(.object(json))
    }

    func test_aLookGoesThroughEveryEditAndAMerge_INVS15() throws {
        try StudioVectors.each(
            "look/kept.json", count: 5, keys: ["name", "given", "look", "when", "theirs", "then"]
        ) { c in
            let then = c.then.object ?? JSONObject()
            let look = c.json["look"]
            let base = try dressed(c.document(), look)
            let mine = try readCommands(c.json.list("when")).reduce(base) { $0.applying($1) }
            assertOutcome(mine, then, c.name)
            // As it is saved, and as it is undone.
            assertJSON(try open(mine.json).json.object?["look"], look, c.name)
            XCTAssertEqual(try mine.patched(with: base.changes(to: mine), back: true), base, c.name)

            guard let theirs = c.json["theirs"] else { return }
            for merged in [
                merge(base: base, mine: mine, theirs: try dressed(base, theirs)),
                merge(base: base, mine: try dressed(base, theirs), theirs: mine),
            ] {
                guard case .merged(let document) = merged else {
                    XCTFail("\(c.name): a clash")
                    continue
                }
                assertOutcome(document, then, c.name)
                assertJSON(document.json.object?["look"], theirs, c.name)
            }
        }
    }
}
