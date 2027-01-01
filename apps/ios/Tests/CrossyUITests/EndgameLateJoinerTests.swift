import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// A person who joined after the room was solved has the picks and not the keystrokes
// (ENDGAME-SURFACE.md section 1): the list on the finished board, with no play and no word view.
// Who solved each square is not the keystrokes, though: the analysis bundle carries the
// first-correct owners to every member (PROTOCOL.md section 12), and the share card and the public
// share page draw them. So the finished board wears its solvers' colours here too, and only the
// replay stays with the people who were in the room. A line at the foot of the list says so.

@MainActor
final class EndgameLateJoinerTests: XCTestCase {
    private let room = EndgameFixtures.room("seven")

    /// The first-correct owners as the analysis bundle sends them.
    private var owners: [Int: String] {
        var out: [Int: String] = [:]
        for e in room.keystrokes.events where e.first && out[e.cell] == nil { out[e.cell] = e.userId }
        return out
    }

    private var people: EndgamePeople { EndgamePeople(members: room.members, ground: .studio) }

    private func lateModel(owners: [Int: String]) -> EndgameModel {
        EndgameModel(
            data: .list(room.picks), puzzle: room.puzzle, words: room.words, people: people,
            letters: room.letters, owners: owners)
    }

    /// The late joiner's finished board: every placed square in its solver's colour, as the board
    /// of someone who was in the room stands at the end of its play.
    func test_aLateJoinersFinishedBoard_wearsTheSolversColours() {
        let late = lateModel(owners: owners)
        let present = EndgameModel(
            data: .play(room.keystrokes, room.picks), puzzle: room.puzzle, words: room.words,
            people: people, letters: room.letters)
        let board = late.board(atIndex: 0)
        XCTAssertEqual(board.count, room.puzzle.cellCount)
        for cell in 0..<room.puzzle.cellCount {
            guard let owner = owners[cell] else { continue }
            XCTAssertEqual(board[cell]?.wash, people.color(owner), "square \(cell)")
            XCTAssertEqual(board[cell]?.value, room.letters[cell], "square \(cell)")
        }
        XCTAssertEqual(late.finishedPaints, present.finishedPaints)
        XCTAssertEqual(late.owners, present.owners)
    }

    /// Before the analysis lands there is nothing to tint with: the letters stand in ink.
    func test_withoutTheOwners_theBoardIsTheLettersInInk() {
        let late = lateModel(owners: [:])
        for (cell, letter) in room.letters {
            XCTAssertEqual(late.board(atIndex: 0)[cell], StagePaint(value: letter, wash: nil, ring: nil, isLast: true))
        }
    }

    /// The owners landing builds the endgame again, so the colours arrive with them.
    func test_theOwnersLanding_isANewBuild() {
        let before = EndgameBuild(data: .list(room.picks), members: room.members, ground: .studio)
        let after = EndgameBuild(
            data: .list(room.picks), members: room.members, ground: .studio, owners: owners)
        XCTAssertNotEqual(before, after)
    }

    /// The list says why there is no replay, once, at its foot, in the catalog's words. Someone
    /// who was in the room has the replay and reads no such line.
    func test_theLateJoinersList_saysTheReplayIsForThoseInTheRoom() {
        XCTAssertEqual(lateModel(owners: owners).list.foot, Copy.endgame.moments.replayKept)
        XCTAssertFalse(Copy.endgame.moments.replayKept.isEmpty)
        let present = EndgameModel(
            data: .play(room.keystrokes, room.picks), puzzle: room.puzzle, words: room.words,
            people: people, letters: room.letters)
        XCTAssertNil(present.list.foot)
    }
}
