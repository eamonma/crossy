import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// The colour's two routes (PROTOCOL.md section 12g) over the section 12 client.

@available(macOS 12.0, iOS 15.0, *)
final class ColourRoutesTests: XCTestCase {
    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }

    func test_whatIsFree_andAChange_PROTOCOL12g() async throws {
        answer(200, #"{"slot":3,"free":[0,11]}"#)
        let colour = try await makeStubbedClient().roomColour(gameId: "g1")
        XCTAssertEqual(colour, RoomColour(slot: 3, free: [0, 11]))
        let asked = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(asked.method) \(asked.path)", "GET /games/g1/colour")

        answer(200, #"{"slot":9,"free":[3]}"#)
        let changed = try await makeStubbedClient().changeRoomColour(gameId: "g1", to: 9)
        XCTAssertEqual(changed, RoomColour(slot: 9, free: [3]))
        let sent = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(sent.method) \(sent.path)", "PUT /games/g1/colour")
        XCTAssertEqual(String(decoding: try XCTUnwrap(sent.body), as: UTF8.self), #"{"slot":9}"#)
    }

    func test_aColourTaken_carriesWhatIsFreeNow_PROTOCOL12g() async {
        answer(409, #"{"error":"COLOUR_TAKEN","message":"somebody has this colour","slot":3,"free":[0,5,9]}"#)
        do {
            _ = try await makeStubbedClient().changeRoomColour(gameId: "g1", to: 2)
            XCTFail("an answer")
        } catch CrossyAPIError.api(let status, let envelope) {
            XCTAssertEqual(status, 409)
            XCTAssertEqual(envelope.code, .colourTaken)
            XCTAssertEqual(envelope.colour, RoomColour(slot: 3, free: [0, 5, 9]))
        } catch { XCTFail("\(error)") }
    }

    func test_aColourThatIsNone_isNoAnswer_andNeverCostsARefusalItsCode_PROTOCOL12g() async throws {
        for body in [#"{"slot":12,"free":[]}"#, #"{"slot":0,"free":[1,12]}"#, #"{"slot":3}"#, #"{"slot":"3","free":[]}"#] {
            XCTAssertThrowsError(try JSONDecoder().decode(RoomColour.self, from: Data(body.utf8)), body)
        }
        let refused = try JSONDecoder().decode(
            APIErrorEnvelope.self, from: Data(#"{"error":"COLOUR_TAKEN","message":"","slot":12,"free":[]}"#.utf8))
        XCTAssertEqual(refused.code, .colourTaken)
        XCTAssertNil(refused.colour)
        let kept = APIErrorEnvelope(code: .colourTaken, message: "m", colour: RoomColour(slot: 1, free: [2]))
        XCTAssertEqual(
            try JSONDecoder().decode(APIErrorEnvelope.self, from: JSONEncoder().encode(kept)), kept)
    }
}
