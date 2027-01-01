import Foundation
import XCTest

@testable import CrossyProtocol

// A picture on a puzzle's board, as the client reads it (PROTOCOL.md section 12, "A picture on the board").
// Which of its layers this app can draw is for CrossyBoards, and none of them costs the puzzle.

final class PuzzleArtTests: XCTestCase {
    private let sum = String(repeating: "0a", count: 32)

    private func puzzle(art: String?) throws -> ClientPuzzle {
        let art = art.map { #", "art": \#($0)"# } ?? ""
        let json = #"{"rows":1,"cols":2,"blocks":[1],"circles":[],"clues":{"across":[],"down":[]}\#(art)}"#
        return try JSONDecoder().decode(ClientPuzzle.self, from: Data(json.utf8))
    }

    private func layer(
        picture: String? = nil, alt: String = "null", frame: String = #"{"x":-0.5,"y":0,"w":16,"h":15.5}"#
    ) -> String {
        #"{"picture":"\#(picture ?? sum)","alt":\#(alt),"frame":\#(frame)}"#
    }

    func test_layersStayAsTheyWereSent_forWhoeverDrawsThem_PROTOCOL12() throws {
        let drawn = #"{"drawing":{"box":[0,0,1,1],"paths":["M0 0 L1 1"],"marks":[{"path":0}]},"frame":{}}"#
        let sent = "[\(layer()), \(drawn), 7]"
        let read = try puzzle(art: sent)
        XCTAssertEqual(read.art, SentJSON(Data(sent.utf8)))
        XCTAssertEqual(read.art?.list?.count, 3)
        XCTAssertEqual(try JSONDecoder().decode(ClientPuzzle.self, from: try JSONEncoder().encode(read)), read)
    }

    func test_aPuzzleWithNoArtHasNone_andSendsNone_PROTOCOL12() throws {
        for art in [nil, "null", "[]"] {
            let read = try puzzle(art: art)
            XCTAssertNil(read.art)
            XCTAssertFalse(String(decoding: try JSONEncoder().encode(read), as: UTF8.self).contains("art"))
        }
    }

    func test_artThatIsNoListCostsNothing_PROTOCOL12() throws {
        for art in ["7", #""a""#, "{}", "true"] {
            let read = try puzzle(art: art)
            XCTAssertNil(read.art, art)
            XCTAssertEqual(read.blocks, [1], art)
        }
    }

    func test_aServersEndingHasNowhereToGo_INV6() throws {
        let json = #"""
            {"rows":1,"cols":1,"blocks":[],"circles":[],"clues":{"across":[],"down":[]},
             "ending":{"art":[{"picture":"\#(sum)","alt":null,"over":true,"frame":{"x":0,"y":0,"w":1,"h":1}}]}}
            """#
        let read = try JSONDecoder().decode(ClientPuzzle.self, from: Data(json.utf8))
        let again = String(decoding: try JSONEncoder().encode(read), as: UTF8.self)
        XCTAssertFalse(again.contains("ending"))
        XCTAssertFalse(again.contains(sum))
    }
}
