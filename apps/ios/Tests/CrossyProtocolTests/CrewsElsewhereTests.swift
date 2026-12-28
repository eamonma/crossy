import CrossyProtocol
import Foundation
import XCTest

// What crews add to the routes that were there before (PROTOCOL.md section 12d, "What changes
// elsewhere"). All of it is additive (section 14): an older server leaves it out and nothing changes.

final class CrewsElsewhereTests: XCTestCase {
    private func read<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }

    /// A fixture with some of its top level changed.
    private func fixture(_ name: String, _ changes: [String: Any]) throws -> Data {
        let data = try fixtureData(.rest, name)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        return try JSONSerialization.data(withJSONObject: object.merging(changes) { $1 })
    }

    // MARK: - GET /me

    private func me(_ features: String) throws -> MeResponse {
        try read(
            MeResponse.self,
            #"{"userId":"u-1","displayName":null,"isAnonymous":false,"avatarUrl":null,"needsName":true\#(features)}"#
        )
    }

    func test_me_namesTheFeaturesThatAreOn_PROTOCOL12() throws {
        let known = try me(#","features":["slop","crews"]"#)
        XCTAssertEqual(known.features, ["slop", "crews"])
        XCTAssertTrue(known.has(AccountFeature.crews))
        XCTAssertFalse(try me(#","features":["slop"]"#).has(AccountFeature.crews))
    }

    func test_me_withoutFeatures_orWithSomethingElseThere_stillReads() throws {
        for features in ["", #","features":null"#, #","features":{"crews":true}"#] {
            XCTAssertEqual(try me(features).features, [], features)
        }
        // One entry this build cannot read costs that entry alone.
        XCTAssertEqual(try me(#","features":["crews",{"name":"x"}]"#).features, ["crews"])
    }

    // MARK: - POST /games

    func test_startingForACrew_namesIt_andARoomAloneSendsNoKey_PROTOCOL12d() throws {
        let crew = try jsonObject(
            JSONEncoder().encode(CreateGameRequest(puzzleId: "p-1", crewId: "c-1")))
        XCTAssertEqual(crew, ["puzzleId": "p-1", "crewId": "c-1"] as NSDictionary)
        let alone = try jsonObject(JSONEncoder().encode(CreateGameRequest(puzzleId: "p-1")))
        XCTAssertEqual(alone, ["puzzleId": "p-1"] as NSDictionary)
    }

    // MARK: - GET /games and GET /games/{id}

    func test_aRoomsRow_namesItsCrew_PROTOCOL12d() throws {
        let data = try fixtureData(.rest, "games-list")
        var list = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        var games = try XCTUnwrap(list["games"] as? [[String: Any]])
        let was = try JSONDecoder().decode(GamesListResponse.self, from: data)
        XCTAssertNil(was.games[0].crew, "a server from before crews")
        for (sent, expected) in [
            (["crewId": "c-1", "name": NSNull()] as [String: Any], CrewName(crewId: "c-1", name: nil)),
            (["crewId": "c-1", "name": "Us", "people": [String]()] as [String: Any], CrewName(crewId: "c-1", name: "Us")),
            (NSNull(), nil), (["name": "no id"], nil), ("c-1", nil),
        ] as [(Any, CrewName?)] {
            games[0]["crew"] = sent
            list["games"] = games
            let body = try JSONSerialization.data(withJSONObject: list)
            let read = try JSONDecoder().decode(GamesListResponse.self, from: body)
            XCTAssertEqual(read.games[0].crew, expected)
            XCTAssertEqual(read.games.count, was.games.count, "the row is there whatever its crew is")
        }
    }

    func test_aRoomsView_carriesItsCrewsPeople_PROTOCOL12d() throws {
        let person: [String: Any] = [
            "userId": "u-1", "name": "Maya", "avatarUrl": NSNull(), "slot": 2,
            "joinedAt": "2026-12-22T19:42:00.000Z", "asked": false,
        ]
        let crew: [String: Any] = ["crewId": "c-1", "name": NSNull(), "people": [person]]
        let view = try JSONDecoder().decode(
            GameView.self, from: fixture("game-view", ["crew": crew]))
        XCTAssertEqual(view.crew?.crewId, "c-1")
        XCTAssertEqual(view.crew?.people.map(\.slot), [2])
        XCTAssertEqual(
            try JSONDecoder().decode(GameView.self, from: JSONEncoder().encode(view)), view)
        XCTAssertEqual(view.crew?.canRemovePuzzle, false, "a server that has no way to")
        for (said, may) in [(true, true), (false, false), (NSNull(), false)] as [(Any, Bool)] {
            let said = crew.merging(["canRemovePuzzle": said]) { $1 }
            let view = try JSONDecoder().decode(GameView.self, from: fixture("game-view", ["crew": said]))
            XCTAssertEqual(view.crew?.canRemovePuzzle, may)
        }
        for nothing in [NSNull(), "c-1"] as [Any] {
            let view = try JSONDecoder().decode(
                GameView.self, from: fixture("game-view", ["crew": nothing]))
            XCTAssertNil(view.crew)
        }
    }

    // MARK: - Errors

    func test_aRefusal_carriesWhatItsCodeCarries_PROTOCOL12d() throws {
        let kept = try read(
            APIErrorEnvelope.self, #"{"error":"CREW_KEPT","message":"m","crewId":"c-1"}"#)
        XCTAssertEqual(kept.code, .crewKept)
        XCTAssertEqual(kept.crewId, "c-1")
        let over = try read(
            APIErrorEnvelope.self, #"{"error":"INVITATION_ENDED","message":"m","how":"withdrawn"}"#)
        XCTAssertEqual(over.code, .invitationEnded)
        XCTAssertEqual(over.how, "withdrawn")
    }

    func test_aFieldOfTheWrongKindNeverCostsTheCode() throws {
        let odd = try read(
            APIErrorEnvelope.self, #"{"error":"GAME_ENDED","message":"m","how":3,"crewId":[]}"#)
        XCTAssertEqual(odd.code, .gameEnded)
        XCTAssertNil(odd.how)
        XCTAssertNil(odd.crewId)
    }
}
