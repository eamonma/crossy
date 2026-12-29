import CoreGraphics
import CrossyDesign
import Observation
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
    }

    func test_aloneItStepsBackByAPressAndByAPinch_andStaysWhenTheOthersLeave() {
        let (alone, settle, ticks) = model(people: ["me"])
        XCTAssertTrue(alone.takesPinch(smaller: true, fromWholeBoard: true))
        alone.toggle()
        settle()
        XCTAssertTrue(alone.isOpen)
        XCTAssertEqual(ticks(), 1)
        let (left, end, _) = model()
        left.toggle()
        end()
        left.stand([.init(id: "me", stands: .here)], free: [])
        XCTAssertTrue(left.isOpen, "being left alone does not bring the board back")
        XCTAssertEqual(left.here, 1)
    }

    /// Whoever of the crew has not come stands there as an outline, and is nobody's company.
    func test_anOutlineIsPressedLikeAnybody_andCountsForNobody() {
        let (m, settle, _) = model(people: ["me"])
        m.stand([.init(id: "me", stands: .here), .init(id: "bee", stands: .toCome)], free: [])
        XCTAssertEqual(m.here, 1)
        XCTAssertEqual(m.people.count, 2)
        let walk = m.motion.walk("bee")
        m.toggle()
        settle()
        m.pick("bee")
        XCTAssertEqual(m.picked, "bee")
        m.stand([.init(id: "me", stands: .here), .init(id: "bee", stands: .here)], free: [])
        XCTAssertEqual(m.picked, "bee", "they came in while they were pressed")
        XCTAssertEqual(m.motion.walk("bee"), walk, "where their outline stood")
        XCTAssertEqual(m.here, 2)
    }

    /// Twelve of a crew with room for fewer: the people first, and the board steps back all the same.
    func test_outlinesGiveWayToPeople_andNeverHoldTheBoard() {
        let (m, _, _) = model(people: [])
        let band = CGRect(x: 0, y: 98, width: 375, height: 404)
        let board = CGRect(x: 4, y: 116, width: 367, height: 367)
        let everybody =
            (0..<13).map { AroundOne(id: "here \($0)", stands: .here) }
            + (0..<11).map { AroundOne(id: "later \($0)", stands: .toCome) }
        m.measure(board: board, room: band, people: everybody, free: [])
        XCTAssertTrue(m.canStep)
        XCTAssertEqual(m.here, 13)
        XCTAssertLessThan(m.people.count, 24)
        XCTAssertEqual(m.people.last?.id, "later \(m.people.count - 14)", "in the crew's order")
        m.measure(board: board, room: CGRect(x: 0, y: 0, width: 375, height: 120), people: everybody, free: [])
        XCTAssertFalse(m.canStep)
    }

    /// The colours are known before they are asked for, come once your own place is pressed, and are there to
    /// press only then.
    func test_yourOwnPlaceBringsTheColoursOut_andAnythingElsePutsThemBack() throws {
        let (m, settle, _) = model()
        m.stand(m.people, free: [4, 7, 9])
        m.toggle()
        settle()
        XCTAssertTrue(m.fan.isIn)
        XCTAssertFalse(m.offers)
        m.pick("me")
        XCTAssertTrue(m.offers)
        settle()
        func picture() -> AroundPicture {
            AroundPicture(motion: m.motion, board: back.frame, back: back, colours: m.colours)
        }
        let spot = try XCTUnwrap(picture().spot(free: 1, m.fan))
        XCTAssertEqual(spot.shows, 1)
        let point = CGPoint(x: spot.at.x + 15, y: spot.at.y - 15)
        XCTAssertEqual(picture().hit(point, m.standing, colours: m.fan), "free 1")
        XCTAssertNil(picture().hit(point, m.standing), "none to press while none is offered")
        m.pick("bee")
        XCTAssertFalse(m.offers)
        XCTAssertFalse(m.fan.isIn, "on their way back")
        settle()
        XCTAssertTrue(m.fan.isIn)
        XCTAssertEqual(m.free, [4, 7, 9], "for the next press")
        m.pick("me")
        for _ in 0..<12 { m.tick() }
        m.close()
        settle()
        XCTAssertFalse(m.isShown)
        XCTAssertTrue(m.fan.isIn)
    }

    /// The board is not drawn again while only the colours move.
    func test_theColoursMoveWithoutTheBoard() {
        let (m, settle, _) = model()
        m.stand(m.people, free: [4, 7, 9])
        m.toggle()
        settle()
        m.pick("me")
        for _ in 0..<3 { m.tick() }
        nonisolated(unsafe) var isDrawn = false
        withObservationTracking {
            _ = (m.motion, m.light, m.isShown, m.back)
        } onChange: {
            isDrawn = true
        }
        let was = m.fan
        for _ in 0..<10 { m.tick() }
        XCTAssertNotEqual(m.fan, was)
        XCTAssertFalse(isDrawn)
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
        live: Bool = true, clear: Bool = true, over: Bool = false, can: Bool = true, company: Bool = true,
        looked: Bool = false,
        host: Bool = false, started: Bool = true, allowed: Bool = true
    ) -> AroundOpening {
        AroundOpening.of(
            isLive: live, isClear: clear, isOver: over, canStep: can, hasCompany: company, hasLooked: looked,
            isHost: host, hasStarted: started, isAllowed: allowed)
    }

    func test_aRoomWithCompanyIsLookedRoundOnce() {
        XCTAssertEqual(opens(), .look)
        XCTAssertEqual(opens(host: true), .look, "a host who comes back to a game under way")
        XCTAssertEqual(opens(host: true, started: false), .wait, "whoever started it, until their first press")
        XCTAssertEqual(opens(started: false), .look)
        XCTAssertEqual(opens(looked: true), .never)
        XCTAssertEqual(opens(can: false), .never, "with no room to")
        XCTAssertEqual(opens(company: false), .never, "alone, whoever is still to come")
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
