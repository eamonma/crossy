import Foundation
import XCTest

@testable import CrossyProtocol

// A picture on a puzzle's board, as the client reads it (PROTOCOL.md section 12, "A picture on the board").
// A layer this app cannot draw is passed over, and never costs the puzzle.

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

    func test_layersAreReadInOrder_withTheirWordsAndFrames_PROTOCOL12() throws {
        let other = String(repeating: "f", count: 64)
        let art = try puzzle(art: "[\(layer()), \(layer(picture: other, alt: #""A moon""#))]").art
        XCTAssertEqual(
            art,
            [
                ArtLayer(picture: sum, alt: nil, frame: ArtFrame(x: -0.5, y: 0, w: 16, h: 15.5)),
                ArtLayer(picture: other, alt: "A moon", frame: ArtFrame(x: -0.5, y: 0, w: 16, h: 15.5)),
            ])
    }

    func test_aPuzzleWithNoArtHasNone_andSendsNone_PROTOCOL12() throws {
        for art in [nil, "null", "[]"] {
            let read = try puzzle(art: art)
            XCTAssertNil(read.art)
            XCTAssertFalse(String(decoding: try JSONEncoder().encode(read), as: UTF8.self).contains("art"))
        }
    }

    func test_aLayerThisAppCannotDrawIsPassedOver_andItsNeighbourIsNot_PROTOCOL12() throws {
        let cannot = [
            #"{"kit":"stars","frame":{"x":0,"y":0,"w":1,"h":1}}"#,
            layer(picture: "ABC"), layer(picture: sum.uppercased()), layer(picture: sum + "0"),
            layer(picture: "../../secrets"), layer(alt: "7"),
            #"{"picture":7,"alt":null,"frame":{"x":0,"y":0,"w":1,"h":1}}"#,
            #"{"picture":"\#(sum)","alt":null}"#, layer(frame: #"{"x":0,"y":0,"w":1}"#),
            layer(frame: #"{"x":"0","y":0,"w":1,"h":1}"#), layer(frame: #"{"x":0,"y":0,"w":0,"h":1}"#),
            layer(frame: #"{"x":26,"y":0,"w":1,"h":1}"#), layer(frame: #"{"x":0,"y":0,"w":1,"h":76}"#),
            "7", "null", "[]", #""a""#,
        ]
        for one in cannot {
            XCTAssertNil(try puzzle(art: "[\(one)]").art, one)
            XCTAssertEqual(try puzzle(art: "[\(one), \(layer())]").art?.map(\.picture), [sum], one)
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
