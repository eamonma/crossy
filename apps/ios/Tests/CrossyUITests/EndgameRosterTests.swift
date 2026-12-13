import CrossyCopy
import CrossyProtocol
import Foundation
import SwiftUI
import XCTest

@testable import CrossyUI

// The endgame's model is built with the roster of its moment: names in its sentences, colours on
// its squares, the people list. On a cold open of a finished room the play data can land before
// the socket's welcome, while the roster is still the REST seed's (who belongs, no names, no
// colours). These hold the fix: the surface builds again when a name or a colour lands, never on
// presence, and the model built again takes up the play where the old one stood.

@MainActor
final class EndgameRosterTests: XCTestCase {
    private let room = EndgameFixtures.room("seven")

    /// The roster the REST game view seeds before the welcome: who belongs, no names, no colours.
    private var seeded: [EndgameMember] {
        room.members.map { EndgameMember(userId: $0.userId, name: "", wireColor: "") }
    }

    private var data: EndgameData { .play(room.keystrokes, room.picks) }

    private func build(_ members: [EndgameMember], ground: GridGround = .studio) -> EndgameBuild {
        EndgameBuild(data: data, members: members, ground: ground)
    }

    private func model(_ members: [EndgameMember]) -> EndgameModel {
        EndgameModel(
            data: data, puzzle: room.puzzle, words: room.words,
            people: EndgamePeople(members: members, ground: .studio), letters: room.letters)
    }

    private func participants(connected: Bool) -> [Participant] {
        room.members.map {
            Participant(
                userId: $0.userId, displayName: $0.name, color: $0.wireColor, role: .solver,
                connected: connected)
        }
    }

    // MARK: What a model is built from

    /// A member coming and going changes nothing the endgame draws, so the roster it takes holds
    /// no presence, and the build it keys on is the same either way.
    func test_theRosterTheSurfaceTakes_leavesPresenceOut() {
        let live = EndgameMember.roster(participants(connected: true))
        let away = EndgameMember.roster(participants(connected: false))
        XCTAssertEqual(live, room.members)
        XCTAssertEqual(live, away)
        XCTAssertEqual(build(live), build(away))
    }

    /// A name landing, a colour landing, the ground turning: each is a new build.
    func test_aNameAColourOrTheGround_isANewBuild() {
        XCTAssertEqual(build(room.members), build(room.members))
        XCTAssertNotEqual(build(seeded), build(room.members), "the welcome's names land")
        let first = room.members[0]
        var recoloured = room.members
        recoloured[0] = EndgameMember(userId: first.userId, name: first.name, wireColor: "#000000")
        XCTAssertNotEqual(build(room.members), build(recoloured))
        XCTAssertNotEqual(build(room.members), build(room.members, ground: .observatory))
    }

    /// A log row is skipped when it equals the row it replaces (`.equatable()`). A word row's
    /// chips take their colours from the people, not the row, so the people are compared too: the
    /// welcome's colours redraw it.
    func test_aLogRowIsADifferentRow_whenItsPeopleChange() throws {
        let built = model(room.members)
        let i = try XCTUnwrap(built.rows.firstIndex { $0.isWord })
        let page = EndgamePaperPage(
            width: 390, height: 300, safeBottom: 34, margin: 60, textScale: 1, wideTags: false)
        func row(_ members: [EndgameMember]) -> PaperRow {
            PaperRow(
                index: i, row: built.rows[i], height: 44, page: page, sentenceSize: 22,
                people: EndgamePeople(members: members, ground: .studio), ground: .studio,
                sentence: AnyView(EmptyView()))
        }
        XCTAssertEqual(row(room.members), row(room.members))
        XCTAssertNotEqual(row(seeded), row(room.members))
    }

    // MARK: The model built again

    /// A model built on the REST seed names nobody, and keeps it: its people are a value taken at
    /// build. Only the model built again on the welcome's roster names them.
    func test_aModelBuiltOnTheSeededRoster_namesNobody_andTheOneBuiltAgainNamesThem() {
        let writer = room.keystrokes.events[0].userId
        let early = model(seeded)
        XCTAssertNil(early.people.name(writer))
        XCTAssertTrue(early.picks.contains { $0.text.contains(Copy.analysis.unknownSolver) })

        let late = model(room.members)
        late.takeUp(from: early, at: 0)
        XCTAssertNotNil(late.people.name(writer))
        XCTAssertFalse(late.picks.contains { $0.text.contains(Copy.analysis.unknownSolver) })
    }

    /// The model built again plays on from where the old one stood on the log, and its board
    /// remembers what the old one last drew, so no keystroke flashes twice. A name's length moves
    /// the schedule (a sentence holds for as long as it takes to read), never the rows.
    func test_aModelBuiltAgain_takesUpThePlayAndTheBoardsMemory() throws {
        let early = model(seeded)
        let before = try XCTUnwrap(early.player)
        before.layout(centres: before.centres.map { $0 * 1.5 + 10 })
        before.land(on: 10)
        before.play(at: 0)
        early.memory.index = 37
        early.memory.detailStep = 4

        let late = model(room.members)
        late.takeUp(from: early, at: 3)
        let after = try XCTUnwrap(late.player)
        XCTAssertEqual(after.rows.count, before.rows.count)
        XCTAssertTrue(after.isPlaying)
        XCTAssertEqual(after.centres, before.centres)
        XCTAssertEqual(after.frame(at: 3).y, before.frame(at: 3).y, accuracy: 1e-6)
        XCTAssertEqual(after.frame(at: 3).ink, before.frame(at: 3).ink)
        XCTAssertEqual(late.memory.index, 37)
        XCTAssertEqual(late.memory.detailStep, 4)
    }

    /// At rest on a row, the model built again rests on the same row.
    func test_aModelBuiltAgain_atRest_staysOnItsRow() throws {
        let early = model(seeded)
        try XCTUnwrap(early.player).land(on: 12)
        let late = model(room.members)
        late.takeUp(from: early, at: 0)
        XCTAssertEqual(try XCTUnwrap(late.player).frame(at: 0).lit, 12)
    }
}
