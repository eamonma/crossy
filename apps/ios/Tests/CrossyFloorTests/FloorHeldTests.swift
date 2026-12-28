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

    /// Its back has a sheen to be played with, so it stays with the finger past that, and comes home when it is let go.
    func test_itTurnsPastItsBack_andComesHomeToThat() {
        var world = held()
        world.turnOver()
        world.run(3)
        for past in [Float(0.7), -0.7, 0.95, -0.95] {
            _ = world.pressHand(at: middle(world))
            world.turnHand(by: SIMD2(world.hand.radius * 0.92 * past, 0))
            XCTAssertEqual(world.held!.turn, .pi + past, accuracy: 1e-4)
            world.letGoHand(speed: .zero, wasTap: false)
            world.run(3)
            XCTAssertEqual(world.held!.turn, .pi, accuracy: 0.02, "from \(past)")
        }
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(0, world.hand.radius * 9))
        XCTAssertEqual(world.held!.tip, Float(LongPlayer.numbers.hand.tips), accuracy: 1e-4)
    }

    // MARK: Tipped, whichever side shows

    /// Up and down is the reader's own up and down all the way round, so what is under the finger goes with it.
    func test_itTipsWithTheFinger_whicheverSideShows_andAllTheWayRound() {
        var world = held()
        let right = FloorCamera.axes.right
        for turn in stride(from: Float(0), through: 2 * .pi, by: 0.2) {
            for tip in [Float(-0.4), 0.3] {
                world.held!.turn = turn
                world.held!.tip = 0
                let level = world.crystalPose.turn
                world.held!.tip = tip
                let by = world.crystalPose.turn * level.inverse
                let about = by.angle > .pi ? -by.axis : by.axis
                let far = by.angle > .pi ? 2 * .pi - by.angle : by.angle
                XCTAssertEqual(far, abs(tip), accuracy: 1e-3, "turned \(turn)")
                XCTAssertGreaterThan(simd_dot(about, right) * (tip < 0 ? -1 : 1), 0.999, "turned \(turn), tipped \(tip)")
            }
        }
    }

    // MARK: Round, either way

    private func back() -> FloorWorld {
        var world = held()
        world.turnOver()
        world.run(3)
        return world
    }
    /// Turned under a finger by so much, let go at so many points a second, and left until it is still.
    private func go(_ world: inout FloorWorld, by radians: Float, speed: Float = 0) {
        let reach = world.hand.radius * 0.92
        _ = world.pressHand(at: middle(world))
        for step in 1...10 {
            world.turnHand(by: SIMD2(radians * Float(step) / 10 * reach, 0))
            world.step(1 / 120)
        }
        world.letGoHand(speed: SIMD2(speed, 0), wasTap: false)
        world.run(4)
    }

    func test_fromItsBack_draggedOrThrownOn_itGoesOnRound_andTheOtherWayItGoesBackAsItCame() {
        for (radians, speed) in [(Float(1.3), Float(0)), (0.5, 900), (2.2, 300), (-1.3, 0), (-0.5, -900), (-2.2, -300)] {
            var world = back()
            let was = world.held!.turn
            let reach = world.hand.radius * 0.92
            _ = world.pressHand(at: middle(world))
            world.turnHand(by: SIMD2(radians * reach, 0))
            world.letGoHand(speed: SIMD2(speed, 0), wasTap: false)
            // One way all along: it never turns back over what it has gone.
            var (last, gone) = (world.crystalPose.turn, radians)
            for _ in 0..<480 {
                world.step(1 / 120)
                let now = world.crystalPose.turn
                let by = (now * last.inverse).act(SIMD3<Float>(0, 0, 1))
                gone += asin(max(-1, min(1, by.x)))
                last = now
            }
            XCTAssertEqual(gone, radians > 0 ? .pi : -.pi, accuracy: 0.12, "\(radians) at \(speed), from \(was)")
            XCTAssertFalse(world.held!.isOver)
            XCTAssertEqual(world.held!.turn, 0, accuracy: 0.01, "the front at rest, whichever way it came")
        }
    }

    /// The cases of design/crews/PUZZLE-IN-HAND.md.
    func test_whereItComesToRest_isAsTheRulesSay() {
        enum Rest { case front, back }
        let cases: [(isBack: Bool, turned: Float, speed: Float, rest: Rest)] = [
            (false, 0.75, 0, .front), (false, 0.85, 0, .back), (false, 0.5, 2, .back), (false, 0.9, -1, .front),
            (true, 0.95, 0, .back), (true, 1.05, 0, .front), (true, 0.5, 3.5, .front), (true, -1.05, 0, .front),
            (true, -0.5, -3.5, .front), (true, 1.2, -2, .back),
        ]
        for one in cases {
            var world = one.isBack ? back() : held()
            let radius = world.hand.radius
            _ = world.pressHand(at: middle(world))
            world.turnHand(by: SIMD2(one.turned * 0.92 * radius, 0))
            let was = world.held!.turn
            world.letGoHand(speed: SIMD2(one.speed * radius, 0), wasTap: false)
            let isRound = one.isBack && one.turned > 0 && one.rest == .front
            XCTAssertEqual(world.held!.turn, isRound ? was - 2 * .pi : was, accuracy: 1e-4, "\(one)")
            world.run(4)
            XCTAssertEqual(world.held!.turn, one.rest == .back ? .pi : 0, accuracy: 0.02, "\(one)")
        }
    }

    /// Nothing is left of the way it came: a turn to the left takes the squares off as ever.
    func test_theFrontFromTheFarSide_isTheFrontAtRestInEveryRespect() {
        var world = back()
        go(&world, by: 1.4)
        XCTAssertTrue(world.runOut())
        var fresh = held()
        XCTAssertTrue(fresh.runOut())
        for one in [\FloorHeld.turn, \.along, \.settled, \.effort, \.through] as [KeyPath<FloorHeld, Float>] {
            XCTAssertEqual(world.held![keyPath: one], fresh.held![keyPath: one], accuracy: 1e-4)
        }
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(-world.hand.radius * 0.55, 0))
        world.run(0.4)
        XCTAssertGreaterThan(world.held!.along, 0.2)
        XCTAssertLessThan(world.held!.along, 0.8)
        world.letGoHand(speed: .zero, wasTap: false)
        world.run(4)
        go(&world, by: 1.2)
        XCTAssertTrue(world.held!.isOver, "and to the right it goes over")
    }

    /// Taken again before it is still, a hair to the left of flat, it has every square until it is turned further.
    func test_takenWhileItComesRound_noSquareIsOff() {
        var world = back()
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(1.4 * 0.92 * world.hand.radius, 0))
        world.letGoHand(speed: .zero, wasTap: false)
        while world.held!.turn < -0.5 { world.step(1 / 120) }
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(1, 0))
        world.run(0.3)
        XCTAssertEqual(world.held!.along, 1)
        XCTAssertFalse(world.held!.isBeingPlayed)
        world.turnHand(by: SIMD2(-world.hand.radius * 0.5, 0))
        world.run(0.3)
        XCTAssertLessThan(world.held!.along, 0.8)
    }

    func test_halfway_restsNowhere() {
        for turned in stride(from: Float(0.1), through: 2.3, by: 0.2) {
            for speed in [Float(-900), -200, 0, 200, 900] {
                for isBack in [false, true] {
                    var world = isBack ? back() : held()
                    go(&world, by: turned, speed: speed)
                    let turn = world.held!.turn
                    XCTAssertTrue(abs(turn) < 0.02 || abs(turn - .pi) < 0.02, "\(turned) at \(speed): \(turn)")
                }
            }
        }
    }
    /// It goes on at the hand's own speed.
    func test_letGo_itGoesOnAtTheSpeedOfTheHand() {
        var world = held()
        _ = world.pressHand(at: middle(world))
        let reach = world.hand.radius * 0.92
        world.turnHand(by: SIMD2(reach * 0.9, 0))
        world.letGoHand(speed: SIMD2(reach * 5, 0), wasTap: false)
        let was = world.held!.turn
        world.step(1 / 240)
        XCTAssertEqual((world.held!.turn - was) * 240, 5, accuracy: 0.8)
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

    // MARK: Home

    /// Everything that is seen of the puzzle: where its middle is on the screen, how wide it is there, how far off flat
    /// it lies, and how dark its shade is.
    private struct Seen {
        let at: SIMD2<Float>
        let wide: Float
        let level: Float
        let shade: Float
    }
    private func seen(_ world: FloorWorld, _ slab: Int) -> Seen {
        let one = world.lying(slab)
        let half = max(world.plan.slabs[slab].size.x, world.plan.slabs[slab].size.y) / 2 * one.size
        let ends = [-half, half].map { world.camera.see(one.at + one.turn.act(SIMD3($0, 0, 0)), in: world.frame).at }
        let level = acos(max(-1, min(1, one.turn.act(SIMD3<Float>(0, 0, 1)).z)))
        return Seen(at: (ends[0] + ends[1]) / 2, wide: simd_distance(ends[0], ends[1]), level: level, shade: one.shade)
    }
    /// From being put back until a moment after it is down.
    private func home(_ world: inout FloorWorld, _ slab: Int) -> (seen: [Seen], lands: [Int], seconds: Float) {
        var (all, lands, count) = ([seen(world, slab)], [Int](), 0)
        world.putBack()
        for frame in 0..<400 {
            let told: [FloorTold]
            world.step(1 / 120)
            told = world.takeTold()
            if told.contains(where: { if case .lands = $0 { true } else { false } }) { lands.append(frame) }
            all.append(seen(world, slab))
            if world.held != nil { count = frame + 1 }
            if world.held == nil, frame > count + 30 { break }
        }
        return (all, lands, Float(count) / 120)
    }

    /// No step anywhere, and least of all at the end: each thing slows to a stand where it was before it was taken up.
    func test_putBack_itIsOneMovement_fromItsFrontAndItsBack() {
        for slab in 0..<4 {
            for isBack in [false, true] {
                var world = held(slab)
                if isBack {
                    world.turnOver()
                    world.run(3)
                }
                let (all, lands, seconds) = home(&world, slab)
                let what = "\(slab), \(isBack ? "back" : "front")"
                XCTAssertNil(world.held, what)
                XCTAssertGreaterThan(seconds, 0.4, what)
                XCTAssertLessThan(seconds, 0.6, what)
                XCTAssertEqual(lands.count, 1, what)
                for (kind, value, step, end) in [
                    ("where", { $0.at.x } as (Seen) -> Float, Float(12), Float(0.45)), ("where, down", { $0.at.y }, 12, 0.45),
                    ("wide", { $0.wide }, 45, 0.45), ("level", { $0.level }, 0.2, 0.01), ("shade", { $0.shade }, 0.2, 0.03),
                ] {
                    let speeds = zip(all, all.dropFirst()).map { value($1) - value($0) }
                    let jerks = zip(speeds, speeds.dropFirst()).map { abs($1 - $0) }
                    XCTAssertLessThan(speeds.map(abs).max()!, step, "\(what): \(kind)")
                    XCTAssertLessThan(jerks.max()!, step * 0.45, "\(what): \(kind) goes evenly")
                    let last = Int(seconds * 120)
                    XCTAssertLessThan(speeds[(last - 3)...].map(abs).max()!, end, "\(what): \(kind) comes to a stand")
                }
                if !isBack {
                    // Smaller, or larger, and never first the one and then the other.
                    let (from, to) = (all.first!.wide, all.last!.wide)
                    for (one, next) in zip(all, all.dropFirst()) {
                        XCTAssertGreaterThan((next.wide - one.wide) * (to - from), -0.4 * abs(to - from), "\(what): one way")
                    }
                }
                XCTAssertTrue(world.runOut(), what)
                XCTAssertLessThan(all.last!.level, 0.02)
            }
        }
    }
    /// From its back it is flat before it is down, and never through the floor.
    func test_fromItsBack_itIsFlatBeforeItIsDown() {
        var world = back()
        world.putBack()
        while world.held != nil {
            let (pose, turn) = (world.crystalPose, world.crystalPose.turn)
            let reach = (1 - pow(turn.act(SIMD3<Float>(0, 0, 1)).z, 2)).squareRoot()
            XCTAssertGreaterThan(pose.at.z - reach * pose.size, -0.02, "at \(world.held!.up)")
            world.step(1 / 120)
        }
    }
    func test_putBack_itStartsFromTheSpeedTheHandLeftItWith() {
        var world = held()
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(40, 60))
        world.letGoHand(speed: SIMD2(400, 500), wasTap: false)
        world.step(1 / 240)
        let (turn, tip) = (world.held!.turn, world.held!.tip)
        world.step(1 / 240)
        let was = SIMD2(world.held!.turn - turn, world.held!.tip - tip)
        world.putBack()
        let from = SIMD2(world.held!.turn, world.held!.tip)
        world.step(1 / 240)
        let now = SIMD2(world.held!.turn, world.held!.tip) - from
        XCTAssertEqual(now.x, was.x, accuracy: abs(was.x) * 0.25)
        XCTAssertEqual(now.y, was.y, accuracy: abs(was.y) * 0.25)
    }
    /// With some of its squares off, or given under two fingers, it is whole and as large as ever when it is down.
    func test_putBack_itsSquaresAndItsSizeAreHomeBeforeItIs() {
        var world = held()
        _ = world.pressHand(at: middle(world))
        world.turnHand(by: SIMD2(-world.hand.radius * 0.8, 0))
        world.run(0.5)
        XCTAssertLessThan(world.held!.along, 0.4)
        world.letGoHand(speed: .zero, wasTap: false)
        var last = (world.held!.along, world.held!.settled)
        world.putBack()
        while let now = world.held {
            XCTAssertGreaterThanOrEqual(now.along, last.0 - 1e-5)
            XCTAssertLessThan(now.settled - last.1, 0.06)
            last = (now.along, now.settled)
            world.step(1 / 120)
        }
        XCTAssertEqual(last.0, 1, accuracy: 0.01)
        XCTAssertEqual(last.1, 1, accuracy: 0.01)

        world = held()
        world.pinchHand(by: 1.4)
        world.run(0.1)
        let radius = world.hand.radius
        world.putBack()
        XCTAssertEqual(world.hand.radius, radius, accuracy: 0.01, "it does not shrink at once")
    }
    func test_takenUpAgainHalfWay_itTurnsRoundThere() {
        for frames in [6, 20, 40, 50] {
            var world = frames % 40 == 0 ? back() : held()
            world.putBack()
            for _ in 0..<frames { world.step(1 / 120) }
            guard let going = world.held else { return XCTFail("\(frames) frames, and it is down") }
            let (up, was) = (going.up, seen(world, 2))
            world.takeUp(2)
            world.step(1 / 120)
            XCTAssertEqual(world.held!.up, up, accuracy: 0.08)
            XCTAssertLessThan(abs(seen(world, 2).wide - was.wide), 45)
            world.run(3)
            XCTAssertEqual(world.held!.up, 1, accuracy: 0.01)
            XCTAssertEqual(world.held!.turn, 0, accuracy: 0.02)
            XCTAssertFalse(world.held!.isReleased)
            world.putBack()
            world.run(2)
            XCTAssertNil(world.held)
        }
    }
    /// On its way on round from its back it is still the far side that a finger has: it does not jump, and none of its
    /// squares come off.
    func test_takenHoldOf_whileItGoesOnRound_itStaysUnderTheFinger() {
        for frames in [2, 12, 24] {
            var world = back()
            let middle = world.hand.middle
            XCTAssertTrue(world.pressHand(at: middle))
            world.turnHand(by: SIMD2(world.hand.radius * 1.2, 0))
            world.letGoHand(speed: .zero, wasTap: false)
            for _ in 0..<frames { world.step(1 / 120) }
            let was = world.held!.turn
            XCTAssertTrue(world.pressHand(at: middle))
            world.turnHand(by: SIMD2(1, 0))
            let moved = remainder(world.held!.turn - was, 2 * .pi)
            XCTAssertEqual(moved, 0, accuracy: 0.05, "\(frames) frames on")
            XCTAssertFalse(world.held!.isPlayed)
            world.letGoHand(speed: .zero, wasTap: false)
            world.run(3)
            XCTAssertEqual(world.held!.along, 1)
            XCTAssertEqual(remainder(world.held!.turn, .pi), 0, accuracy: 0.02, "it rests on a side")
        }
    }
    /// A finger may catch it on its way down.
    func test_onItsWayDown_aFingerOnItIsOnIt_andOneBesideItIsNot() {
        var world = held()
        XCTAssertFalse(world.isFalling(at: middle(world)), "it is in the hand")
        world.putBack()
        for frames in [10, 25] {
            for _ in 0..<frames { world.step(1 / 120) }
            let ends = seen(world, 2)
            XCTAssertTrue(world.isFalling(at: ends.at))
            XCTAssertFalse(world.isFalling(at: ends.at + SIMD2(ends.wide * 1.2, 0)))
        }
        world.run(2)
        XCTAssertFalse(world.isFalling(at: world.onScreen(world.crystal.at)))
    }
    func test_withLessMotion_itComesHomeWithNoSwing_flatAndOnce() {
        var world = held()
        world.isCalm = true
        world.turnOver()
        world.run(3)
        world.putBack()
        var (last, lands) = ((world.held!.up, abs(world.held!.turn)), 0)
        while let now = world.held {
            XCTAssertLessThanOrEqual(now.up, last.0 + 1e-5)
            XCTAssertLessThanOrEqual(abs(now.turn), last.1 + 1e-5)
            last = (now.up, abs(now.turn))
            world.step(1 / 120)
            lands += world.takeTold().filter { if case .lands = $0 { true } else { false } }.count
        }
        XCTAssertEqual(lands, 1)
        XCTAssertLessThan(last.1, 0.02)
        XCTAssertTrue(world.runOut())
    }
    /// It is the same thing in the glass as on the floor, taken up as well as put back.
    func test_takenUp_itLeavesItsPlaceWithNoStep() {
        for slab in 0..<4 {
            var world = Floors.world()
            _ = world.runOut()
            world.takeUp(slab)
            while world.held == nil { world.step(1 / 120) }
            var last = seen(world, slab)
            let laid = max(world.plan.slabs[slab].size.x, world.plan.slabs[slab].size.y) * world.camera.scale
            XCTAssertEqual(last.wide, laid, accuracy: laid * 0.15)
            for _ in 0..<12 {
                world.step(1 / 120)
                let now = seen(world, slab)
                XCTAssertLessThan(abs(now.wide - last.wide), 30, "\(slab)")
                last = now
            }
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
