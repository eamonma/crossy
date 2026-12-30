import XCTest
import simd

@testable import CrossyFloor

/// Air hockey on the floor itself: the wall comes up round the same rink for every crew, and when it goes down again
/// every puzzle is where it was.
final class FloorHockeyTests: XCTestCase {
    private let animals = [
        FloorWorld.Standing(kind: "closer", slab: 0, spot: SIMD2(1.2, -0.2)),
        FloorWorld.Standing(kind: "sprinter", slab: 1, spot: SIMD2(-1.2, 0.3)),
    ]
    private func world(_ count: Int = 12) -> FloorWorld {
        var world = Floors.world(Floors.crew(count), animals: animals)
        world.hockeyRoom = (top: 62, bottom: 34)
        _ = world.runOut()
        return world
    }
    private func up(_ world: inout FloorWorld) {
        world.playHockey()
        world.run(1.2)
        XCTAssertEqual(world.hockey?.isUp, true)
    }

    // MARK: The rink

    func test_theRinkIsTheSameWhateverTheCrewHasSolved() {
        var seen: [(Float, SIMD2<Float>, Float)] = []
        for count in [3, 40, 300] {
            var world = world(count)
            up(&world)
            let glass = world.camera.see(world.crystalPose.at, in: world.frame)
            seen.append((world.camera.scale, glass.at, world.crystalSize * glass.scale))
        }
        for one in seen.dropFirst() {
            XCTAssertEqual(one.0, seen[0].0, accuracy: 0.01)
            XCTAssertLessThan(simd_distance(one.1, seen[0].1), 0.5)
        }
        XCTAssertEqual(seen[0].2 * 2, 45, accuracy: 3, "points across, on a tall phone")
    }

    func test_allOfTheRinkIsInView_belowWhatIsWritten_onEveryPhone() {
        for (size, room) in [(SIMD2<Float>(440, 956), (Float(110), Float(34))), (SIMD2(393, 852), (107, 34)), (SIMD2(375, 667), (64, 4))] {
            var world = world(40)
            world.frame = FloorFrame(size: size, top: 116, left: 12, bottom: 146, right: 12)
            world.hockeyRoom = (top: room.0, bottom: room.1)
            _ = world.runOut()
            up(&world)
            let rink = world.hockey!.match.rink
            for y in [rink.top, rink.bottom] {
                for x in [0.0, 2 * rink.halfWidth] {
                    let p = world.onScreen(FloorHockey.place(SIMD2(x, y), in: rink))
                    XCTAssertTrue(p.x > 2 && p.x < size.x - 2 && p.y > room.0 && p.y < size.y - room.1, "\(p) on \(size)")
                }
            }
        }
    }

    func test_theViewGlidesInOnce_andThenKeepsStill() {
        var world = world(40)
        let home = world.camera
        world.playHockey()
        var (was, far) = (home.scale, [Float]())
        for _ in 0..<120 {
            world.step(1 / 120)
            far.append(world.camera.scale - was)
            was = world.camera.scale
        }
        XCTAssertTrue(far.allSatisfy { $0 >= -1e-3 } || far.allSatisfy { $0 <= 1e-3 }, "one way and never back")
        let still = world.camera
        world.pointHockey(world.onScreen(SIMD2(0, 1.6)))
        for k in 0..<600 {
            world.pointHockey(SIMD2(220 + 90 * sin(Float(k) / 9), 640 - Float(k % 60)))
            world.step(1 / 120)
            XCTAssertEqual(world.camera, still)
        }
    }

    func test_theScreenIsTurned_andTheRinkIsStillAllInView() {
        var world = world(40)
        up(&world)
        world.frame = FloorFrame(size: SIMD2(956, 440))
        world.run(0.1)
        let rink = world.hockey!.match.rink
        for y in [rink.top, rink.bottom] {
            let p = world.onScreen(FloorHockey.place(SIMD2(rink.middle.x, y), in: rink))
            XCTAssertTrue(p.y > 0 && p.y < 440)
        }
        world.leaveHockey()
        world.run(1.4)
        XCTAssertEqual(world.camera, world.whole)
    }

    func test_theTableGoesDownUntilItsTopIsLevelWithTheIce_andNoPuzzleMoves() {
        var world = world(12)
        up(&world)
        XCTAssertEqual(world.table.top - world.table.sunk, FloorHockey.ice, accuracy: 0.02)
        world.pointHockey(SIMD2(220, 700))
        for k in 0..<240 {
            world.pointHockey(SIMD2(220 + 60 * sin(Float(k) / 7), 660 - Float(k) / 3))
            world.step(1 / 120)
            for index in world.plan.slabs.indices { XCTAssertFalse(world.rocking[index].isMoving) }
        }
    }

    func test_whileTheReaderIsToServe_nothingIsDrawn() {
        var world = world(12)
        up(&world)
        XCTAssertTrue(world.runOut(8), "it comes to rest by itself")
        XCTAssertFalse(world.step(1 / 120))
    }

    func test_leaving_everythingIsAsItWas_andTheCrystalIsTheReadingGlassAgain() {
        for isCalm in [false, true] {
            var world = world(40)
            world.isCalm = isCalm
            _ = world.runOut()
            let (camera, size, rocking) = (world.camera, world.crystalSize, world.rocking.map(\.level))
            up(&world)
            world.pointHockey(SIMD2(220, 640))
            world.run(2)
            world.leaveHockey()
            let told = world.run(1.4)
            XCTAssertNil(world.hockey)
            XCTAssertFalse(told.contains { if case .plays = $0 { true } else { false } }, "it comes home quietly")
            XCTAssertTrue(world.runOut())
            XCTAssertEqual(world.camera.scale, camera.scale, accuracy: 1e-3)
            XCTAssertTrue(world.crystal.isOnTable)
            XCTAssertEqual(world.crystalSize, size, accuracy: 1e-3)
            XCTAssertEqual(world.table.sunk, 0)
            XCTAssertEqual(world.here, [Float](repeating: 1, count: 40))
            XCTAssertEqual(world.rocking.map(\.level), rocking)
            XCTAssertEqual(world.figures, 1)
            for animal in world.herd { XCTAssertEqual(simd_distance(animal.at, animal.home), 0, accuracy: 0.01) }
            // And it is taken and slid as ever.
            XCTAssertTrue(world.takesCrystal(at: world.onScreen(.zero)))
            world.press(at: .zero)
            world.drag(to: SIMD2(1.2, 0))
            world.run(1)
            XCTAssertEqual(world.crystal.at.x, 1.2, accuracy: 0.02)
        }
    }

    func test_nothingJumpsOnTheWayInOrOut() {
        for count in [3, 40, 300] {
            var world = world(count)
            func seen() -> (SIMD2<Float>, Float) {
                let glass = world.camera.see(world.crystalPose.at, in: world.frame)
                return (glass.at, world.crystalSize * glass.scale)
            }
            var was = seen()
            func watch(_ frames: Int) {
                for _ in 0..<frames {
                    world.step(1 / 120)
                    let now = seen()
                    XCTAssertLessThan(simd_distance(now.0, was.0), 9, "\(count)")
                    XCTAssertLessThan(abs(now.1 - was.1), 4, "\(count)")
                    was = now
                }
            }
            world.playHockey()
            watch(150)
            world.leaveHockey()
            watch(150)
        }
    }

    func test_theGlassPutBackInItsSeat_endsIt_andPutDownElsewhereItGoesBackWhereItWas() {
        var world = world(12)
        up(&world)
        let lies = world.crystal.at
        XCTAssertTrue(world.takesGlass(at: world.onScreen(lies)))
        world.dragGlass(to: world.onScreen(SIMD2(0.9, 1)))
        world.run(0.1)
        world.letGoGlass()
        world.run(1)
        XCTAssertLessThan(simd_distance(world.crystal.at, lies), 0.01)
        XCTAssertEqual(world.hockey?.isUp, true)
        world.dragGlass(to: world.onScreen(SIMD2(0.05, 0.05)))
        world.run(0.1)
        world.letGoGlass()
        world.run(1.4)
        XCTAssertNil(world.hockey)
    }

    func test_theOtherAnimalsStepOff_andWhoeverPlaysStandsOnTheFarMallet() {
        var world = world(12)
        world.playHockey(against: "sprinter")
        world.run(1.2)
        XCTAssertEqual(world.hockey?.kind, "sprinter")
        XCTAssertGreaterThan(world.presence(1), 0.99)
        XCTAssertLessThan(world.presence(0), 0.02)
        XCTAssertGreaterThan(world.foot(of: 1).z, 0.06)
        XCTAssertLessThan(world.foot(of: 1).y, -1)
    }

    func test_aCrewWithNoAnimal_stillHasSomebodyToPlay() {
        var world = Floors.world(Floors.few)
        _ = world.runOut()
        world.playHockey()
        world.run(1.2)
        XCTAssertNil(world.hockey?.kind)
        XCTAssertEqual(world.hockey?.isUp, true)
    }

    // MARK: The far end

    func test_anotherAnimalIsChosen_byItsMallet_andTheOneThatWasThereHopsOff() throws {
        var world = world(12)
        XCTAssertNil(world.farMallet, "there is none")
        up(&world)
        XCTAssertEqual(Set(world.hockeyPlayers), ["closer", "sprinter"])
        let was = try XCTUnwrap(world.hockey?.kind)
        let next = try XCTUnwrap(world.hockeyPlayers.first { $0 != was })
        let far = try XCTUnwrap(world.farMallet)
        XCTAssertGreaterThan(far.radius, 16)
        XCTAssertLessThan(far.at.y, world.frame.size.y / 2)
        XCTAssertFalse(world.seatHockey(was), "it has it already")
        XCTAssertTrue(world.seatHockey(next))
        world.run(0.7)
        XCTAssertEqual(world.hockey?.kind, next)
        let index = try XCTUnwrap(world.herd.firstIndex { $0.kind == was })
        XCTAssertLessThan(world.presence(index), 0.02, "it has hopped off")
        XCTAssertGreaterThan(world.presence(1 - index), 0.98)
        world.hockey!.match.start(HockeyPuck(at: SIMD2(216, 560), speed: SIMD2(0, 200)))
        XCTAssertNil(world.farMallet, "not while the glass is in play")
        XCTAssertFalse(world.seatHockey(was))
    }

    func test_aMatchThatWasStopped_goesOnWhereItWas_andWaitsForAHand() throws {
        var world = world(12)
        world.playHockey(against: "sprinter")
        world.run(1.2)
        world.hockey!.match.start(HockeyPuck(at: SIMD2(216, 760), speed: SIMD2(0, 1500)))
        world.run(1.5)
        let kept = try JSONEncoder().encode(XCTUnwrap(world.stoppedHockey))
        let score = world.hockey!.match.score
        XCTAssertEqual(score.theirs, 1)

        var next = self.world(12)
        next.playHockey(against: "closer", again: try JSONDecoder().decode(HockeyStopped.self, from: kept))
        next.run(1.2)
        XCTAssertEqual(next.hockey?.kind, "sprinter")
        XCTAssertEqual(next.hockey?.match.score, score)
        XCTAssertTrue(next.runOut(1), "nothing moves until there is a hand on it")
        next.holdHockey(true)
        next.pointHockey(SIMD2(220, 700), isFirst: true)
        next.pointHockey(SIMD2(230, 700))
        XCTAssertTrue(next.step(1 / 120))

        next.leaveHockey()
        XCTAssertNil(next.stoppedHockey, "whoever leaves has given that match up")
    }

    func test_aMatchAgainstSomebodyWhoIsNoLongerHere_isNotGoneOnWith() throws {
        var match = HockeyMatch(rink: HockeyRink(), style: .banker, seed: 1)
        match.start(HockeyPuck(at: SIMD2(216, 500)))
        var world = world(12)
        world.playHockey(again: HockeyStopped(kind: "can-opener", match: match))
        XCTAssertEqual(world.hockey?.match.hasBegun, false)
        XCTAssertNil(world.stoppedHockey, "nothing to go on with before the first hit")
    }

    // MARK: Felt and heard

    func test_eachThingIsFeltByHowHard_andAHitIsTheStrongest() {
        let (hit, wall) = (FloorFeel.taps(for: .puck(1, isMine: true)), FloorFeel.taps(for: .rink(1, side: 1)))
        let (miss, goal) = (FloorFeel.taps(for: .post(1)), FloorFeel.taps(for: .goal(isMine: true)))
        XCTAssertGreaterThan(hit[0].intensity, wall[0].intensity)
        XCTAssertGreaterThan(hit[0].intensity, FloorFeel.taps(for: .puck(0.1, isMine: true))[0].intensity)
        XCTAssertGreaterThan(miss[0].sharpness, hit[0].sharpness)
        XCTAssertEqual(goal.count, 2)
        XCTAssertLessThan(FloorFeel.taps(for: .puck(1, isMine: false))[0].intensity, hit[0].intensity)
    }

    func test_eachThingIsHeard_andOnlyWithTheBellOn() {
        for (told, kind) in [
            (FloorTold.puck(1, isMine: true), FloorSounds.Kind.puck), (.rink(1, side: -1), .slab), (.post(1), .brass), (.goal(isMine: true), .bell),
        ] {
            var (on, off) = (FloorSounds(isOn: true), FloorSounds(isOn: false))
            XCTAssertEqual(on.hear(told, note: 0, at: 1)?.kind, kind)
            XCTAssertNil(off.hear(told, note: 0, at: 1))
        }
    }
}
