// When a room's finish is heard (design/post-game/ENDGAME.md section 5.11): once, for a finish seen live with the
// app in front of somebody, and never with a TV in the room.

import CrossyFinishSound
import CrossyParty
import XCTest

@testable import CrossyUI

@MainActor
final class FinishSoundTests: XCTestCase {
    private final class Player: FinishPlaying {
        var told: [String] = []
        var grid: FinishGrid?
        func ready() { told.append("ready") }
        func wake() { told.append("wake") }
        func rest() { told.append("rest") }
        func play(_ puzzle: FinishGrid, loud: Float, within: Double) {
            grid = puzzle
            told.append("play")
        }
        func stop() { told.append("stop") }
    }
    private let player = Player()
    private lazy var sound = FinishSound(player: player)
    private let puzzle = GridPuzzle(rows: 5, cols: 5, blocks: [0, 24])
    private let noon = Date(timeIntervalSinceReferenceDate: 1_000_000)

    private func solving(on: Bool = true) {
        sound.stands(isOn: on, isSolving: true)
        sound.comes(at: noon)
    }
    private func finish(heardLive: Bool = true, at seconds: Double = 60) {
        sound.stands(isOn: sound.isOn, isSolving: false)
        sound.begin(puzzle, heardLive: heardLive, finishedAt: noon + seconds)
    }
    private var plays: Int { player.told.filter { $0 == "play" }.count }

    func test_aFinishSeenLiveIsHeardOnce() {
        solving()
        finish()
        finish()
        XCTAssertEqual(player.told, ["ready", "play"])
        XCTAssertEqual(player.grid, FinishGrid(cols: 5, rows: 5, blocks: [0, 24]))
    }

    func test_aFinishThatAReconnectFoundIsSilent() {
        solving()
        finish(heardLive: false)
        finish()
        XCTAssertEqual(plays, 0)
    }

    func test_withTheSwitchOffNothingIsLoadedOrPlayed() {
        solving(on: false)
        finish()
        XCTAssertFalse(player.told.contains("ready"))
        XCTAssertEqual(plays, 0)
    }

    func test_aRoomOpenedFinishedLoadsNothing() {
        sound.stands(isOn: true, isSolving: false)
        sound.comes(at: noon)
        XCTAssertEqual(player.told, [])
    }

    func test_withATVInTheRoomThePhoneIsSilent() {
        solving()
        sound.hear(.snapshot(playback: nil, screens: 1))
        finish()
        XCTAssertEqual(plays, 0)
    }

    func test_aTVThatHasGoneLeavesTheFinishToThePhone() {
        solving()
        sound.hear(.snapshot(playback: nil, screens: 1))
        sound.hear(.screens(0))
        finish()
        XCTAssertEqual(plays, 1)
    }

    func test_aFinishWhileTheAppIsAwayIsSilent_andStaysSo() {
        solving()
        sound.goes()
        finish()
        sound.comes(at: noon + 90)
        finish()
        XCTAssertEqual(plays, 0)
    }

    /// A phone that slept is told of the finish as it wakes, as if it happened then.
    func test_aFinishFromBeforeTheAppCameBackIsSilent() {
        solving()
        sound.goes()
        sound.comes(at: noon + 90)
        finish(at: 60)
        XCTAssertEqual(plays, 0)
    }

    func test_aFinishAfterTheAppCameBackIsHeard() {
        solving()
        sound.goes()
        sound.comes(at: noon + 30)
        finish(at: 60)
        XCTAssertEqual(player.told, ["ready", "stop", "ready", "play"])
    }

    /// A phone whose clock is ahead has the finish before it came in. It was never away, so it was seen.
    func test_aPhoneThatWasNeverAwayGoesByWhatItSaw() {
        solving()
        finish(at: -300)
        XCTAssertEqual(plays, 1)
    }

    func test_anEndingWithItsOwnSoundGoesFirst() {
        solving()
        sound.endingSounds()
        finish()
        XCTAssertEqual(plays, 0)
    }

    func test_leavingOrTurningTheSwitchOffEndsThePiece() {
        solving()
        finish()
        sound.goes()
        XCTAssertEqual(player.told.last, "stop")
        player.told = []
        sound.stands(isOn: false, isSolving: false)
        XCTAssertEqual(player.told, ["stop"])
    }

    func test_theSpeakerWakesWhenTheBoardIsNearlyFull_andRestsIfItIsNotAnyMore() {
        solving()
        sound.stands(isOn: true, isSolving: true, isNear: true)
        sound.stands(isOn: true, isSolving: true, isNear: true)
        XCTAssertEqual(player.told, ["ready", "wake"])
        sound.stands(isOn: true, isSolving: true, isNear: false)
        XCTAssertEqual(player.told, ["ready", "wake", "rest"])
        // An ending may play between the last letter and the finish, and it stays awake for that long.
        sound.stands(isOn: true, isSolving: true, isNear: true)
        sound.stands(isOn: true, isSolving: false, isNear: true)
        sound.begin(puzzle, heardLive: true, finishedAt: noon + 60)
        XCTAssertEqual(player.told, ["ready", "wake", "rest", "wake", "play"])
    }

    func test_comingBackToANearlyFullBoardWakesItAgain() {
        solving()
        sound.stands(isOn: true, isSolving: true, isNear: true)
        sound.goes()
        sound.comes(at: noon + 10)
        XCTAssertEqual(player.told, ["ready", "wake", "stop", "ready", "wake"])
    }

    /// The same for every puzzle. How full the board is, everybody in the room sees.
    func test_nothingIsSaidOfThePuzzleBeforeItIsFinished_INV6() {
        solving()
        XCTAssertNil(player.grid)
        XCTAssertEqual(player.told, ["ready"])
    }

    func test_aDeviceThatNeverTouchedTheSwitchHasItOn() {
        XCTAssertTrue(FinishSoundPreference.defaultValue)
    }

    /// The package's files as this app decodes them: whole, both ears, with the silence of their encoding gone.
    func test_theFilesDecode_andTheLandingIsWhereItBelongs() throws {
        let files = try XCTUnwrap(FinishSpeaker.decoded())
        XCTAssertEqual(files.rate, 44_100)
        XCTAssertEqual(files.notes.keys.sorted(), FinishNotes.all)
        let piece = FinishPiece.of(FinishGrid(cols: 5, rows: 5, blocks: []), files)
        func power(_ from: Double, _ to: Double) -> Float {
            piece.l[Int(from * files.rate)..<Int(to * files.rate)].reduce(0) { $0 + $1 * $1 }
        }
        XCTAssertGreaterThan(power(1.66, 1.70), 2 * power(1.61, 1.65))
        XCTAssertLessThan(piece.l.map(abs).max()!, 1)
    }
}
