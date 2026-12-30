import XCTest
import simd

@testable import CrossyFloor

/// The way into air hockey: the floor makes the first move, and what to do next stands in plain sight.
final class HockeyDoorTests: XCTestCase {
    private static let small = FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12)
    private static let tall = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12)

    private func world(
        isOn: Bool = true, count: Int = 40, frame: FloorFrame = tall, isOut: Bool = false, isCalm: Bool = false,
        chairs: Int = 4, animals: [FloorWorld.Standing]? = nil
    ) -> FloorWorld {
        let plan = Floors.crew(count)
        var world = FloorWorld(plan: plan, tones: [])
        world.frame = frame
        world.hockeyRoom = (top: 62, bottom: 34)
        world.isCalm = isCalm
        world.chairs = (0..<chairs).map { .pi / 2 + Float($0) * 2 * .pi / Float(chairs) }
        world.stand(animals ?? [
            .init(kind: "closer", slab: 0, spot: plan.slabs[0].middle), .init(kind: "sprinter", slab: 2, spot: plan.slabs[2].middle),
        ])
        world.open(hockey: isOn, isOut: isOut)
        _ = world.runOut()
        return world
    }
    /// A finger takes the glass a little way at one speed and leaves it going, in points a second.
    @discardableResult
    private func flick(_ world: inout FloorWorld, _ way: SIMD2<Float>, speed: Float) -> [FloorTold] {
        world.press(at: world.crystal.at)
        let (from, n) = (world.crystal.at, 14)
        var told: [FloorTold] = []
        for i in 1...n {
            world.drag(to: from + way * speed * Float(i) / 120 / world.camera.scale)
            told += world.run(1 / 120)
        }
        world.letGo(speed: way * speed)
        return told
    }
    /// A finger brings the glass to a puzzle, slows down there, and leaves it with a little speed still in the hand.
    private func read(_ world: inout FloorWorld, _ slab: Int, over seconds: Float, left: Float) {
        world.press(at: world.crystal.at)
        let (from, to, n) = (world.crystal.at, world.plan.slabs[slab].middle, Int(seconds * 120))
        for i in 1...n {
            let t = Float(i) / Float(n)
            world.drag(to: from + (to - from) * t * t * (3 - 2 * t))
            world.run(1 / 120)
        }
        world.letGo(speed: SIMD2(left, 0))
        world.run(1.5)
    }

    // MARK: The mallets come

    func test_theFirstFlick_howeverSoft_bringsTwoMallets_andThenAllIsStill() {
        for (speed, count) in [(Float(260), 40), (900, 3), (2200, 300)] {
            var world = world(count: count)
            XCTAssertNil(world.malletPose(.near))
            flick(&world, simd_normalize(SIMD2(1, 0.8)), speed: speed)
            // One too soft to leave the table is back in its seat, and the floor plays first.
            world.run(speed < 420 ? 20 : 7)
            XCTAssertTrue(world.doors.isOut, "\(speed) \(count)")
            XCTAssertNotNil(world.malletPose(.near))
            XCTAssertNotNil(world.malletPose(.far))
            XCTAssertTrue(world.runOut(30), "nothing is drawn after that")
            let bearer = world.herd.first { $0.kind == world.mallets?.bearer }
            let far = world.malletPose(.far)!
            XCTAssertLessThan(simd_distance(bearer!.at, SIMD2(far.at.x, -far.at.y)), far.size + world.width * 0.4, "it stands behind it")
            XCTAssertLessThan(bearer!.at.y, -far.at.y)
        }
    }

    func test_draggingToRead_isNoFlick() {
        var world = world()
        for (index, (seconds, left)) in [(Float(0.4), Float(0)), (0.3, 160), (0.25, 390), (0.9, 90), (0.2, 420)].enumerated() {
            read(&world, 5 + index * 4, over: seconds, left: left)
        }
        world.run(8)
        XCTAssertNil(world.mallets)
        XCTAssertFalse(world.doors.isOut)
        XCTAssertNil(world.fence)
    }

    func test_whileTheyCome_neitherTheGlassNorTheViewIsTakenFromTheHand() {
        var (with, without) = (world(), world(isOn: false))
        // Too soft to get as far as the edge, where the wall is.
        for way in [SIMD2<Float>(0.6, 0.8), SIMD2(-0.6, -0.8)] {
            flick(&with, way, speed: 440)
            flick(&without, way, speed: 440)
            for _ in 0..<400 {
                with.step(1 / 120)
                without.step(1 / 120)
                XCTAssertEqual(with.camera, without.camera)
                XCTAssertEqual(with.crystal.at, without.crystal.at)
            }
        }
        XCTAssertNotNil(with.mallets)
    }

    func test_nothingJumpsAsTheyCome() {
        var world = world()
        flick(&world, SIMD2(0.6, 0.8), speed: 500)
        var was: [SIMD2<Float>?] = [nil, nil]
        for _ in 0..<120 * 7 {
            world.step(1 / 120)
            for (k, side) in [HockeyRink.Side.near, .far].enumerated() {
                guard let pose = world.malletPose(side) else { continue }
                let now = world.camera.see(pose.at, in: world.frame).at
                if let was = was[k] { XCTAssertLessThan(simd_distance(was, now), 13) }
                was[k] = now
            }
        }
    }

    func test_onceTheyAreOut_theyAreThereWheneverTheFloorIsOpened_andForgottenTheyAreNot() {
        var world = world(isOut: true)
        XCTAssertNotNil(world.malletPose(.near), "at once")
        XCTAssertEqual(world.mallets?.bearer, "closer")
        world.open(hockey: true, isOut: false)
        XCTAssertNil(world.malletPose(.near))
        world.run(2)
        XCTAssertNil(world.mallets)
    }

    func test_withLessMotion_theyAreSimplyThere() {
        var world = world(isCalm: true)
        flick(&world, SIMD2(0.6, 0.8), speed: 700)
        var places: Set<SIMD3<Float>> = []
        for _ in 0..<600 {
            world.step(1 / 120)
            if let at = world.malletPose(.near)?.at { places.insert(at) }
        }
        XCTAssertEqual(places.count, 1)
    }

    func test_withTheTableOutOfView_theyWaitUntilItIsSeen() {
        var world = world(count: 300)
        let far = world.plan.slabs[290].middle
        world.send(to: 290)
        _ = world.runOut()
        world.look(scale: 200, holding: far, under: world.frame.size / 2)
        XCTAssertTrue(world.isNear)
        flick(&world, SIMD2(0.6, 0.8), speed: 500)
        world.run(5)
        XCTAssertNil(world.mallets, "nobody would see them come")
        world.showAll()
        world.run(6)
        XCTAssertNotNil(world.malletPose(.near))
    }

    func test_aCrewWithNoAnimal_getsThemAllTheSame() {
        var world = world(animals: [])
        flick(&world, SIMD2(0.6, 0.8), speed: 700)
        world.run(6)
        XCTAssertNotNil(world.malletPose(.far))
    }

    // MARK: Where they stand

    func test_theyStandClearOfTheTableAndItsChairsAndTheBell_andAreLargeEnoughToPress() {
        for frame in [Self.tall, Self.small] {
            for count in [3, 40, 300] {
                for chairs in 1...12 {
                    let world = world(count: count, frame: frame, isOut: true, chairs: chairs)
                    let furniture = FloorFurniture(radius: world.tableLarge(world.camera.scale), turns: world.chairs)
                    for side in [HockeyRink.Side.near, .far] {
                        let pose = world.malletPose(side)!
                        let at = SIMD2(pose.at.x, -pose.at.y)
                        let seen = world.camera.see(pose.at, in: frame)
                        XCTAssertGreaterThan(pose.size * seen.scale, 17, "\(count)")
                        XCTAssertGreaterThan(simd_length(at), furniture.radius + pose.size)
                        for chair in furniture.chairs {
                            XCTAssertGreaterThan(simd_distance(at, chair.at), chair.size * 0.5 + pose.size, "\(chairs) chairs")
                        }
                        XCTAssertGreaterThan(simd_distance(seen.at, world.bellSeen.at), world.bellSeen.radius + 24)
                        XCTAssertTrue(seen.at.x > 24 && seen.at.x < frame.size.x - 24 && seen.at.y > 60 && seen.at.y < frame.size.y - 60)
                        XCTAssertEqual(world.takesMallet(at: seen.at + SIMD2(0, 21)), side == .near, "44 points to press, and only the reader's")
                        XCTAssertFalse(world.takesCrystal(at: seen.at))
                    }
                    let (near, far) = (world.malletPose(.near)!.at, world.malletPose(.far)!.at)
                    XCTAssertLessThan(near.y, 0, "on the reader's side")
                    XCTAssertGreaterThan(far.y, 0)
                }
            }
        }
    }

    // MARK: It is taken

    func test_pressedOrDragged_theWallComesUp_withWhoeverBroughtThem_andUnderTheFinger() {
        for isDown in [false, true] {
            var world = world(isOut: true)
            let seen = world.camera.see(world.malletPose(.near)!.at, in: world.frame).at
            let finger = SIMD2<Float>(250, 700)
            world.takeMallet(finger: isDown ? seen : nil)
            XCTAssertEqual(world.hockey?.kind, "closer")
            var was = seen
            for k in 0..<140 {
                if isDown { world.pointHockey(seen + (finger - seen) * min(1, Float(k) / 60)) }
                world.step(1 / 120)
                let now = world.camera.see(world.malletPose(.near)!.at, in: world.frame).at
                XCTAssertLessThan(simd_distance(now, was), 12)
                was = now
            }
            XCTAssertEqual(world.hockey?.isUp, true)
            if isDown { XCTAssertLessThan(simd_distance(was, finger - SIMD2(0, FloorHockey.ahead)), 2, "it is playing already") }
        }
    }

    func test_afterAGame_theyAreBackWhereTheyWere() {
        for isCalm in [false, true] {
            var world = world(isOut: true, isCalm: isCalm)
            let (near, far) = (world.malletPose(.near)!, world.malletPose(.far)!)
            world.takeMallet(finger: nil)
            world.run(2)
            world.leaveHockey()
            world.run(4)
            XCTAssertNil(world.hockey)
            XCTAssertLessThan(simd_distance(world.malletPose(.near)!.at, near.at), 1e-3)
            XCTAssertLessThan(simd_distance(world.malletPose(.far)!.at, far.at), 1e-3)
            XCTAssertEqual(world.malletPose(.near)!.size, near.size, accuracy: 1e-3)
            XCTAssertTrue(world.runOut())
        }
    }

    // MARK: The wall shows itself

    func test_whereAFlickedGlassMeetsTheEdge_aPieceOfWallIsThere_andSinksAfter() {
        var world = world()
        XCTAssertNil(world.fence)
        flick(&world, SIMD2(1, 0), speed: 1500)
        var told: [FloorTold] = []
        var upAtTheHit: Float = 0
        for _ in 0..<240 where told.isEmpty {
            world.step(1 / 120)
            told = world.takeTold().filter { if case .rink = $0 { true } else { false } }
            if !told.isEmpty { upAtTheHit = world.fence!.heights.max()! }
        }
        XCTAssertFalse(told.isEmpty, "with the wall's own sound")
        XCTAssertGreaterThan(upAtTheHit, 0.6, "it is there to meet it")
        let share = world.fence!.share
        XCTAssertTrue((0.03...0.15).contains(share), "a short piece")
        world.run(6)
        XCTAssertNil(world.fence, "and sinks again")
        XCTAssertTrue(world.runOut())
    }

    func test_aGlassThatIsBroughtToTheEdgeByAHand_raisesNothing() {
        var world = world()
        world.press(at: .zero)
        world.drag(to: SIMD2(40, 0))
        world.run(2)
        world.letGo(speed: .zero)
        world.run(1)
        XCTAssertNil(world.fence)
    }

    func test_eachBounceRaisesALongerPiece_andAtTheLastTheWallIsWhole() {
        let rink = HockeyRink()
        // However unlucky: every one of them in the same place.
        var fence = HockeyFence(middle: .zero, half: SIMD2(2, 4), rink: rink)
        var was: Float = 0
        for bounce in 1...HockeyFence.bounces {
            XCTAssertFalse(fence.isWhole)
            fence.raise(at: SIMD2(2, 0.3))
            XCTAssertGreaterThan(fence.share, was, "bounce \(bounce)")
            was = fence.share
        }
        XCTAssertTrue(fence.isWhole)
    }

    func test_whenItIsWhole_theMalletsAreThere_andTheGlassLiesStillBeforeTheReaders() {
        for count in [3, 40, 300] {
            for frame in [Self.tall, Self.small] {
                var world = world(count: count, frame: frame)
                closes(&world)
                XCTAssertEqual(world.crystal.speed, .zero)
                let near = world.malletPose(.near)!
                XCTAssertLessThan(abs(near.at.x - world.crystal.at.x), 0.02)
                let apart = (-near.at.y - world.crystal.at.y) * world.camera.scale
                XCTAssertGreaterThan(apart, (near.size + world.crystalSize) * world.camera.scale, "\(count)")
                let still = world.runOut(3)
                XCTAssertTrue(still)
                // Taken, the wall stays on the screen where it is, and the floor comes up under it.
                let before = world.camera.see(near.at, in: world.frame).at
                world.takeMallet(finger: before + SIMD2(0, FloorHockey.ahead))
                world.run(1.2)
                XCTAssertEqual(world.hockey?.isUp, true)
                XCTAssertNil(world.fence)
                world.leaveHockey()
                world.run(3)
                XCTAssertNotNil(world.malletPose(.near), "by the table from now on")
            }
        }
    }
    /// Flicks it about until the wall is whole.
    private func closes(_ world: inout FloorWorld) {
        var turn: Float = 0.6
        for _ in 0..<60 where world.fence?.isWhole != true {
            flick(&world, SIMD2(cos(turn), sin(turn)), speed: 1500)
            world.run(0.9)
            turn += 2.2
        }
        XCTAssertEqual(world.fence?.isWhole, true)
        world.run(2.5)
    }

    func test_leftAlone_theWallGoesDown() {
        var world = world()
        closes(&world)
        world.run(HockeyFence.waits + 2)
        XCTAssertNil(world.fence)
        XCTAssertNil(world.hockey)
        XCTAssertTrue(world.runOut())
    }

    func test_theWallDoesNotSinkUnderSomebodyWhoIsStillPlaying() {
        var world = world()
        var turn: Float = 0
        for _ in 0..<3 {
            flick(&world, SIMD2(cos(turn), sin(turn)), speed: 1600)
            world.run(0.9)
            turn += 2
        }
        let share = world.fence!.share
        // The glass is held for as long as they like.
        world.press(at: world.crystal.at)
        world.run(12)
        XCTAssertEqual(world.fence?.share, share)
    }

    func test_itSaysWhenItWantsToBeSeenAgain_soThatNothingIsDrawnMeanwhile() {
        var world = world(isOut: true)
        flick(&world, SIMD2(1, 0), speed: 1500)
        XCTAssertTrue(world.runOut(6))
        guard let wakes = world.wakesAt else { return XCTFail("it stands, and has said nothing") }
        XCTAssertFalse(world.step(1 / 120))
        world.doors.elapse(to: wakes + 0.01)
        XCTAssertTrue(world.step(1 / 120), "it sinks now")
        XCTAssertTrue(world.runOut())
        XCTAssertNil(world.wakesAt)
    }

    func test_both_theAnimalBringsThem_andTheWallAnswers() {
        var world = world()
        flick(&world, SIMD2(1, 0.2), speed: 1500)
        world.run(0.8)
        XCTAssertNotNil(world.fence)
        world.run(8)
        XCTAssertNotNil(world.malletPose(.near))
        XCTAssertTrue(world.doors.isOut)
        closes(&world)
        let near = world.malletPose(.near)!
        XCTAssertLessThan(abs(near.at.x - world.crystal.at.x), 0.02, "they come from the table to the ends of the rink")
        world.run(HockeyFence.waits + 4)
        XCTAssertNil(world.fence)
        XCTAssertNotNil(world.malletPose(.near), "and go back to it")
    }

    func test_turnedOff_theFloorIsAsItWas() {
        var world = world(isOn: false)
        for k in 0..<8 {
            flick(&world, SIMD2(cos(Float(k)), sin(Float(k))), speed: 1500)
            world.run(1.5)
        }
        XCTAssertNil(world.mallets)
        XCTAssertNil(world.fence)
    }
}
