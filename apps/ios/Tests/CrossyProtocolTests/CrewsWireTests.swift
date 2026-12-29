import CrossyProtocol
import Foundation
import XCTest

// The crews answers (PROTOCOL.md section 12d), read as packages/protocol/src/crews/read.ts reads
// them: a field nobody knows is dropped, so a letter a wrong server sent goes no further (INV-6), and
// a row that does not read is dropped alone, since a newer server may send a kind this build has never
// heard of (section 14).

final class CrewsWireTests: XCTestCase {
    private func read<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
        try JSONDecoder().decode(type, from: fixtureData(.rest, name))
    }

    private func read<T: Decodable>(_ type: T.Type, json: Any) throws -> T {
        try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: json))
    }

    /// The fixture as plain JSON, to change before it is read.
    private func fixture(_ name: String) throws -> [String: Any] {
        try XCTUnwrap(
            JSONSerialization.jsonObject(with: fixtureData(.rest, name)) as? [String: Any])
    }

    // MARK: - Crews

    func test_theCrewsList_readsEveryField_PROTOCOL12d() throws {
        let crew = try XCTUnwrap(read(CrewList.self, "crews-list").crews.first)
        XCTAssertEqual(crew.crewId, "c0000000-0000-4000-8000-000000000001")
        XCTAssertNil(crew.name)
        XCTAssertEqual(crew.madeBy, "u-maya")
        XCTAssertEqual(crew.canRemove, "u-maya")
        XCTAssertEqual(crew.lastSolvedAt, "2026-12-22T19:41:00.000Z")
        XCTAssertEqual(crew.you, Crew.You(invitations: .on, asked: ["u-theo"]))
        XCTAssertEqual(
            crew.people,
            [
                CrewPerson(
                    userId: "u-maya", name: "Maya", avatarUrl: nil, slot: 0,
                    joinedAt: "2026-12-22T19:42:00.000Z", asked: false),
                CrewPerson(
                    userId: "u-theo", name: "Theo", avatarUrl: "https://example.com/theo.png",
                    slot: 3, joinedAt: nil, asked: true),
            ])
        let on = try XCTUnwrap(crew.on.first)
        XCTAssertEqual(on.face.gameId, "g-1")
        XCTAssertEqual(on.face.title, "Second Breakfast")
        XCTAssertEqual(on.face.mask, ["..#", "...", "#.."])
        XCTAssertEqual(on.startedBy, "u-maya")
        XCTAssertEqual(on.startedAt, "2026-12-22T20:00:00.000Z")
        XCTAssertEqual(on.here, ["u-maya"])
        XCTAssertFalse(on.inRoom)
        XCTAssertEqual(
            crew.making,
            [
                CrewMaking(
                    waitingRoomId: "w-1", askedBy: "u-maya", askedAt: "2026-12-22T20:05:00.000Z",
                    size: 9, level: .hard, words: nil, here: ["u-maya"], inRoom: false)
            ])
    }

    func test_aPuzzleBeingMadeThatDoesNotRead_isDroppedAlone_andAnOlderServerHasNone_PROTOCOL12d() throws {
        var list = try fixture("crews-list")
        var crews = try XCTUnwrap(list["crews"] as? [[String: Any]])
        let whole = try XCTUnwrap(crews[0]["making"] as? [[String: Any]])
        crews[0]["making"] = [whole[0].merging(["size": 21]) { $1 }, whole[0]]
        list["crews"] = crews
        XCTAssertEqual(try read(CrewList.self, json: list), try read(CrewList.self, "crews-list"))
        crews[0]["making"] = nil
        list["crews"] = crews
        XCTAssertEqual(try read(CrewList.self, json: list).crews.first?.making, [])
    }

    func test_theCrewsPage_readsItsLinkAndItsSolvedPuzzles_PROTOCOL12d() throws {
        let page = try read(CrewPage.self, "crew-page")
        XCTAssertEqual(page.crew.name, "Sunday crew")
        XCTAssertEqual(page.crew.you.invitations, .quiet)
        XCTAssertEqual(page.crew.people.first?.slot, 11)
        XCTAssertEqual(page.link.address, "https://crossy.party/crew/AbCdEfGhIjKlMnOpQrSt_-")
        XCTAssertEqual(page.nextBefore, "2026-12-22T19:41:00.000Z")
        let solved = try XCTUnwrap(page.games.first)
        XCTAssertNil(solved.face.title)
        XCTAssertEqual(solved.completedAt, "2026-12-22T19:41:00.000Z")
        XCTAssertEqual(
            solved.solve, CrewSolve(seconds: 754.5, by: ["u-maya", "u-theo"], others: 1))
        XCTAssertTrue(solved.open)
    }

    func test_aSolvedPuzzle_saysWhetherTheReaderMayTakeItOut_PROTOCOL12d() throws {
        var page = try fixture("crew-page")
        var games = try XCTUnwrap(page["games"] as? [[String: Any]])
        XCTAssertEqual(try read(CrewPage.self, json: page).games.map(\.canRemovePuzzle), [false])
        games[0]["canRemovePuzzle"] = true
        page["games"] = games
        XCTAssertEqual(try read(CrewPage.self, json: page).games.map(\.canRemovePuzzle), [true])
    }

    /// Null is a crew the reader is not told of. No key is a server that says nothing at all.
    func test_whereAPuzzleIsNow_isACrew_nowhere_orUnsaid_PROTOCOL12d() throws {
        let page = try fixture("crew-page")
        var answer: [String: Any] = ["crew": try XCTUnwrap(page["crew"])]
        XCTAssertEqual(try read(CrewAndPuzzle.self, json: answer).puzzleIn, .unsaid)
        answer["puzzleIn"] = NSNull()
        XCTAssertEqual(try read(CrewAndPuzzle.self, json: answer).puzzleIn, .nowhere)
        answer["puzzleIn"] = ["crewId": "c-2", "name": "Lunch", "people": [Any](), "canRemovePuzzle": true]
        let lunch = CrewBrief(crewId: "c-2", name: "Lunch", people: [])
        XCTAssertEqual(
            try read(CrewAndPuzzle.self, json: answer).puzzleIn,
            .crew(RoomCrew(brief: lunch, canRemovePuzzle: true)))
    }

    func test_nobodyKnownToBeHereIsNotNobodyHere_PROTOCOL12d() throws {
        var list = try fixture("crews-list")
        var crews = try XCTUnwrap(list["crews"] as? [[String: Any]])
        var on = try XCTUnwrap(crews[0]["on"] as? [[String: Any]])
        for (sent, expected) in [(NSNull(), nil), ([String](), [])] as [(Any, [String]?)] {
            on[0]["here"] = sent
            crews[0]["on"] = on
            list["crews"] = crews
            XCTAssertEqual(try read(CrewList.self, json: list).crews[0].on[0].here, expected)
        }
    }

    func test_theLinksView_callsPeopleByTheirWholeNames_PROTOCOL12d() throws {
        let view = try read(CrewLinkView.self, "crew-link-view")
        XCTAssertNil(view.name)
        XCTAssertEqual(
            view.people,
            [CrewLinkPerson(name: "Maya Lindqvist", slot: 0), CrewLinkPerson(name: nil, slot: 4)])
        XCTAssertFalse(view.full)
    }

    func test_theLinksView_fromAServerThatSendsOnlyFirstName_stillHasItsNames_PROTOCOL12d() throws {
        let sent: [String: Any] = [
            "name": NSNull(), "full": false,
            "people": [["firstName": "Maya", "slot": 0], ["firstName": NSNull(), "slot": 4]],
        ]
        XCTAssertEqual(
            try read(CrewLinkView.self, json: sent).people,
            [CrewLinkPerson(name: "Maya", slot: 0), CrewLinkPerson(name: nil, slot: 4)])
    }

    // MARK: - Invitations

    func test_theInvitations_readEveryList_PROTOCOL12d() throws {
        let list = try read(Invitations.self, "invitations")
        XCTAssertEqual(list.waiting.map(\.invitation.invitationId), ["i-1", "i-2", "i-10"])
        XCTAssertEqual(list.waiting.map(\.toast), [true, false, true])
        let puzzle = list.waiting[0].invitation
        XCTAssertEqual(
            puzzle.askedBy, Invitation.Asker(userId: "u-maya", name: "Maya", inCrew: true))
        XCTAssertEqual(puzzle.crew.name, "Sunday crew")
        guard case .puzzle(let game) = puzzle.subject else { return XCTFail("a puzzle") }
        XCTAssertEqual(game.face.gameId, "g-1")
        XCTAssertEqual(game.here, ["u-maya"])
        let question = list.waiting[1].invitation
        XCTAssertEqual(question.subject, .crew)
        XCTAssertNil(question.askedBy, "that account is gone")
        XCTAssertEqual(question.fromGameId, "g-0")
        XCTAssertEqual(question.crew.people.map(\.userId), ["u-theo"])
        XCTAssertEqual(
            list.waiting[2].invitation.subject,
            .wait(
                Invitation.Wait(
                    waitingRoomId: "w-1", size: 15, level: .medium, words: "birds of the north",
                    here: ["u-maya"])))

        XCTAssertEqual(list.passed.first?.keptUntil, "2026-12-31T19:00:00.000Z")
        XCTAssertEqual(list.passed.first?.invitation.askedBy?.inCrew, false)
        XCTAssertEqual(
            list.ended.map(\.end),
            [
                .solved(CrewSolve(seconds: nil, by: ["u-maya"], others: 2)),
                .closed(by: "u-maya"), .crewGone,
            ])
        XCTAssertEqual(list.notices.map(\.id), ["quiet:c-1", "removed:c-5"])
    }

    /// What somebody typed is nobody's to read in a log (INV-S11), here as in the waiting room.
    func test_theWordsOfAPuzzleBeingMade_areNeverPrinted_INVS11() throws {
        let list = try read(Invitations.self, "invitations")
        var text = "\(list)"
        dump(list, to: &text)
        XCTAssertFalse(text.contains("birds of the north"))
        let making = CrewMaking(
            waitingRoomId: "w-1", askedBy: "u", askedAt: "2026-12-22T20:05:00.000Z", size: 9,
            level: .easy, words: "birds of the north", here: [], inRoom: true)
        XCTAssertFalse("\([making])".contains("birds"))
    }

    func test_whatJoiningAnswers_isARoomAWaitingRoomOrACrew_PROTOCOL12d() throws {
        XCTAssertEqual(
            try read(JoinedInvitation.self, json: ["waitingRoomId": "w-1"]),
            .waitingRoom("w-1"))
        XCTAssertEqual(
            try read(JoinedInvitation.self, json: ["gameId": "g-1", "role": "solver"]),
            .game(JoinedGame(gameId: "g-1", role: .solver)))
        XCTAssertEqual(
            try read(JoinedInvitation.self, json: ["crewId": "c-1"]), .crew(crewId: "c-1"))
        // They are in, whatever a later server calls their seat.
        XCTAssertEqual(
            try read(JoinedInvitation.self, json: ["gameId": "g-1", "role": "conductor"]),
            .game(JoinedGame(gameId: "g-1", role: nil)))
        XCTAssertThrowsError(try read(JoinedInvitation.self, json: ["ok": true]))
    }

    // MARK: - What a newer server may send (section 14)

    /// `extra` in every object, at every depth.
    private func plant(_ extra: [String: Any], in value: Any) -> Any {
        if let list = value as? [Any] { return list.map { plant(extra, in: $0) } }
        guard let object = value as? [String: Any] else { return value }
        return object.mapValues { plant(extra, in: $0) }.merging(extra) { mine, _ in mine }
    }

    func test_aLetterAClueOrACodeInAnAnswerGoesNoFurther_INV6() throws {
        let leak: [String: Any] = [
            "inviteCode": "QQQQ7777", "solution": ["QQQQ7777"],
            "clues": ["across": [["text": "QQQQ7777"]]],
        ]
        func check<T: Decodable & Equatable>(_ type: T.Type, _ name: String) throws {
            let planted = try plant(leak, in: fixture(name))
            let got = try read(type, json: planted)
            XCTAssertEqual(got, try read(type, name), "\(name): a field nobody knows changes nothing")
            var text = ""
            dump(got, to: &text)
            XCTAssertFalse(text.contains("QQQQ7777"), name)
        }
        try check(CrewList.self, "crews-list")
        try check(CrewPage.self, "crew-page")
        try check(CrewLinkView.self, "crew-link-view")
        try check(Invitations.self, "invitations")
    }

    func test_aMaskWithAnythingButSquaresInItDoesNotRead_INV6() throws {
        for mask in [["A."], [".1"], ["o."], ["..", ".."], ["."], [".é"]] {
            var page = try fixture("crew-page")
            var games = try XCTUnwrap(page["games"] as? [[String: Any]])
            games[0]["mask"] = mask
            page["games"] = games
            XCTAssertEqual(try read(CrewPage.self, json: page).games, [], "\(mask)")
        }
    }

    /// A crew invited to a puzzle that is being solved sends an ordinary invitation, with about how full the
    /// board is beside it. A word nobody here knows says nothing, and the rest reads as it always did.
    func test_anInvitation_saysHowFullTheBoardIs_andIsAnOrdinaryOneWhereTheWordIsNotKnown_PROTOCOL12d() throws {
        func reading(_ filled: Any?) throws -> Invitations {
            var list = try fixture("invitations")
            var waiting = try XCTUnwrap(list["waiting"] as? [[String: Any]])
            var game = try XCTUnwrap(waiting[0]["game"] as? [String: Any])
            game["filled"] = filled
            waiting[0]["game"] = game
            list["waiting"] = waiting
            return try read(Invitations.self, json: list)
        }
        func part(_ list: Invitations) -> FilledPart? {
            guard case .puzzle(let game)? = list.waiting.first?.invitation.subject else { return nil }
            return game.filled
        }
        let ordinary = try reading(nil)
        XCTAssertFalse(ordinary.waiting.isEmpty)
        XCTAssertNil(part(ordinary))
        for known in FilledPart.allCases {
            XCTAssertEqual(part(try reading(known.rawValue)), known)
        }
        for unknown in ["sevenEighths", "Half", "", NSNull(), 0.4, ["part": "half"]] as [Any] {
            XCTAssertEqual(try reading(unknown), ordinary, "\(unknown)")
        }
    }

    func test_aRowThatDoesNotReadIsDroppedAlone() throws {
        var list = try fixture("invitations")
        for key in ["waiting", "passed", "ended", "notices"] {
            var rows = try XCTUnwrap(list[key] as? [Any])
            rows.insert(["kind": "tournament", "crew": ["crewId": "c-9"]], at: 0)
            rows.insert(NSNull(), at: 0)
            rows.append(7)
            list[key] = rows
        }
        var ended = try XCTUnwrap(list["ended"] as? [Any])
        var unknownEnd = try XCTUnwrap(ended[2] as? [String: Any])
        unknownEnd["how"] = "sold"
        ended.append(unknownEnd)
        list["ended"] = ended
        XCTAssertEqual(
            try read(Invitations.self, json: list), try read(Invitations.self, "invitations"))
    }

    func test_anUnknownValueNeverBreaksACrew() throws {
        var list = try fixture("crews-list")
        var crews = try XCTUnwrap(list["crews"] as? [[String: Any]])
        // A switch this build has never heard of, and a server from before people could be added.
        crews[0]["you"] = ["invitations": "weekends"]
        list["crews"] = crews
        let crew = try XCTUnwrap(read(CrewList.self, json: list).crews.first)
        XCTAssertEqual(crew.you, Crew.You(invitations: .other("weekends"), asked: []))
    }

    func test_aTimeThatIsNotOneDoesNotRead() throws {
        var list = try fixture("invitations")
        var waiting = try XCTUnwrap(list["waiting"] as? [[String: Any]])
        waiting[0]["askedAt"] = "yesterday"
        list["waiting"] = waiting
        XCTAssertEqual(
            try read(Invitations.self, json: list).waiting.map(\.invitation.invitationId), ["i-2", "i-10"])
    }

    // MARK: - Requests

    private func sent(_ body: some Encodable) throws -> NSObject {
        try jsonObject(JSONEncoder().encode(body))
    }

    func test_makingACrew_sendsOnlyWhatIsGiven_PROTOCOL12d() throws {
        XCTAssertEqual(try sent(MakeCrewRequest()), [:] as NSDictionary)
        XCTAssertEqual(
            try sent(MakeCrewRequest(name: "Sunday crew", fromGameId: "g-1", people: ["u-theo"])),
            ["name": "Sunday crew", "fromGameId": "g-1", "people": ["u-theo"]] as NSDictionary)
    }

    func test_takingANameOff_sendsNullAndNeverLeavesTheKeyOut_PROTOCOL12d() throws {
        XCTAssertEqual(try sent(NameCrewRequest(name: nil)), ["name": NSNull()] as NSDictionary)
        XCTAssertEqual(try sent(NameCrewRequest(name: "Us")), ["name": "Us"] as NSDictionary)
    }

    func test_theOtherRequests_PROTOCOL12d() throws {
        XCTAssertEqual(
            try sent(AddPeopleRequest(fromGameId: "g-1", people: [])),
            ["fromGameId": "g-1", "people": [String]()] as NSDictionary)
        XCTAssertEqual(
            try sent(CrewMeRequest.invitations(on: true)), ["invitations": "on"] as NSDictionary)
        XCTAssertEqual(
            try sent(CrewMeRequest.invitations(on: false)),
            ["invitations": "muted"] as NSDictionary)
        XCTAssertEqual(
            try sent(CrewMeRequest.seen(.removed)), ["seen": "removed"] as NSDictionary)
        XCTAssertEqual(
            try [.passed, .waiting, .aside, .told].map { try sent(MarkInvitationRequest(mark: $0)) },
            ["passed", "waiting", "aside", "told"].map { ["mark": $0] as NSDictionary })
    }

    // MARK: - The link is a secret

    func test_aTokenIsTwentyTwoCharactersOfBase64url_PROTOCOL12d() {
        XCTAssertEqual(CrewToken("AbCdEfGhIjKlMnOpQrSt_-")?.value, "AbCdEfGhIjKlMnOpQrSt_-")
        for wrong in [
            "", "AbCdEfGhIjKlMnOpQrSt_", "AbCdEfGhIjKlMnOpQrSt_-x", "AbCdEfGhIjKlMnOpQrSt+/",
            "AbCdEfGhIjKlMnOpQrSté", "AbCdEfGhIjKlMnOpQrSt_\n",
        ] {
            XCTAssertNil(CrewToken(wrong), wrong)
        }
    }

    /// Everything Swift would print of a value: interpolation, a debugger, `dump`.
    private func printed(_ value: Any) -> String {
        var text = "\(value) \(String(reflecting: value)) \([value])"
        dump(value, to: &text)
        return text
    }

    func test_theTokenIsNeverPrinted() throws {
        let secret = "AbCdEfGhIjKlMnOpQrSt_-"
        let token = try XCTUnwrap(CrewToken(secret))
        let page = try read(CrewPage.self, "crew-page")
        for value in [token, page.link, page, JoinCrewRequest(token: token)] as [Any] {
            XCTAssertFalse(printed(value).contains(secret), "\(type(of: value))")
        }
        // It goes where it is meant to.
        XCTAssertEqual(
            try sent(JoinCrewRequest(token: token)), ["token": secret] as NSDictionary)
    }
}
