import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// Stepping back as the room has it (apps/web/src/around/useStepBack.tsx): who takes a pinch, what brings
// the board back, and how a room opens.

@MainActor
final class AroundModelTests: XCTestCase {
    private let back = AroundBack(
        middle: CGPoint(x: 220, y: 330), size: CGSize(width: 270, height: 270), place: 51, isTight: true)

    private func model(people: [String] = ["me", "bee"]) -> (AroundModel, () -> Void, ticks: () -> Int) {
        var now = 0.0
        var ticks = 0
        // Every look at the clock is a little later, as it is under a finger.
        let model = AroundModel(
            clock: {
                now += 0.008
                return now
            }, runs: false)
        model.onSettledAway = { ticks += 1 }
        model.back = back
        model.stand(people.map { .init(id: $0, stands: .here) }, free: [])
        let settle = {
            for _ in 0..<400 {
                if !model.tick() { return }
            }
        }
        return (model, settle, { ticks })
    }

    func test_aPressStepsBackAndAPressComesBack_withOneTickAsItSettlesAway() {
        let (m, settle, ticks) = model()
        XCTAssertFalse(m.isShown)
        m.toggle()
        XCTAssertTrue(m.isOpen)
        XCTAssertEqual(ticks(), 0, "not as it leaves")
        settle()
        XCTAssertEqual(ticks(), 1)
        m.toggle()
        XCTAssertFalse(m.isOpen)
        XCTAssertTrue(m.isShown, "until the board is back")
        settle()
        XCTAssertFalse(m.isShown)
        XCTAssertEqual(ticks(), 1, "nothing as it comes back")
    }

    func test_aPinchSmallerIsTakenOnlyFromTheWholeBoard_andLargerOnlyFromAway() {
        let (m, settle, _) = model()
        XCTAssertFalse(m.takesPinch(smaller: true, fromWholeBoard: false), "a zoomed board stops at its whole self first")
        XCTAssertTrue(m.takesPinch(smaller: true, fromWholeBoard: true))
        XCTAssertFalse(m.takesPinch(smaller: false, fromWholeBoard: true), "that is a zoom")
        m.toggle()
        XCTAssertTrue(m.takesPinch(smaller: true, fromWholeBoard: true), "on its way, either")
        settle()
        XCTAssertTrue(m.takesPinch(smaller: false, fromWholeBoard: true))
        XCTAssertFalse(m.takesPinch(smaller: true, fromWholeBoard: true), "there is nothing further back")
    }

    func test_aPinchFollowsTheFingers_andLettingGoSettlesOnTheNearerSide() {
        let (m, settle, ticks) = model()
        m.hold(ratio: 0.6)
        XCTAssertTrue(m.isShown)
        m.pinch(0.98)
        XCTAssertFalse(m.isOpen)
        m.pinch(0.7)
        XCTAssertTrue(m.isOpen)
        m.release()
        settle()
        XCTAssertTrue(m.isOpen)
        XCTAssertEqual(ticks(), 1)
        m.hold(ratio: 0.6)
        m.pinch(1.5)
        m.release()
        m.release()
        settle()
        XCTAssertFalse(m.isShown)
    }

    func test_oneOfThemAtATime_andGoingBackLetsGoOfThem() {
        let (m, settle, _) = model()
        m.pick("bee")
        XCTAssertNil(m.picked, "nobody, with the board at its own size")
        m.toggle()
        settle()
        m.pick("bee")
        XCTAssertEqual(m.picked, "bee")
        m.pick("me")
        XCTAssertEqual(m.picked, "me")
        m.pick("me")
        XCTAssertNil(m.picked)
        m.pick("bee")
        m.stand([.init(id: "me", stands: .here)], free: [])
        XCTAssertNil(m.picked, "they left")
        m.pick("me")
        m.close()
        XCTAssertNil(m.picked)
    }

    /// A finished board lights whoever's part of the sentence is pressed, and a place round it is pressed
    /// with it.
    func test_whoeverIsLitOnAFinishedBoardIsTheirPlaceToo() {
        let (m, settle, _) = model()
        m.show("bee")
        XCTAssertNil(m.picked, "nobody, with the board at its own size")
        m.toggle()
        settle()
        m.show("bee")
        XCTAssertEqual(m.picked, "bee")
        m.show("somebody who has left")
        XCTAssertNil(m.picked)
        m.show("me")
        m.show("me")
        XCTAssertEqual(m.picked, "me", "said twice, still pressed")
        m.show(nil)
        XCTAssertNil(m.picked)
    }

    func test_aFinishedBoardIsSteppedBackFromOnlyAtRest_andNotUnderItsTitles() {
        func rests(_ completed: Bool = true, _ endgame: Bool = true, _ rest: Bool = true, _ titles: Bool = false) -> Bool {
            AroundFinish.rests(isCompleted: completed, showsEndgame: endgame, isAtRest: rest, titlesPlaying: titles)
        }
        XCTAssertTrue(rests())
        XCTAssertFalse(rests(false))
        XCTAssertFalse(rests(true, false), "a finished board with no endgame keeps its own ways")
        XCTAssertFalse(rests(true, true, false), "a replay, a moment or a word is on it")
        XCTAssertFalse(rests(true, true, true, true))
    }

    func test_aFinishBringsTheBoardBackAtOnce() {
        let (m, settle, _) = model()
        m.toggle()
        settle()
        m.drop()
        XCTAssertFalse(m.isOpen)
        XCTAssertFalse(m.isShown)
        XCTAssertTrue(m.motion.isAtBoard)
    }

    func test_withNoRoomThereIsNoSteppingBack_andLosingTheRoomEndsIt() {
        let (m, settle, _) = model()
        m.back = nil
        XCTAssertFalse(m.canStep)
        m.toggle()
        XCTAssertFalse(m.isShown)
        m.back = back
        m.toggle()
        settle()
        m.back = nil
        XCTAssertFalse(m.isShown)
        let (alone, _, _) = model(people: ["me"])
        XCTAssertFalse(alone.canStep, "with nobody else there is nobody to see")
    }

    // MARK: - What a finger lands on

    func test_aPressTakesThePersonOrTheColourUnderIt_orTheBoard() throws {
        let (m, settle, _) = model()
        m.toggle()
        settle()
        let picture = AroundPicture(motion: m.motion, board: back.frame, back: back)
        for one in m.standing {
            let spot = try XCTUnwrap(picture.spot(one))
            XCTAssertEqual(picture.hit(CGPoint(x: spot.x, y: spot.y), m.standing), one.id)
            XCTAssertEqual(picture.hit(CGPoint(x: spot.x + 20, y: spot.y), m.standing), one.id)
        }
        XCTAssertNil(picture.hit(back.middle, m.standing), "the board")
        XCTAssertNil(picture.hit(CGPoint(x: 5, y: 5), m.standing), "beside everybody")
    }

    // MARK: - How a room opens

    private func opens(
        live: Bool = true, clear: Bool = true, over: Bool = false, can: Bool = true, looked: Bool = false,
        host: Bool = false, started: Bool = true, allowed: Bool = true
    ) -> AroundOpening {
        AroundOpening.of(
            isLive: live, isClear: clear, isOver: over, canStep: can, hasLooked: looked, isHost: host,
            hasStarted: started, isAllowed: allowed)
    }

    func test_aRoomWithCompanyIsLookedRoundOnce() {
        XCTAssertEqual(opens(), .look)
        XCTAssertEqual(opens(host: true), .look, "a host who comes back to a game under way")
        XCTAssertEqual(opens(host: true, started: false), .wait, "whoever started it, until their first press")
        XCTAssertEqual(opens(started: false), .look)
        XCTAssertEqual(opens(looked: true), .never)
        XCTAssertEqual(opens(can: false), .never, "alone, or with no room to")
        XCTAssertEqual(opens(allowed: false), .never)
    }

    func test_aFinishedRoomNeverOpensThatWay_andOneNotReadyIsAskedAgain() {
        XCTAssertEqual(opens(over: true), .never)
        XCTAssertEqual(opens(live: false), .notYet)
        XCTAssertEqual(opens(clear: false), .notYet)
    }

    func test_aLookRoundIsRememberedRoomByRoom() {
        let room = "looked-\(UUID().uuidString)"
        XCTAssertFalse(AroundLooked.has(room))
        AroundLooked.set(room)
        XCTAssertTrue(AroundLooked.has(room))
        XCTAssertFalse(AroundLooked.has(room + "b"))
    }

    // MARK: - The light

    func test_aLitSquaresLetterReads_everyColour_everyGround() {
        for ground in GridGround.allCases {
            for identity in IdentityRoster.colors {
                let paint = AroundLit.paint(ground.rosterColor(identity), on: ground)
                XCTAssertGreaterThanOrEqual(paint.fill.contrast(with: paint.ink), 4.5, "\(ground) \(identity.name)")
            }
        }
    }

    // MARK: - The rim

    func test_aPhotoKeepsARimYouCanSee_andNoMoreThanATenthOfALargeFace() {
        for size in [16, 22, 24, 26, 32, 44, 64] as [CGFloat] {
            let rim = PersonRim.width(size)
            XCTAssertGreaterThanOrEqual(rim, 2)
            XCTAssertLessThanOrEqual(rim, max(2.5, size * 0.1))
        }
    }
}
