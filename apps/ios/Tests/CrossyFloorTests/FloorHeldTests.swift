import CrossyLongPlayer
import XCTest
import simd

@testable import CrossyFloor

/// A puzzle taken up into the crystal: how it rises, turns, is pressed until it gives, and goes home.
final class FloorHeldTests: XCTestCase {
    private func held(_ slab: Int = 2, opens: Bool = true) -> FloorWorld {
        var world = Floors.world()
        world.canOpen = [opens, opens, opens, opens]
        _ = world.runOut()
        world.takeUp(slab)
        world.run(2)
        return world
    }
    private func middle(_ world: FloorWorld) -> SIMD2<Float> { world.hand.middle }

    func test_pressed_thePuzzleComesUpIntoTheCrystal_andFillsTheHand() {
        let world = held()
        XCTAssertEqual(world.held?.slab, 2)
        XCTAssertEqual(world.held?.up ?? 0, 1, accuracy: 0.01)
        let pose = world.crystalPose
        let seen = world.camera.see(pose.at + pose.turn.act(SIMD3(0, 0, 0.46)) * pose.size, in: world.frame)
        XCTAssertEqual(seen.at.x, world.hand.middle.x, accuracy: 3)
        XCTAssertEqual(seen.at.y, world.hand.middle.y, accuracy: 3)
        XCTAssertEqual(pose.size * seen.scale, world.hand.radius, accuracy: world.hand.radius * 0.06)
        XCTAssertLessThan(world.hand.radius, 220)
    }

    func test_inTheHandAtRest_nothingIsDrawn() {
        var world = held()
        XCTAssertTrue(world.runOut())
        XCTAssertNotNil(world.held)
    }

    func test_itGoesThereFirst_overTheFloor() {
        var world = Floors.world()
        _ = world.runOut()
        world.takeUp(1)
        world.run(0.1)
        XCTAssertNil(world.held)
        XCTAssertTrue(world.isUp(1), "it is the one that is on its way up")
        world.run(1.5)
        XCTAssertEqual(world.held?.slab, 1)
    }

    func test_drawnAcross_itTurnsWithTheFinger_andGoesOverPastHalfway() {
        var world = held()
        XCTAssertTrue(world.pressHand(at: middle(world)))
        world.turnHand(by: SIMD2(world.hand.radius * 0.4, 0))
        XCTAssertGreaterThan(world.held!.turn, 0.3)
        world.letGoHand(speed: .zero, wasTap: false)
        world.run(3)
        XCTAssertEqual(world.held!.turn, 0, accuracy: 0.02, "not far enough, so it comes back")
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(world.hand.radius * 1.1, 0))
        world.letGoHand(speed: .zero, wasTap: false)
        world.run(3)
        XCTAssertEqual(world.held!.turn, .pi, accuracy: 0.02)
        XCTAssertTrue(world.held!.isOver)
        // And a press brings it round again.
        _ = world.pressHand(at: middle(world))
        world.letGoHand(speed: .zero, wasTap: true)
        world.run(3)
        XCTAssertEqual(world.held!.turn, 0, accuracy: 0.02)
        XCTAssertNil(world.takeOpened())
    }

    func test_drawnTheOtherWay_theSquaresComeOffAgain_andAllComeBack() {
        var world = held()
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(-world.hand.radius * 0.55, 0))
        world.run(0.4)
        let part = world.held!.along
        XCTAssertGreaterThan(part, 0.2)
        XCTAssertLessThan(part, 0.8)
        XCTAssertLessThan(world.held!.settled, 0.1)
        world.letGoHand(speed: .zero, wasTap: false)
        world.run(4)
        XCTAssertEqual(world.held!.along, 1)
        XCTAssertEqual(world.held!.settled, 1, accuracy: 0.01)
        XCTAssertEqual(world.held!.turn, 0, accuracy: 0.02)
    }

    func test_onlyAPressThatIsKeptUpOpensTheRoom() {
        var world = held()
        _ = world.pressHand(at: middle(world))
        world.run(0.2)
        world.letGoHand(speed: .zero, wasTap: true)
        world.run(2)
        XCTAssertNil(world.takeOpened())
        _ = world.pressHand(at: middle(world))
        world.run(1.6)
        XCTAssertEqual(world.takeOpened(), 2)
        XCTAssertNil(world.takeOpened(), "once")
        world.comeBack()
        world.run(1.5)
        XCTAssertEqual(world.held?.slab, 2, "back from the room it is still in the hand")
        XCTAssertEqual(world.held!.through, 0)
    }

    func test_twoFingersComingApart_goIn_andTogether_putItBack() {
        var world = held()
        world.pinchHand(by: 1.3)
        world.run(0.5)
        XCTAssertNil(world.takeOpened())
        XCTAssertGreaterThan(world.held!.effort, 0.3)
        world.pinchHand(by: 1.8)
        world.run(1)
        XCTAssertEqual(world.takeOpened(), 2)
        var other = held()
        other.pinchHand(by: 0.7)
        other.run(2)
        XCTAssertNil(other.held)
    }

    func test_aRoomTheReaderHasNoSeatIn_doesNotGive() {
        var world = held(opens: false)
        _ = world.pressHand(at: middle(world))
        let told = world.run(3)
        XCTAssertNil(world.takeOpened())
        XCTAssertLessThan(world.held!.effort, 0.5)
        XCTAssertEqual(told.filter { $0 == .stuck }.count, 1)
    }

    func test_pressedBesideIt_itGoesHome_andLandsOnce() {
        var world = held()
        XCTAssertFalse(world.pressHand(at: SIMD2(4, 4)))
        world.letGoHand(speed: .zero, wasTap: true)
        let told = world.run(2)
        XCTAssertNil(world.held)
        XCTAssertEqual(told.filter { if case .lands = $0 { true } else { false } }.count, 1)
        XCTAssertLessThan(simd_distance(world.crystal.at, world.plan.slabs[2].middle), 0.02)
        XCTAssertTrue(world.runOut())
    }

    func test_anAnimalOnItStepsOff_andGoesBackWhenItIsDown() {
        let home = Floors.few.slabs[2].middle + SIMD2(0.2, 0.1)
        var world = Floors.world(animals: [.init(kind: "closer", slab: 2, spot: home)])
        _ = world.runOut()
        world.takeUp(2)
        world.run(3)
        XCTAssertNil(world.rider)
        XCTAssertNotEqual(world.plan.slab(at: world.herd[0].at), 2)
        world.putBack()
        world.run(1)
        // It waits for the crystal to be off its place.
        world.sitDown()
        world.run(6)
        XCTAssertLessThan(simd_distance(world.herd[0].at, home), 0.02)
    }

    func test_withLessMotion_itIsUpAndTurnedWithNoSwing() {
        var world = Floors.world()
        world.isCalm = true
        _ = world.runOut()
        world.takeUp(2)
        var most: Float = 0
        for _ in 0..<240 {
            world.step(1 / 120)
            most = max(most, world.held?.up ?? 0)
        }
        XCTAssertLessThanOrEqual(most, 1.001)
        world.turnOver()
        world.run(2)
        XCTAssertEqual(world.held!.turn, .pi, accuracy: 0.02)
    }

    // MARK: It has another side

    /// Taken up from the first frame it is held: how it is turned in each, and seconds until it is still.
    private func rise(calm: Bool = false) -> (world: FloorWorld, turns: [Float], up: [Float]) {
        var world = Floors.world()
        world.isCalm = calm
        _ = world.runOut()
        world.takeUp(2)
        while world.held == nil { world.step(1 / 120) }
        var (turns, up): ([Float], [Float]) = ([], [])
        while world.step(1 / 120), turns.count < 1200 {
            turns.append(world.held!.turn)
            up.append(world.held!.up)
        }
        return (world, turns, up)
    }

    func test_asItComesUp_itSwingsPastFlat_andSettles_asPartOfThat() {
        let (_, turns, up) = rise()
        let most = turns.max()!
        XCTAssertEqual(most * 180 / .pi, 16, accuracy: 0.5)
        XCTAssertGreaterThan(turns.min()! * 180 / .pi, -2, "and hardly past flat again")
        let peak = turns.firstIndex(of: most)!
        XCTAssertLessThan(up[turns.firstIndex { $0 > 0.01 }!], 0.9, "before it has arrived")
        XCTAssertEqual(Float(peak) / 120, 0.24, accuracy: 0.02)
        XCTAssertLessThanOrEqual(Float(turns.count) / 120, Self.settledBefore + 0.5)
        for (a, b) in zip(turns, turns.dropFirst()) { XCTAssertLessThan(abs(b - a), 0.06, "no jump") }
    }
    /// Seconds from the puzzle leaving its place until it was still, before it swung.
    private static let settledBefore: Float = 0.56

    func test_itSwingsEveryTime() {
        var (world, _, _) = rise()
        for _ in 0..<2 {
            world.putBack()
            _ = world.runOut()
            world.takeUp(2)
            var most: Float = 0
            for _ in 0..<600 where world.step(1 / 120) { most = max(most, world.held?.turn ?? 0) }
            XCTAssertGreaterThan(most, 0.25)
        }
    }

    func test_aFingerTakesItOver_whereverItIs() {
        for frames in [4, 12, 24, 36, 60] {
            var world = Floors.world()
            _ = world.runOut()
            world.takeUp(2)
            while world.held == nil { world.step(1 / 120) }
            for _ in 0..<frames { world.step(1 / 120) }
            let was = world.held!.turn
            XCTAssertTrue(world.pressHand(at: middle(world)))
            world.turnHand(by: .zero)
            for _ in 0..<60 { world.step(1 / 120); XCTAssertEqual(world.held!.turn, was, accuracy: 1e-5) }
            world.turnHand(by: SIMD2(world.hand.radius * 0.3, 0))
            XCTAssertEqual(world.held!.turn, was + 0.3 / 0.92, accuracy: 0.01)
        }
    }

    func test_withLessMotion_itDoesNotSwing() {
        XCTAssertTrue(rise(calm: true).turns.allSatisfy { $0 == 0 })
    }

    // MARK: Its back

    /// Its back has a sheen to be played with, so it goes further than its back.
    func test_itTurnsPastItsBack_andComesHomeToThat() {
        var world = held()
        let past = Float(LongPlayer.numbers.hand.past)
        XCTAssertEqual(past, 0.7)
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(world.hand.radius * 9, 0))
        XCTAssertEqual(world.held!.turn, .pi + past, accuracy: 1e-4)
        XCTAssertTrue(world.held!.isOver, "and its front does not come round")
        world.letGoHand(speed: .zero, wasTap: false)
        world.run(3)
        XCTAssertEqual(world.held!.turn, .pi, accuracy: 0.02)
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(0, world.hand.radius * 9))
        XCTAssertEqual(world.held!.tip, Float(LongPlayer.numbers.hand.tips), accuracy: 1e-4)
    }
    func test_aBackThatIsReady_isThereBeforeItIsSeen() {
        var world = held()
        XCTAssertEqual(world.held!.back, 0)
        world.backReady = 2
        world.step(1 / 120)
        XCTAssertEqual(world.held!.back, 1)
        world.backReady = 1
        world.step(1 / 120)
        XCTAssertEqual(world.held!.back, 0, "another puzzle's is not this one's")
    }
    func test_aBackThatComesLate_comesUpOnTheClay_andAtOnceWithLessMotion() {
        for isCalm in [false, true] {
            var world = held()
            world.isCalm = isCalm
            world.turnOver()
            world.run(2)
            XCTAssertTrue(world.held!.isOver)
            world.backReady = 2
            XCTAssertTrue(world.step(1 / 120), "there is a frame to draw")
            if isCalm {
                XCTAssertEqual(world.held!.back, 1)
            } else {
                XCTAssertLessThan(world.held!.back, 0.1)
                world.run(Float(LongPlayer.numbers.hand.comes))
                XCTAssertEqual(world.held!.back, 1)
            }
            XCTAssertTrue(world.runOut())
        }
    }

    // MARK: How large its back is

    /// Follows one point's light from the eye, in at the dome and down to the foot (the crystal in the hand, seen
    /// straight on). The three numbers of the lens stand for this, so they change if the crystal's shape does.
    private func onTheFoot(off: Double, eye: Double) -> Double {
        let ball = FloorShapes.crystalBall
        let (radius, middle) = (Double(ball.radius), Double(ball.middle))
        let (z, long) = (eye + LongPlayer.numbers.held.middle, (1 + off * off).squareRoot())
        let (dx, dz) = (off / long, -1 / long)
        let over = z - middle
        let b = dz * over
        let t = -b - (b * b - over * over + radius * radius).squareRoot()
        let (x, y) = (dx * t, z + dz * t)
        let (nx, nz) = (x / radius, (y - middle) / radius)
        let (bends, c) = (1 / 1.5, -(nx * dx + nz * dz))
        let m = bends * c - (1 - bends * bends * (1 - c * c)).squareRoot()
        return x - (bends * dx + m * nx) / (bends * dz + m * nz) * y
    }
    func test_throughThisCrystal_theFrontIsAsLargeAsTheSharedNumbersSay() {
        let held = LongPlayer.numbers.held
        XCTAssertEqual(Double(FloorShapes.crystalHigh) * 0.42, held.middle, accuracy: 1e-6)
        for eye in [8.5, 12, 16, 17.3, 30] {
            for side in [0.3, 0.6, 0.8, 0.94, 1] {
                let foot = min(held.half, held.half * side / held.shows)
                var (low, high) = (0.0, 1.2 / eye)
                for _ in 0..<50 {
                    let off = (low + high) / 2
                    if onTheFoot(off: off, eye: eye) < foot { low = off } else { high = off }
                }
                let back = LongPlayer.heldHalf(LongPlayer.sides(rows: 1, cols: side), eye: eye, turn: .pi)
                XCTAssertEqual(back.wide * eye / (eye - held.middle) / (low * eye), 1, accuracy: 0.002, "\(side) from \(eye)")
            }
        }
    }

    /// Its corners go out over the crystal's rim. They stay on the smallest screen, and off the bell.
    func test_theBacksCorners_stayOnTheScreen_andOffTheBell_howeverItIsTurned() {
        let phones = [
            FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12),
            FloorFrame(size: SIMD2(393, 852), top: 116, left: 12, bottom: 146, right: 12),
            FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12),
            FloorFrame(size: SIMD2(1032, 1376), top: 116, left: 12, bottom: 132, right: 12),
        ]
        for phone in phones {
            for (cols, rows) in [(15, 15), (5, 5), (13, 21), (21, 13), (21, 21)] {
                let stone = FloorStone(number: 1, x: -7, y: 12, cols: cols, rows: rows)
                var world = FloorWorld(plan: FloorPlan([stone]), tones: [])
                world.frame = phone
                _ = world.runOut()
                world.takeUp(0)
                world.run(3)
                _ = world.pressHand(at: world.hand.middle)
                let bell = world.bellSeen
                for turn in stride(from: Float.pi / 2 + 0.05, through: .pi + 0.7, by: 0.1) {
                    for tip in [Float(-0.5), -0.25, 0, 0.25, 0.5] {
                        world.turnHand(by: SIMD2(turn * 0.92, tip * 1.5) * world.hand.radius)
                        XCTAssertEqual(world.held!.turn, turn, accuracy: 1e-3)
                        for corner in world.backCorners {
                            let what = "\(cols) by \(rows) on \(phone.size), \(turn), \(tip): \(corner)"
                            // Three points clear of the edge where it is tipped as far as it goes.
                            XCTAssertGreaterThan(corner.x, 3, what)
                            XCTAssertLessThan(corner.x, phone.size.x - 3, what)
                            XCTAssertGreaterThan(corner.y, 60, what)
                            XCTAssertLessThan(corner.y, bell.at.y - bell.radius * FloorBell.tall - 8, what)
                        }
                    }
                }
            }
        }
    }
}
