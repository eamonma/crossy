import CrossyDesign
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The titles reveal after the last square (design/post-game/ENDGAME.md section 5.9): Anvil and Glaze.
// One title is a delayed reveal: its name lands big (a drop, a slight overshoot, the board flinches
// once), holds at least a second, and settles into the band in at most 600 ms as the deed's squares
// lift as bisque porcelain in replay order; a neutral beat; then the name, when the squares glaze in
// the person's colour and drop back flush within 0.6 s. No colour anywhere before the name. Solo flips
// it: the line, the beat, then the title, big. Every title gets the same steps (ENDGAME-SURFACE.md
// rule 19), in the server's order. Then the closing line. Reduce Motion: no drop, lift or flinch.

final class EndgameTitlesRevealTests: XCTestCase {
    private typealias R = EndgameTitlesReveal

    private static let members = ["u1", "u2", "u3", "u4", "u5"]

    private func said(
        _ kind: String, _ userIds: [String], cells: [Int], name: String = "The sprinter",
        line: String = "For rattling off 14 squares in 28 seconds."
    ) -> EndgameTitleSaid {
        EndgameTitleSaid(
            title: EndgameTitle(
                kind: kind, userIds: userIds, atSeconds: 10, cells: cells,
                name: EndgameSentence(key: "\(kind).name", args: [:]),
                line: EndgameSentence(key: "\(kind).line", args: [:])),
            name: name, line: line)
    }

    /// A five-person daily's reveal: a feat, a pair, the room's moment, and the closer last.
    private var daily: [EndgameTitleSaid] {
        [
            said("sprinter", ["u1"], cells: [0, 1, 2, 3]),
            said("seesaw", ["u2", "u3"], cells: [20, 21, 22], name: "The seesaw", line: "For taking turns on 37 Down, back and forth four times."),
            said("rush-hour", [], cells: [40, 41], name: "The rush hour", line: "In one minute, four of us filled in 43 squares."),
            said("closer", ["u4"], cells: [60], name: "The closer", line: "For getting the very last square, in 14 Across. That square held out for two minutes."),
        ]
    }

    private func group(_ beat: Double = R.Timing.beat) -> R.Sequence {
        R.sequence(daily, cast: Self.members, solo: false, beat: beat)
    }

    private func reveals(_ seq: R.Sequence) -> [R.Card] { seq.cards.filter { $0.kind == .reveal } }

    private func times(_ from: Double, _ to: Double, by step: Double = 0.02) -> [Double] {
        stride(from: from, to: to, by: step).map { $0 }
    }

    // MARK: - The sequence

    func test_INV19_everyTitleGetsTheSameStepsInTheServersOrder_theRarestLast() {
        let seq = group()
        XCTAssertEqual(reveals(seq).map(\.title), ["The sprinter", "The seesaw", "The rush hour", "The closer"])
        for card in reveals(seq) {
            XCTAssertEqual(card.steps.map(\.step), [.title, .deed, .beat, .name])
            XCTAssertEqual(card.step(.beat)!.end - card.step(.beat)!.start, R.Timing.beat, accuracy: 1e-6)
            XCTAssertEqual(card.step(.name)!.end - card.step(.name)!.start, R.Timing.name, accuracy: 1e-6)
            XCTAssertEqual(
                card.step(.title)!.end - card.step(.title)!.start, R.readFor(card.title), accuracy: 1e-6)
            XCTAssertEqual(
                card.step(.deed)!.end - card.step(.deed)!.start, R.readFor(card.deed), accuracy: 1e-6)
        }
        XCTAssertEqual(seq.cards.first?.start ?? 0, R.Timing.first, accuracy: 1e-6)
        for (a, b) in zip(seq.cards, seq.cards.dropFirst()) {
            XCTAssertEqual(b.start - a.end, R.Timing.gap, accuracy: 1e-6)
        }
    }

    func test_upToFiveTitlesThenTheClosingLineNamingEveryone() {
        let seq = group()
        XCTAssertEqual(seq.cards.count, 5)
        let closing = seq.cards.last!
        XCTAssertEqual(closing.kind, .closing)
        XCTAssertEqual(closing.title, EndgameTitlesReveal.closingLine(solo: false))
        XCTAssertEqual(closing.title, "We solved the puzzle.")
        XCTAssertEqual(closing.userIds, Self.members)
        XCTAssertGreaterThan(seq.restAt, closing.end - 1e-9)
    }

    func test_playedAgainTheBeatIsShorter() {
        XCTAssertEqual(R.Scene.again.beat, R.Timing.againBeat)
        XCTAssertLessThan(R.Timing.againBeat, R.Timing.beat)
        let seq = group(R.Scene.again.beat)
        for card in reveals(seq) {
            XCTAssertEqual(card.step(.beat)!.end - card.step(.beat)!.start, 0.4, accuracy: 1e-6)
        }
    }

    func test_soloFlipsIt_theLineThenTheTitle_andClosesOnItsOwnLine() {
        let seq = R.sequence([said("sprinter", ["u1"], cells: [0, 1])], cast: ["u1"], solo: true, beat: 1)
        XCTAssertEqual(seq.cards[0].steps.map(\.step), [.deed, .beat, .title])
        XCTAssertEqual(seq.cards.last?.title, "You solved the puzzle.")
        XCTAssertNil(R.settleAt(seq.cards[0], solo: true), "alone the title stays big")
    }

    func test_theSceneFollowsTheRoom() {
        XCTAssertEqual(R.scene(live: true, tv: true, solo: false), .tv)
        XCTAssertEqual(R.scene(live: true, tv: false, solo: false), .remote)
        XCTAssertEqual(R.scene(live: true, tv: false, solo: true), .solo)
        XCTAssertTrue(R.Scene.tv.quiet)
        XCTAssertFalse(R.Scene.remote.quiet)
        XCTAssertFalse(R.Scene.again.quiet)
        XCTAssertFalse(R.Scene.solo.quiet)
    }

    // MARK: - The quiet phone hides the colours (ENDGAME.md ruling 50)

    func test_ruling50_theQuietPhonesBoardIsPlainUntilItsRevealIsOver() {
        XCTAssertTrue(R.plainBoard(scene: .tv, atRest: false), "while the TV says the names")
        XCTAssertFalse(R.plainBoard(scene: .tv, atRest: true), "the colours come back at rest")
        for scene in [R.Scene.remote, .again, .solo] {
            XCTAssertFalse(R.plainBoard(scene: scene, atRest: false), "a stage covers the board itself")
        }
        XCTAssertFalse(R.plainBoard(scene: nil, atRest: false), "no reveal: the board as it was")
    }

    func test_ruling50_aPlainBoardKeepsItsLettersAndShowsNoOnesColour() {
        let ada = RGBColor(0xE5_484D)
        let shown: [StagePaint?] = [
            StagePaint(value: "A", wash: ada, ring: nil), nil, StagePaint(value: "B", wash: nil, ring: ada),
        ]
        let snapshot = StageSnapshot(
            shown: shown, previous: shown, changedAt: [0, 0, 0], flashes: [0: (color: ada, at: 1)],
            lit: [0], litBefore: [], litChangedAt: 0, strong: false, dots: [2], now: 1)
        let plain = snapshot.plain
        XCTAssertEqual(plain.shown, [StagePaint(value: "A", wash: nil, ring: nil), nil, StagePaint(value: "B", wash: nil, ring: nil)])
        XCTAssertEqual(plain.previous, plain.shown)
        XCTAssertTrue(plain.flashes.isEmpty)
        XCTAssertEqual(plain.lit, [0])
        XCTAssertEqual(plain.dots, [2])
    }

    // MARK: - The quiet phone keeps everything plain (ENDGAME.md ruling 52)

    func test_ruling52_thePlainLogKeepsEveryNameAndDrawsEveryoneInTheNumberInk() {
        let members = [
            EndgameMember(userId: "u1", name: "Ada", wireColor: "#E5484D"),
            EndgameMember(userId: "u2", name: "Bo", wireColor: "#3E63DD"),
        ]
        for ground in [GridGround.studio, .observatory] {
            let people = EndgamePeople(members: members, ground: ground)
            let plain = people.plain
            XCTAssertEqual(plain.name("u1"), "Ada")
            XCTAssertEqual(plain.name("u2"), "Bo")
            for id in ["u1", "u2", "someone-gone"] {
                XCTAssertEqual(plain.color(id), ground.tokens.number, "\(ground): no one's colour")
            }
            XCTAssertNotEqual(people.color("u1"), ground.tokens.number, "the people it came from keep theirs")
            XCTAssertNotEqual(plain, people, "a plain log draws again")
            XCTAssertEqual(plain, people.plain)
        }
    }

    func test_aLiveRevealLandsItsFirstTitleWhenTheTVDoes_unlessTheBoardIsLate() {
        // Ready in time: the first title lands AFTER_FINISH after the last square, as the party TV's.
        let finish = 1000.0
        let origin = R.origin(liveFinish: finish, readyAt: finish + 2, seq: group())!
        XCTAssertEqual(origin + R.Timing.first, finish + R.Timing.afterFinish, accuracy: 1e-9)
        // Late: it starts from its lead when the board is free.
        XCTAssertEqual(R.origin(liveFinish: finish, readyAt: finish + 30, seq: group()), finish + 30)
        // Played again: from the lead, as asked.
        XCTAssertEqual(R.origin(liveFinish: nil, readyAt: 50, seq: group()), 50)
    }

    // MARK: - The ceremony at the finish (owner ruling 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21)

    func test_aRoomOpenedAfterwardsPlaysNothingByItself() {
        for tv in [false, true] {
            for solo in [false, true] {
                XCTAssertNil(R.scene(live: false, tv: tv, solo: solo))
            }
        }
        XCTAssertTrue(R.plays(titles: daily, live: true, opening: .room))
        XCTAssertFalse(R.plays(titles: daily, live: false, opening: .room), "opened afterwards")
        XCTAssertFalse(R.plays(titles: daily, live: false, opening: nil))
    }

    func test_theFinishsCeremonyCannotBeSteppedOutOf_onAStageAQuietPhoneOrAlone() {
        for scene in [R.Scene.tv, .remote, .solo] {
            XCTAssertTrue(scene.ceremony, "\(scene)")
        }
        XCTAssertFalse(R.Scene.again.ceremony, "Play again is a person rewatching")
    }

    func test_theCeremonyHoldsTheRoomUntilItHasSteppedAway() {
        XCTAssertTrue(R.holdsRoom(scene: .remote))
        XCTAssertTrue(R.holdsRoom(scene: .tv), "the quiet phone just the same")
        XCTAssertTrue(R.holdsRoom(scene: .solo))
        XCTAssertFalse(R.holdsRoom(scene: .again))
        XCTAssertFalse(R.holdsRoom(scene: nil), "no reveal, or it has stepped away")
    }

    func test_aPhoneThatCatchesUpOnceTheCeremonyIsOverNeverStartsIt() {
        let seq = group()
        let finish = 1000.0
        let scheduled = finish + R.Timing.afterFinish - R.Timing.first
        let end = seq.restAt + R.Timing.toRest
        XCTAssertNotNil(R.origin(liveFinish: finish, readyAt: scheduled + end - 1, seq: seq))
        XCTAssertNil(R.origin(liveFinish: finish, readyAt: scheduled + end + 0.001, seq: seq))
        XCTAssertNil(R.origin(liveFinish: finish, readyAt: finish + 3600, seq: seq))
    }

    func test_aPhoneThatCaughtUpWithTheFinishRunsFromTheServersFinish() {
        let at = "2026-12-19T10:00:00.000Z"
        let server = AmbientClock.parse(at)!.timeIntervalSinceReferenceDate
        XCTAssertEqual(R.finishClock(firedAt: 5, heardLive: false, completedAt: at), server)
        XCTAssertEqual(R.finishClock(firedAt: 5, heardLive: true, completedAt: at), 5, "it heard it land")
        XCTAssertEqual(R.finishClock(firedAt: 5, heardLive: false, completedAt: nil), 5)
        XCTAssertEqual(R.finishClock(firedAt: 5, heardLive: false, completedAt: "not a time"), 5)
        XCTAssertNil(R.finishClock(firedAt: nil, heardLive: false, completedAt: at), "never live here")
    }

    func test_nextMovesTheClockToTheNextStepThenTheNextCardThenTheRest() {
        let seq = group()
        let first = seq.cards[0]
        XCTAssertEqual(R.next(seq, after: 0), first.start)
        XCTAssertEqual(R.next(seq, after: first.start), first.step(.deed)!.start)
        XCTAssertEqual(R.next(seq, after: first.step(.name)!.start), seq.cards[1].start)
        XCTAssertEqual(R.next(seq, after: seq.cards.last!.start), seq.restAt)
        XCTAssertEqual(R.next(seq, after: seq.restAt + 3), seq.restAt + 3)
        XCTAssertEqual(R.position(seq, at: seq.restAt).phase, .rest)
    }

    // MARK: - The anvil

    func test_theTitleLandsBig_holdsAtLeastASecond_andSettlesWithTheDeedInBudget() {
        let seq = group()
        for card in reveals(seq) {
            let title = card.step(.title)!
            let titleAt = title.start - card.start
            let settle = R.settleAt(card, solo: false)!
            XCTAssertEqual(settle, card.step(.deed)!.start - card.start, accuracy: 1e-9)
            XCTAssertGreaterThanOrEqual(settle - titleAt - R.stillAt, 1.0, "it holds still a second")
            XCTAssertLessThanOrEqual(R.settleFor, R.settleBudget)
            XCTAssertLessThanOrEqual(R.settleBudget, 0.6)
            let held = R.pose(since: settle - 0.01, titleAt: titleAt, settle: settle, reduced: false)
            XCTAssertEqual(held.big, 1)
            XCTAssertEqual(held.drop, 0, accuracy: 1e-9)
            let done = R.pose(since: settle + R.settleBudget, titleAt: titleAt, settle: settle, reduced: false)
            XCTAssertEqual(done, .band)
            let mid = R.pose(since: settle + R.settleFor / 2, titleAt: titleAt, settle: settle, reduced: false)
            XCTAssertTrue(mid.big > 0 && mid.big < 1)
        }
    }

    func test_theTitleDropsFromAboveOvershootsSlightlyAndTheBoardFlinchesOnce() {
        let poses = times(0, 1.2, by: 0.005).map { R.pose(since: $0, titleAt: 0, settle: 5, reduced: false) }
        XCTAssertLessThan(poses[0].drop, -0.5, "it starts above the screen")
        let over = poses.map(\.drop).max()!
        XCTAssertGreaterThan(over, 0, "it overshoots the floor")
        XCTAssertLessThan(over, 0.03, "slightly")
        let flinching = poses.map { $0.flinch > 1e-6 }
        let starts = zip(flinching, flinching.dropFirst()).filter { !$0 && $1 }.count
        XCTAssertEqual(starts, 1, "the board flinches once")
        XCTAssertEqual(poses.last!.drop, 0, accuracy: 1e-9)
        XCTAssertEqual(poses.last!.flinch, 0, accuracy: 1e-9)
    }

    func test_reduceMotionHasNoDropOvershootOrFlinch_aCrossfadeToTheBand() {
        for s in times(-0.5, 8) {
            let p = R.pose(since: s, titleAt: 0, settle: 3, reduced: true)
            XCTAssertEqual(p.drop, 0)
            XCTAssertEqual(p.flinch, 0)
            XCTAssertEqual(p.sx, 1)
            XCTAssertEqual(p.sy, 1)
        }
        XCTAssertEqual(R.pose(since: 1, titleAt: 0, settle: 3, reduced: true).cross, 0, "big, still")
        let mid = R.pose(since: 3 + R.crossfade / 2, titleAt: 0, settle: 3, reduced: true).cross
        XCTAssertTrue(mid > 0 && mid < 1, "it crossfades into the band")
        XCTAssertEqual(R.pose(since: 3 + R.crossfade, titleAt: 0, settle: 3, reduced: true).cross, 1)
    }

    // MARK: - No colour before the name

    func test_noColourAnywhereBeforeTheName_onTheTilesTheScreenOrTheNames() {
        for reduced in [false, true] {
            for scene in [R.Scene.remote, .tv, .again] {
                let seq = group(scene.beat)
                for card in reveals(seq) {
                    let landing = card.step(.name)!.start
                    for t in times(card.start, landing) {
                        let pos = R.position(seq, at: t)
                        for tile in R.tiles(seq: seq, pos: pos, t: t, reduced: reduced) {
                            XCTAssertEqual(tile.glaze, 0, "\(card.title!) at \(t)")
                            XCTAssertEqual(tile.who, [], "\(card.title!) at \(t)")
                        }
                        for owner in Self.members {
                            XCTAssertFalse(
                                R.view(scene, seq: seq, t: t, owner: owner).mine, "\(owner) at \(t)")
                        }
                        if pos.card == card {
                            XCTAssertEqual(R.lines(seq: seq, pos: pos, t: t, reduced: reduced).name, 0, "\(t)")
                        }
                    }
                }
            }
        }
    }

    func test_atTheNameTheSquaresGlazeInThePersonsColourAndDropFlushWithin600ms() {
        let seq = group()
        let card = reveals(seq)[0]
        let landing = card.step(.name)!.start
        let lifted = R.tiles(seq: seq, pos: R.position(seq, at: landing - 0.01), t: landing - 0.01, reduced: false)
        XCTAssertEqual(lifted.map(\.cell), card.cells, "the deed's squares, in replay order")
        XCTAssertTrue(lifted.allSatisfy { $0.lift > 0.9 }, "up through the beat")
        let t = landing + R.dropBudget
        let flush = R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false)
        XCTAssertTrue(flush.allSatisfy { $0.lift == 0 && $0.glaze == 1 && $0.who == ["u1"] })
        XCTAssertLessThanOrEqual(R.dropBudget, 0.6)
    }

    func test_theLiftRunsInTheReplaysOrderWithTheDeed() {
        let seq = group()
        let card = reveals(seq)[0]
        let deed = card.step(.deed)!.start
        XCTAssertEqual(R.tiles(seq: seq, pos: R.position(seq, at: deed - 0.01), t: deed - 0.01, reduced: false), [])
        let t = deed + 0.15
        let up = R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false)
        XCTAssertEqual(up.map(\.cell), [0, 1, 2, 3])
        XCTAssertTrue(zip(up, up.dropFirst()).allSatisfy { $0.lift >= $1.lift }, "first up first")
    }

    func test_aSharedTitleGlazesInEqualDiagonalBandsOfEveryPersonsColour() {
        let seq = group()
        let card = reveals(seq)[1]
        let t = card.step(.name)!.start + 0.6
        let tiles = R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false)
        XCTAssertTrue(tiles.allSatisfy { $0.who == ["u2", "u3"] })
        XCTAssertEqual(R.bands(2), [R.Band(from: 0, to: 0.5), R.Band(from: 0.5, to: 1)])
        XCTAssertEqual(R.bands(3).map { $0.to - $0.from }.count, 3)
    }

    func test_theRoomsMomentBuzzesNobody_washesNoScreen_glazesNoOne_andTheWholeCastStands() {
        let seq = group()
        let room = reveals(seq)[2]
        XCTAssertEqual(R.named(room, cast: Self.members), Self.members)
        for t in times(room.start, room.end) {
            for owner in Self.members {
                let v = R.view(.remote, seq: seq, t: t, owner: owner)
                XCTAssertFalse(v.buzz)
                XCTAssertFalse(v.mine)
            }
            for tile in R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false) {
                XCTAssertEqual(tile.who, [])
            }
        }
    }

    func test_theBuzzIsPrivateInTheBeat_withATVOrTogether_neverAgainOrAlone() {
        let seq = group()
        let card = reveals(seq)[0]
        let beat = card.step(.beat)!
        let t = (beat.start + beat.end) / 2
        XCTAssertTrue(R.view(.remote, seq: seq, t: t, owner: "u1").buzz)
        XCTAssertTrue(R.view(.tv, seq: seq, t: t, owner: "u1").buzz)
        XCTAssertFalse(R.view(.remote, seq: seq, t: t, owner: "u2").buzz, "only theirs")
        XCTAssertFalse(R.view(.again, seq: seq, t: t, owner: "u1").buzz)
        XCTAssertFalse(R.view(.remote, seq: seq, t: card.step(.deed)!.start + 0.1, owner: "u1").buzz)
        let name = card.step(.name)!.start + 0.2
        XCTAssertTrue(R.view(.remote, seq: seq, t: name, owner: "u1").mine, "their colour at their name")
        XCTAssertTrue(R.view(.tv, seq: seq, t: name, owner: "u1").mine)
        XCTAssertFalse(R.view(.remote, seq: seq, t: name, owner: "u2").mine)
    }

    func test_reduceMotionNeverLiftsTurnsOrDrops_theSquaresCrossfadeBisqueThenGlaze() {
        let seq = group()
        for t in times(0, seq.restAt + 1, by: 0.05) {
            for tile in R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: true) {
                XCTAssertEqual(tile.lift, 0)
                XCTAssertEqual(tile.turn, 0)
            }
        }
        let card = reveals(seq)[0]
        let beat = card.step(.beat)!.start + 0.1
        let bisque = R.tiles(seq: seq, pos: R.position(seq, at: beat), t: beat, reduced: true)
        XCTAssertTrue(bisque.allSatisfy { $0.opacity == 1 && $0.glaze == 0 })
        let after = card.step(.name)!.start + 0.5
        XCTAssertTrue(
            R.tiles(seq: seq, pos: R.position(seq, at: after), t: after, reduced: true).allSatisfy { $0.glaze == 1 })
    }

    // MARK: - At rest

    func test_atRestExactlyTheEarnedSquaresStayGlazed_aSquareEarnedTwiceInTheGlazeItTookLast() {
        let titles = [
            said("sprinter", ["u1"], cells: [0, 1, 2]),
            said("seesaw", ["u2", "u3"], cells: [2, 5]),
            said("rush-hour", [], cells: [9]),
        ]
        let rest = R.resting(titles)
        XCTAssertEqual(rest.map(\.cell), [0, 1, 2, 5])
        XCTAssertEqual(rest.first { $0.cell == 2 }?.who, ["u2", "u3"])
        XCTAssertEqual(rest.first { $0.cell == 0 }?.who, ["u1"])
        XCTAssertNil(rest.first { $0.cell == 9 }, "no bisque at rest: the room's moment rests no tile")
        XCTAssertTrue(rest.allSatisfy { $0.lift == 0 && $0.glaze == 1 && $0.opacity == 1 })
        let seq = R.sequence(titles, cast: Self.members, solo: false, beat: 1)
        let pos = R.position(seq, at: seq.restAt + 2)
        XCTAssertEqual(R.tiles(seq: seq, pos: pos, t: seq.restAt + 2, reduced: false), rest)
    }

    func test_theFullHouseLiftsEachPersonsFirstSquare_inBisque_andRestsNoTile() {
        // Each person's first square, in the order they got in (vectors/endgame/titles/detect.json).
        let firsts = [7, 0, 20, 13, 24, 2]
        let titles = [
            said(
                "full-house", [], cells: firsts, name: "The whole gang",
                line: "All six of us got a square on the board.")
        ]
        let seq = R.sequence(titles, cast: Self.members, solo: false, beat: 1)
        let card = reveals(seq)[0]
        let beat = card.step(.beat)!
        let t = (beat.start + beat.end) / 2
        let up = R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false)
        XCTAssertEqual(up.map(\.cell), firsts)
        XCTAssertTrue(up.allSatisfy { $0.lift == 1 && $0.who.isEmpty })
        XCTAssertEqual(R.resting(titles), [], "no bisque at rest: the room's moment rests no tile")
    }

    func test_theRoomsMomentsLiftTheirSquares_inBisque_andRestNoTile() {
        // vectors/endgame/titles/detect.json: each sitting's first, the longest sitting's first and
        // last, the wrong squares when the check was voted down, the run's first and last.
        let four: [(String, [Int])] = [
            ("slow-cooker", [0, 6, 12, 18]), ("slow-burn", [5, 24]), ("veto", [3, 11]),
            ("blitz", [70, 100]),
        ]
        for (kind, cells) in four {
            let titles = [said(kind, [], cells: cells, name: "The \(kind)", line: "A line.")]
            let seq = R.sequence(titles, cast: Self.members, solo: false, beat: 1)
            let card = reveals(seq)[0]
            let beat = card.step(.beat)!
            let t = (beat.start + beat.end) / 2
            let up = R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false)
            XCTAssertEqual(up.map(\.cell), cells, kind)
            XCTAssertTrue(up.allSatisfy { $0.lift == 1 && $0.who.isEmpty }, kind)
            XCTAssertEqual(R.resting(titles), [], kind)
        }
    }

    func test_noBisqueAtRest_theRoomsMomentTakesNoPersonsGlazeAway() {
        let titles = [
            said("sprinter", ["u1"], cells: [3, 4]),
            said("rush-hour", [], cells: [4, 5]),
        ]
        let rest = R.resting(titles)
        XCTAssertEqual(rest.map(\.cell), [3, 4])
        XCTAssertEqual(rest.first { $0.cell == 4 }?.who, ["u1"])
        XCTAssertTrue(rest.allSatisfy { !$0.who.isEmpty })
        let seq = R.sequence(titles, cast: Self.members, solo: false, beat: 1)
        let t = seq.restAt + 2
        XCTAssertEqual(R.tiles(seq: seq, pos: R.position(seq, at: t), t: t, reduced: false), rest)
    }

    // MARK: - Watching them again (ENDGAME.md 5.9)

    func test_playingThemAgainStagesTheSameRevealFromTheTop_quickToTheName_withNoBuzz_skippable() {
        XCTAssertEqual(R.againScene, .again)
        XCTAssertFalse(R.againScene.quiet, "staged here, whatever else is in the room")
        XCTAssertFalse(R.againScene.buzz)
        XCTAssertFalse(R.againScene.ceremony, "a tap steps it on")
        XCTAssertEqual(EndgameCommand.scripted("titles"), .playTitles)
    }

    private func credits(_ titles: [EndgameTitleSaid], running: Bool) -> R.Credits? {
        R.credits(
            titles, running: running, name: { $0.uppercased() },
            color: { _ in RGBColor(0xE5_484D) })
    }

    func test_theTitlesAtRest_eachAsItPlayed_itsNameLineAndWho_theRoomsMomentNamingNobody() {
        let c = credits(daily, running: false)!
        XCTAssertEqual(c.rows.map(\.name), daily.map(\.name))
        XCTAssertEqual(c.rows.map(\.line), daily.map(\.line))
        XCTAssertEqual(c.rows[1].people.map(\.name), ["U2", "U3"])
        XCTAssertEqual(c.rows[1].people.map(\.id), ["u2", "u3"])
        XCTAssertEqual(c.rows[2].people, [], "the room's moment names nobody")
    }

    func test_atALiveFinishTheListKeepsTheTitlesBackUntilTheCeremonyIsDecided_ruling52() {
        XCTAssertTrue(R.waiting(live: true, decided: false), "the bloom plays, the reveal is still to come")
        XCTAssertFalse(R.waiting(live: true, decided: true))
        XCTAssertFalse(R.waiting(live: false, decided: false), "opened afterwards: nothing is coming")
    }

    func test_theTitlesRestInTheListWheneverTheRevealIsNotPlaying() {
        XCTAssertEqual(credits(daily, running: false)?.rows.count, daily.count)
        XCTAssertNil(credits(daily, running: true), "not while it plays")
        XCTAssertNil(credits([], running: false), "a room with no titles: no section, no control")
    }

    // MARK: - No titles

    func test_noTitles_theEndgameIsAsItWas_noRevealAndNoTiles() {
        XCTAssertFalse(R.plays(titles: [], live: true, opening: .room))
        XCTAssertEqual(R.resting([]), [])
        XCTAssertFalse(R.plays(titles: daily, live: true, opening: .replay), "Watch replay asked for the replay")
    }

    // MARK: - Sound

    func test_soundStaysSilent_theCuePointsAreKeptInOrder() {
        let seq = group()
        let cues = R.cues(seq)
        let card = reveals(seq)[0]
        let landing = card.step(.name)!.start
        XCTAssertEqual(cues.first { $0.kind == .impact }?.at ?? -1, card.step(.title)!.start + R.impact, accuracy: 1e-9)
        XCTAssertEqual(cues.first { $0.kind == .rise }?.at ?? -1, landing - R.swell, accuracy: 1e-9)
        XCTAssertEqual(cues.first { $0.kind == .land }?.at ?? -1, landing, accuracy: 1e-9)
        XCTAssertGreaterThan(cues.first { $0.kind == .click }?.at ?? -1, landing)
        XCTAssertEqual(cues.last?.kind, .close)
        XCTAssertEqual(cues.last?.at ?? -1, seq.cards.last!.start, accuracy: 1e-9)
        XCTAssertEqual(cues.map(\.at), cues.map(\.at).sorted())
    }

    // MARK: - The demo's rooms

    func test_theFixtureFiveRoomCarriesAFullReveal_saidThroughTheRealReader() {
        let five = EndgameFixtures.room("five")
        XCTAssertEqual(five.key, "five")
        XCTAssertEqual(five.members.count, 5)
        let said = EndgameTitleWords.said(five.titles)
        XCTAssertEqual(said.map(\.title.kind), ["sprinter", "potluck", "rush-hour", "closer"])
        XCTAssertEqual(said[0].title.userIds, [five.members[0].userId], "the demo phone's owner")
        XCTAssertEqual(said[2].title.userIds, [], "the room's moment names nobody")
        let solo = EndgameTitleWords.said(EndgameFixtures.room("solo").titles)
        XCTAssertEqual(solo.map(\.title.kind), ["sprinter", "slow-burn"])
        XCTAssertEqual(EndgameFixtures.room("seven").titles, [], "a room without titles")
    }
}
