// When a room's finish is heard (design/post-game/ENDGAME.md section 5.11): once, for a finish seen live with the
// app in front of somebody, and never with a TV in the room.

import CrossyFinishSound
import CrossyParty
import CrossyProtocol
import CrossyStage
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
        /// Whether it can be heard.
        var sounds = true
        func make(_ show: StageShow) { told.append("make") }
        func play(_ show: StageShow, from: TimeInterval, began: @escaping @MainActor @Sendable () -> Void) {
            told.append("show")
            if sounds { MainActor.assumeIsolated(began) }
        }
        func end(rings: Bool) { told.append(rings ? "rings" : "hushed") }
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

    // MARK: - A show

    /// Its first sound is a second in, and it comes home after four.
    private let show: StageShow = {
        var bell = StageEvent(at: 1, takes: 0)
        bell.sound = .bell
        return StageShow(props: [], events: [bell], home: 3.1, still: 1)
    }()
    private func plays(_ seconds: Double, again: Bool = false, finishedAt: Double = 60) {
        let began = (noon + 100).timeIntervalSinceReferenceDate
        sound.showComes(show)
        sound.showBegins(show, at: began, again: again, finishedAt: noon + finishedAt)
        sound.showEnds(at: noon + 100 + seconds)
    }

    func test_aShowThatIsHeardTakesTheFinishsPlace_andItsChordRingsOn() {
        solving()
        sound.stands(isOn: true, isSolving: true, isNear: true)
        sound.stands(isOn: true, isSolving: false, isNear: true)
        plays(show.length / 1000 + 0.01)
        finish()
        XCTAssertEqual(player.told, ["ready", "wake", "make", "show", "rings", "rest"])
    }

    func test_aShowThatIsSkippedIsGoneInABreath_andStillTheFinishHasNoPiece() {
        solving()
        plays(2)
        finish()
        XCTAssertEqual(player.told, ["ready", "make", "show", "hushed"])
    }

    func test_oneThatIsNotHeardLeavesTheFinishItsPiece() {
        solving()
        // Skipped before its first sound.
        plays(0.5)
        finish()
        XCTAssertEqual(player.told.suffix(2), ["hushed", "play"])

        player.told = []
        player.sounds = false
        sound = FinishSound(player: player)
        solving()
        plays(show.length / 1000 + 0.01)
        finish()
        XCTAssertEqual(player.told.suffix(2), ["hushed", "play"])
    }

    func test_aShowIsSilentWithTheSwitchOff_withATV_andForWhoeverDidNotSeeTheFinish() {
        solving(on: false)
        plays(2)
        XCTAssertFalse(player.told.contains("show"))

        sound = FinishSound(player: player)
        solving()
        sound.hear(.snapshot(playback: nil, screens: 1))
        plays(2)
        XCTAssertFalse(player.told.contains("make") || player.told.contains("show"))

        sound = FinishSound(player: player)
        solving()
        sound.goes()
        sound.comes(at: noon + 90)
        plays(2)
        XCTAssertFalse(player.told.contains("show"), "finished before the app came back")
    }

    /// As on the website.
    func test_aShowAskedForAgainIsHeardAgain() {
        sound.stands(isOn: true, isSolving: false)
        sound.comes(at: noon)
        plays(show.length / 1000 + 0.01, again: true)
        plays(2, again: true)
        XCTAssertEqual(player.told, ["make", "show", "rings", "make", "show", "hushed"])
    }

    func test_leavingEndsAShow() {
        solving()
        sound.showBegins(show, at: Date().timeIntervalSinceReferenceDate, again: false, finishedAt: nil)
        sound.goes()
        XCTAssertEqual(player.told, ["ready", "show", "hushed", "stop"])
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
