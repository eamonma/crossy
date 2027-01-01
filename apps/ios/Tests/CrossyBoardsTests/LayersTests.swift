import CrossyProtocol
import XCTest

@testable import CrossyBoards

// A maker's pictures among the layers of a puzzle (PROTOCOL.md section 12, "A picture on the board"). One that this
// app cannot draw is passed over, and its neighbour is not.

final class LayersTests: XCTestCase {
    private let sum = String(repeating: "0a", count: 32)

    private func layers(_ text: String) -> [DressedLayer] { BoardReading.layers(SentJSON(Data(text.utf8))) }
    private func layer(
        picture: String? = nil, alt: String = "null", frame: String = #"{"x":-0.5,"y":0,"w":16,"h":15.5}"#
    ) -> String {
        #"{"picture":"\#(picture ?? sum)","alt":\#(alt),"frame":\#(frame)}"#
    }

    func test_picturesAreReadInOrder_withTheirWordsAndFrames_PROTOCOL12() {
        let other = String(repeating: "f", count: 64)
        let frame = ArtFrame(x: -0.5, y: 0, w: 16, h: 15.5)
        XCTAssertEqual(
            layers("[\(layer()), \(layer(picture: other, alt: #""A moon""#))]"),
            [
                .picture(ArtLayer(picture: sum, alt: nil, frame: frame)),
                .picture(ArtLayer(picture: other, alt: "A moon", frame: frame)),
            ])
    }

    func test_aLayerThisAppCannotDrawIsPassedOver_andItsNeighbourIsNot_PROTOCOL12() {
        let cannot = [
            #"{"kit":"stars","frame":{"x":0,"y":0,"w":1,"h":1}}"#,
            layer(picture: "ABC"), layer(picture: sum.uppercased()), layer(picture: sum + "0"),
            layer(picture: "../../secrets"), #"{"picture":7,"alt":null,"frame":{"x":0,"y":0,"w":1,"h":1}}"#,
            #"{"picture":"\#(sum)","alt":null}"#, layer(frame: #"{"x":0,"y":0,"w":1}"#),
            layer(frame: #"{"x":"0","y":0,"w":1,"h":1}"#), layer(frame: #"{"x":0,"y":0,"w":0,"h":1}"#),
            layer(frame: #"{"x":26,"y":0,"w":1,"h":1}"#), layer(frame: #"{"x":0,"y":0,"w":1,"h":76}"#),
            "7", "null", "[]", #""a""#,
        ]
        for one in cannot {
            XCTAssertEqual(layers("[\(one)]"), [], one)
            XCTAssertEqual(layers("[\(one), \(layer())]").count, 1, one)
        }
        for none in ["7", #""a""#, "{}", "true", "null"] { XCTAssertEqual(layers(none), [], none) }
    }

    /// A number no reader can hold, as one that was never said, costs nothing round it.
    func test_aNumberTooLargeToHoldIsNotSaid_andThePuzzleStands_PROTOCOL12() throws {
        let sent = #"{"rows":1,"cols":1,"blocks":[],"circles":[],"clues":{"across":[],"down":[]},"art":[{"strength":1e999},\#(layer())]}"#
        let puzzle = try? JSONDecoder().decode(ClientPuzzle.self, from: Data(sent.utf8))
        XCTAssertEqual(BoardReading.layers(puzzle?.art).count, 1)
    }
}
