import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyCrews

// Every case of vectors/crews that a client runs (its README, "Readers"), against CrossyCrews. Each
// list's count is pinned, so none is skipped without a word.

final class CrewVectorTests: XCTestCase {
    /// Runs `body` on every case and fails if there are not `count` of them, each with its own name.
    private func each(
        _ cases: [Fields], _ count: Int, file: StaticString = #filePath, line: UInt = #line,
        _ body: (Fields, String) throws -> Void
    ) throws {
        XCTAssertEqual(cases.count, count, file: file, line: line)
        let names = try cases.map { try $0.get("name", as: String.self) }
        XCTAssertEqual(Set(names).count, count, "names are unique", file: file, line: line)
        for (one, name) in zip(cases, names) { try body(one, name) }
    }

    private func assertJSON(
        _ actual: Any, _ expected: Any?, _ name: String, file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let same = (actual as AnyObject).isEqual(expected as AnyObject)
        XCTAssertTrue(
            same, "\(name)\n  expected \(String(describing: expected))\n  got \(actual)",
            file: file, line: line)
    }

    func test_thisReaderKnowsEveryFileOfTheFamily() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: CrewVectors.folder.path)
        XCTAssertEqual(
            files.sorted(),
            [
                "README.md",
                // The API's and the session's: which phone a body names.
                "devices.json",
                // The API counts. The words it can send are this app's to know.
                "filled.json",
                "inviting.json",
                "names.json", "nearest.json",
                // Its `read` is a phone's, once this app is sent notifications.
                "notification.json",
                // The API's alone: the order a crew's solved puzzles are counted in.
                "numbers.json",
                "offered.json",
                // The API's alone: a solved puzzle as colours, and where each one lies.
                "painting.json", "placement.json", "places.json",
                // The API's alone: what an invitation is, and who is asked.
                "quiet.json",
                // The API's alone: who may take a puzzle out of a crew.
                "removing.json",
                "standing.json", "state.json",
                // The API's alone: where a puzzle goes as a stone of its own size.
                "stones.json",
                "table.json",
            ])
    }

    // MARK: - names.json

    private static let nameLists: Set<String> = ["purpose", "crew", "whole", "initial"]

    func test_namesVectors_whatACrewIsCalled() throws {
        let cases = try CrewVectors.cases("names.json", "crew", all: Self.nameLists)
        try each(cases, 15) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["name", "people", "you"])
            let people = try given.each("people").map { person in
                try person.only(["userId", "name"])
                return NamedPerson(
                    userId: try person.get("userId"), name: try person.maybe("name"))
            }
            let title = crewTitle(
                name: try given.maybe("name"), people: people, you: try given.maybe("you"))
            assertJSON(json(title), c.object["then"], name)
        }
    }

    private func json(_ title: CrewTitle) -> Any {
        switch title {
        case .named(let name): return ["name": name] as [String: Any]
        case .people(let names, let more):
            return ["names": names.map { $0 ?? NSNull() as Any }, "more": more] as [String: Any]
        }
    }

    func test_namesVectors_aPersonsNameIsWhole() throws {
        let cases = try CrewVectors.cases("names.json", "whole", all: Self.nameLists)
        try each(cases, 15) { c, name in
            try c.only(["name", "input", "then"])
            assertJSON(PersonName.whole(try c.maybe("input")) ?? NSNull() as Any, c.object["then"], name)
        }
    }

    func test_namesVectors_theInitialOnAFace_INV1() throws {
        let cases = try CrewVectors.cases("names.json", "initial", all: Self.nameLists)
        try each(cases, 14) { c, name in
            try c.only(["name", "input", "then"])
            // Scalar for scalar: `==` also takes a letter and its accent for the one character they make.
            XCTAssertEqual(
                Array(PersonName.initial(of: try c.get("input")).unicodeScalars),
                Array(try (c.get("then") as String).unicodeScalars), name)
        }
    }

    // MARK: - nearest.json

    func test_nearestVectors_whichCrewAFinishIs() throws {
        let cases = try CrewVectors.cases(
            "nearest.json", "nearest", all: ["purpose", "nearest"])
        try each(cases, 34) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["you", "people", "crews", "roomCrewId"])
            let people = try given.each("people").map { person in
                try person.only(["userId", "role"])
                let role = try XCTUnwrap(Role(rawValue: person.get("role")), name)
                return RoomPerson(userId: try person.get("userId"), role: role)
            }
            let near = nearestCrew(
                you: try given.get("you"), people: people, roomCrewId: try given.maybe("roomCrewId"),
                crews: try given.each("crews").map(crew))
            assertJSON(near.map(json) ?? NSNull() as Any, c.object["then"], name)
        }
    }

    // MARK: - offered.json

    func test_offeredVectors_whichCrewsAPuzzleCanBeAddedTo() throws {
        let cases = try CrewVectors.cases("offered.json", "offered", all: ["purpose", "offered"])
        try each(cases, 23) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["you", "people", "crews", "roomCrewId"])
            let people = try given.each("people").map { person in
                try person.only(["userId", "role"], optional: ["late"])
                let role = try XCTUnwrap(Role(rawValue: person.get("role")), name)
                return RoomPerson(
                    userId: try person.get("userId"), role: role, isLate: try person.maybe("late") ?? false)
            }
            let offered = crewsToOffer(
                you: try given.get("you"), people: people, roomCrewId: try given.maybe("roomCrewId"),
                crews: try given.each("crews").map(crew))
            let said = offered.map { ["crewId": $0.crewId, "missing": $0.missing] as [String: Any] }
            assertJSON(said, c.object["then"], name)
        }
    }

    // MARK: - inviting.json, filled.json

    func test_invitingVectors_whichCrewsCanBeInvitedToAPuzzleBeingSolved() throws {
        let cases = try CrewVectors.cases("inviting.json", "inviting", all: ["purpose", "inviting"])
        try each(cases, 19) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["you", "people", "crews", "roomCrewId"])
            let people = try given.each("people").map { person in
                try person.only(["userId", "role"])
                let role = try XCTUnwrap(Role(rawValue: person.get("role")), name)
                return RoomPerson(userId: try person.get("userId"), role: role)
            }
            let invited = crewsToInvite(
                you: try given.get("you"), people: people, roomCrewId: try given.maybe("roomCrewId"),
                crews: try given.each("crews").map(crew))
            XCTAssertEqual(invited, try c.get("then"), name)
        }
    }

    /// Every word the API can send for how full a board is, and no other.
    func test_filledVectors_everyWordIsKnown() throws {
        let cases = try CrewVectors.cases("filled.json", "filled", all: ["purpose", "filled"])
        let words = try cases.compactMap { try $0.maybe("then", as: String.self) }
        XCTAssertEqual(Set(words), Set(FilledPart.allCases.map(\.rawValue)))
    }

    private func crew(_ crew: Fields) throws -> CrewBrief {
        try crew.only(["crewId", "people"])
        let people = try crew.each("people").map { person in
            try person.only(["userId", "asked"])
            return CrewPerson(
                userId: try person.get("userId"), name: nil, avatarUrl: nil, slot: 0, joinedAt: nil,
                asked: try person.get("asked"))
        }
        return CrewBrief(crewId: try crew.get("crewId"), name: nil, people: people)
    }

    private func json(_ near: NearCrew) -> Any {
        [
            "crewId": near.crewId, "missing": near.missing, "extra": near.extra, "fits": near.fits,
        ] as [String: Any]
    }

    // MARK: - table.json

    func test_tableVectors_whereEachChairIsDrawn() throws {
        // `order` is the API's, which sends `people` in that order.
        let cases = try CrewVectors.cases(
            "table.json", "seats", all: ["purpose", "order", "seats", "longestIn"])
        try each(cases, 16) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["people", "you"])
            let then = try c.inside("then")
            try then.only(["seats"])
            let seats = tableSeats(try given.get("people"), you: try given.maybe("you"))
            let expected = try then.each("seats")
            XCTAssertEqual(seats.map(\.userId), try expected.map { try $0.get("userId") }, name)
            for (seat, wanted) in zip(seats, expected) {
                try wanted.only(["userId", "angle"])
                XCTAssertEqual(seat.angle, try wanted.get("angle"), accuracy: 0.001, name)
            }
        }
    }

    func test_tableVectors_whoHasBeenInLongest() throws {
        let cases = try CrewVectors.cases(
            "table.json", "longestIn", all: ["purpose", "order", "seats", "longestIn"])
        try each(cases, 6) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["people"])
            let people = try given.each("people").map { person in
                try person.only(["userId"], optional: ["askedAt", "joinedAt"])
                return ChairTimes(
                    userId: try person.get("userId"), joinedAt: try person.maybe("joinedAt"))
            }
            XCTAssertEqual(longestIn(people), try c.maybe("then"), name)
            XCTAssertEqual(longestIn(people.reversed()), try c.maybe("then"), name)
        }
    }

    func test_anEmptyTableHasNoChairs() {
        XCTAssertEqual(tableSeats([], you: nil), [])
    }

    // MARK: - placement.json

    func test_placementVectors_whereAnInvitationShows() throws {
        guard let rows = try CrewVectors.read("placement.json") as? [Any] else {
            return XCTFail("placement.json is an array")
        }
        let cases = try rows.map { try Fields($0, "placement.json") }
        try each(cases, 64) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["list", "place"], optional: ["shown", "lessMotion"])
            let shown = given.object["shown"] == nil ? nil : try home(given.inside("shown"))
            let got = placeInvitations(
                try list(given.inside("list")), at: try place(given.inside("place")), shown: shown,
                lessMotion: try given.maybe("lessMotion") ?? false)
            assertJSON(json(got), c.object["then"], name)
        }
    }

    private func list(_ list: Fields) throws -> InvitationsToPlace {
        try list.only(["waiting", "passed", "ended", "notices"])
        let waiting = try list.each("waiting").map { row in
            try row.only(
                ["id", "kind", "crewId", "askedAt", "toast"], optional: ["fromGameId"])
            let kind = InvitationsToPlace.Waiting.Kind(rawValue: try row.get("kind"))
            return InvitationsToPlace.Waiting(
                id: try row.get("id"), kind: try XCTUnwrap(kind), crewId: try row.get("crewId"),
                askedAt: try row.get("askedAt"), toast: try row.get("toast"),
                fromGameId: try row.maybe("fromGameId"))
        }
        func others(_ key: String) throws -> [InvitationsToPlace.Row] {
            try list.each(key).map { row in
                try row.only(["id", "crewId"])
                return .init(id: try row.get("id"), crewId: try row.get("crewId"))
            }
        }
        let notices = try list.each("notices").map { row in
            try row.only(["id"])
            return try row.get("id", as: String.self)
        }
        return InvitationsToPlace(
            waiting: waiting, passed: try others("passed"), ended: try others("ended"),
            notices: notices)
    }

    private func place(_ place: Fields) throws -> InvitationPlace {
        switch try place.get("at", as: String.self) {
        case "home":
            try place.only(["at", "top", "sincePress"], optional: ["undo"])
            return .home(
                top: try place.get("top"), sincePress: try place.maybe("sincePress"),
                undo: try place.maybe("undo"))
        case "elsewhere":
            try place.only(["at"], optional: ["covered"])
            return .elsewhere(covered: try place.maybe("covered") ?? false)
        case "board":
            try place.only(["at"])
            return .board
        case "finish":
            try place.only(["at", "gameId", "crewId", "completedAt"], optional: ["playing"])
            return .finish(
                gameId: try place.get("gameId"), crewId: try place.maybe("crewId"),
                completedAt: try place.get("completedAt"),
                playing: try place.maybe("playing") ?? false)
        case let other: throw VectorError(description: "\(place.context): at \(other)")
        }
    }

    private func home(_ shown: Fields) throws -> ShownAtHome {
        try shown.only([], optional: ["band", "notices"])
        let band = shown.object["band"] == nil ? [] : try shown.each("band")
        let groups = try band.map { group in
            try group.only(["crewId", "cards"])
            let cards = try group.each("cards").map { card in
                try card.only(["id"], optional: ["ended"])
                return BandCard(id: try card.get("id"), ended: try card.maybe("ended") ?? false)
            }
            return BandGroup(crewId: try group.get("crewId"), cards: cards)
        }
        return ShownAtHome(band: groups, notices: try shown.maybe("notices") ?? [])
    }

    /// As the vectors write a placement: a key that is empty is left out.
    private func json(_ placement: Placement) -> [String: Any] {
        var out: [String: Any] = ["count": placement.count]
        if let band = placement.band {
            out["band"] =
                [
                    "heading": band.heading.rawValue, "as": band.form.rawValue,
                    "groups": band.groups.map(json),
                ] as [String: Any]
        }
        switch placement.toast {
        case .one(let id): out["toast"] = ["id": id]
        case .several(let count, let ids):
            out["toast"] = ["several": count, "ids": ids] as [String: Any]
        case nil: break
        }
        if let card = placement.card { out["card"] = card }
        if let arrives = placement.arrives {
            out["arrives"] = ["ids": arrives.ids, "slides": arrives.slides] as [String: Any]
        }
        let lists = [
            ("passed", placement.passed), ("notices", placement.notices),
            ("aside", placement.aside), ("told", placement.told),
        ]
        for (key, ids) in lists where !ids.isEmpty { out[key] = ids }
        return out
    }

    private func json(_ group: BandGroup) -> [String: Any] {
        let cards = group.cards.map { card in
            (card.ended ? ["id": card.id, "ended": true] : ["id": card.id]) as [String: Any]
        }
        return ["crewId": group.crewId, "cards": cards]
    }

    // MARK: - standing.json

    func test_standingVectors_whichPuzzleEachAnimalStandsOn() throws {
        let cases = try CrewVectors.cases("standing.json", "standing", all: ["purpose", "standing"])
        try each(cases, 5) { c, name in
            try c.only(["name", "given", "then"])
            let given = try c.inside("given")
            try given.only(["leads", "shown"])
            let leads = try given.get("leads", as: [Any].self).map { $0 as? String }
            XCTAssertEqual(
                standingOn(leads: leads, shown: try given.get("shown")), try c.get("then", as: [String: Int].self), name)
        }
    }

    // MARK: - From the wire

    func test_theListIsPlacedByItsOwnIds() {
        let crew = CrewBrief(crewId: "c-1", name: nil, people: [])
        func invitation(_ id: String, _ subject: Invitation.Subject) -> Invitation {
            Invitation(
                invitationId: id, askedAt: "2026-12-22T20:00:00.000Z", askedBy: nil, crew: crew,
                fromGameId: "g-0", subject: subject)
        }
        let face = CrewPuzzleFace(gameId: "g-1", title: nil, rows: 1, cols: 1, mask: ["."])
        let puzzle = Invitation.Subject.puzzle(.init(face: face, here: nil))
        let wait = Invitation.Subject.wait(
            .init(waitingRoomId: "w-1", size: 9, level: .easy, words: nil, here: []))
        let list = Invitations(
            waiting: [
                .init(invitation: invitation("i-1", puzzle), toast: true),
                .init(invitation: invitation("i-2", .crew), toast: false),
                .init(invitation: invitation("i-5", wait), toast: true),
            ],
            passed: [.init(invitation: invitation("i-3", puzzle), keptUntil: nil)],
            ended: [.init(invitation: invitation("i-4", .crew), end: .crewGone)],
            notices: [.quiet(crew), .removed(CrewName(crewId: "c-2", name: nil))])
        XCTAssertEqual(
            InvitationsToPlace(list),
            InvitationsToPlace(
                waiting: [
                    .init(
                        id: "i-1", kind: .puzzle, crewId: "c-1",
                        askedAt: "2026-12-22T20:00:00.000Z", toast: true, fromGameId: "g-0"),
                    .init(
                        id: "i-2", kind: .crew, crewId: "c-1",
                        askedAt: "2026-12-22T20:00:00.000Z", toast: false, fromGameId: "g-0"),
                    .init(
                        id: "i-5", kind: .wait, crewId: "c-1",
                        askedAt: "2026-12-22T20:00:00.000Z", toast: true, fromGameId: "g-0"),
                ],
                passed: [.init(id: "i-3", crewId: "c-1")], ended: [.init(id: "i-4", crewId: "c-1")],
                notices: ["quiet:c-1", "removed:c-2"]))
    }
}
