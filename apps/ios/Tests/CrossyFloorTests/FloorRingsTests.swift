import XCTest
import simd

@testable import CrossyFloor

/// The months of a floor: none at rest, one under a slow hand, and none for a hand that is about something else.
final class FloorRingsTests: XCTestCase {
    /// So many puzzles, thirteen to a month, the last of them in the last month.
    private func world(_ count: Int = 40, each: Int = 13, calm: Bool = false, animals: [Int] = [], late: [Int: Int] = [:]) -> FloorWorld {
        let plan = Floors.crew(count)
        var world = Floors.world(plan, animals: animals.map { .init(kind: "k\($0)", slab: $0, spot: plan.slabs[$0].middle) })
        world.isCalm = calm
        world.setMonths((0..<count).map { late[$0] ?? $0 / each })
        _ = world.runOut()
        _ = world.takeTold()
        return world
    }
    private func months(_ told: [FloorTold]) -> Int { told.filter { $0 == .month }.count }
    /// A finger takes the crystal in a straight line, at so many points a second. What was felt, and the most of the light
    /// that went down on the way.
    @discardableResult
    private func slide(_ world: inout FloorWorld, to: SIMD2<Float>, speed: Float) -> (told: [FloorTold], down: Float) {
        let (from, scale) = (world.crystal.at, world.camera.scale)
        world.press(at: from)
        let n = max(1, Int(simd_distance(from, to) * scale / speed * 120))
        var (told, down): ([FloorTold], Float) = ([], 0)
        for i in 1...n {
            world.drag(to: from + (to - from) * Float(i) / Float(n))
            told += world.run(1 / 120)
            down = max(down, world.rings.down)
        }
        return (told, down)
    }
    /// Where each puzzle's light is, seen: against what it has at rest.
    private func light(_ world: FloorWorld, _ index: Int) -> Float { world.ringLight(index) * (1 - world.dim) }
    private func isAtRest(_ world: FloorWorld) -> Bool {
        world.rings.month == nil && world.rings.down == 0 && world.dim == 0
            && world.plan.slabs.indices.allSatisfy { world.ringLight($0) == 1 && world.ringColour($0) == 0 }
    }

    // MARK: At rest

    func test_atRestTheFloorIsAsItWas() {
        for count in [3, 40, 200] {
            var world = world(count)
            XCTAssertTrue(isAtRest(world))
            world.send(to: count - 1)
            XCTAssertTrue(world.runOut())
            XCTAssertTrue(isAtRest(world), "the crystal stands on a puzzle, and no hand is on it")
        }
    }

    // MARK: A slow hand

    func test_aSlowCrystal_letsTheLightsDownOnEveryMonthButItsOwn() {
        for isDark in [false, true] {
            var world = world(200)
            world.isDark = isDark
            slide(&world, to: world.plan.slabs[150].middle, speed: 100)
            world.run(0.6)
            XCTAssertEqual(world.rings.month, 150 / 13)
            for index in world.plan.slabs.indices {
                if index / 13 == 150 / 13 {
                    XCTAssertGreaterThanOrEqual(light(world, index), 0.99, "\(index) has all of its light")
                } else {
                    XCTAssertLessThan(light(world, index), 0.4, "\(index)")
                }
            }
            XCTAssertGreaterThan(world.dim, 0.1, "the ground and the table with them")
        }
    }

    func test_aHandThatStops_afterAQuickWay_hasItsMonthAMomentLater() {
        var world = world()
        slide(&world, to: world.plan.slabs[20].middle, speed: 1400)
        XCTAssertNil(world.rings.month)
        world.run(0.5)
        XCTAssertEqual(world.rings.month, 20 / 13)
        XCTAssertTrue(world.runOut(), "and nothing is drawn while that hand keeps still")
        XCTAssertEqual(world.rings.month, 20 / 13)
        XCTAssertEqual(world.rings.down, 1)
    }

    func test_goingOn_theMonthChanges_oneAtATime_withATickForEach() {
        var world = world(200)
        slide(&world, to: world.plan.slabs[190].middle, speed: 100)
        world.run(0.5)
        let first = world.rings.month
        let (told, _) = slide(&world, to: world.plan.slabs[100].middle, speed: 100)
        let after = world.run(0.6)
        XCTAssertNotEqual(world.rings.month, first)
        XCTAssertEqual(world.rings.month, 100 / 13)
        XCTAssertGreaterThan(months(told + after), 0)
    }

    /// Two months lie side by side under a hand that goes over them quickly, and neither may flicker.
    func test_aMonthThatIsOnlyPassed_doesNotShow() {
        var world = world(200, each: 1)
        slide(&world, to: world.plan.slabs[190].middle, speed: 100)
        world.run(0.5)
        XCTAssertNotNil(world.rings.month)
        let far = simd_distance(world.plan.slabs[190].middle, world.plan.slabs[180].middle)
        let seconds = far * world.camera.scale / 400
        let (told, _) = slide(&world, to: world.plan.slabs[180].middle, speed: 400)
        XCTAssertLessThanOrEqual(Float(months(told)), seconds / world.rings.numbers.changes + 1)
    }

    func test_letGo_itLeavesAMomentAfter() {
        var world = world()
        slide(&world, to: world.plan.slabs[20].middle, speed: 100)
        world.run(0.5)
        world.letGo(speed: .zero)
        world.run(world.rings.numbers.lingers * 0.8)
        XCTAssertEqual(world.rings.month, 20 / 13)
        world.run(0.2 + world.rings.numbers.goes * 2)
        XCTAssertTrue(isAtRest(world))
        XCTAssertTrue(world.runOut())
    }

    func test_comingAndGoing_canBeCutShort() {
        var world = world()
        slide(&world, to: world.plan.slabs[20].middle, speed: 1400)
        while world.rings.month == nil { world.run(1 / 120) }
        world.run(0.05)
        let half = world.rings.down
        XCTAssertGreaterThan(half, 0.2)
        XCTAssertLessThan(half, 0.95)
        world.letGo(speed: SIMD2(2000, 0))
        var last = half
        for _ in 0..<20 {
            world.run(1 / 120)
            XCTAssertLessThanOrEqual(world.rings.down, last, "from where it was, and straight back")
            last = world.rings.down
        }
        XCTAssertLessThan(last, half * 0.4)
    }

    // MARK: Not for a throw, nor for anything else

    func test_aQuickThrow_showsNothing_atAnyCount_norToWhoeverIsNew() {
        for (count, speed, isNew) in [(40, Float(900), false), (40, 2400, false), (200, 900, true), (200, 2400, true)] {
            var world = world(count)
            world.rings.isNew = isNew
            let way = simd_normalize(SIMD2<Float>(1, 0.8))
            let (_, down) = slide(&world, to: way * speed * 0.16 / world.camera.scale, speed: speed)
            world.letGo(speed: way * speed)
            XCTAssertEqual(down, 0)
            for _ in 0..<600 {
                world.run(1 / 120)
                XCTAssertEqual(world.rings.down, 0, "nor on its way over the floor")
            }
        }
    }

    /// Air hockey begins with a flick of the crystal, and a soft one is one too.
    func test_theWayIntoAirHockey_showsNothing() {
        for speed in [Float(300), 900, 2200] {
            var world = world()
            world.hockeyRoom = (top: 62, bottom: 34)
            world.open(hockey: true, isOut: false)
            // Off a puzzle: from the table a soft one only goes back to its seat.
            world.send(to: 9)
            _ = world.runOut()
            let way = simd_normalize(SIMD2<Float>(1, 0.8))
            var (_, most) = slide(&world, to: world.crystal.at + way * speed * 0.14 / world.camera.scale, speed: speed)
            world.letGo(speed: way * speed)
            for _ in 0..<720 {
                world.run(1 / 120)
                most = max(most, world.rings.down)
            }
            XCTAssertNotNil(world.mallets, "\(speed)")
            world.takeMallet(finger: nil)
            for _ in 0..<240 {
                world.run(1 / 120)
                most = max(most, world.rings.down)
            }
            XCTAssertEqual(most, 0, "\(speed)")
        }
    }
    /// Lit when the mallet is taken, the lights are up again before the wall is.
    func test_theLightsAreUp_beforeTheWallIs() {
        var world = world()
        world.hockeyRoom = (top: 62, bottom: 34)
        world.open(hockey: true, isOut: true)
        slide(&world, to: world.plan.slabs[20].middle, speed: 100)
        world.run(0.5)
        world.letGo(speed: .zero)
        XCTAssertEqual(world.rings.down, 1, accuracy: 0.01)
        world.takeMallet(finger: nil)
        world.run(0.6)
        XCTAssertTrue(world.hockey != nil && world.rings.down == 0)
    }

    func test_anAnimalBeingPickedUp_bringsNoMonth() {
        var world = world(40, animals: [2])
        let from = world.plan.slabs[2].middle
        world.send(to: world.plan.closest(to: from + SIMD2(2.4, 0))!)
        _ = world.runOut()
        // It was in the way of that one.
        (world.herd[0].at, world.herd[0].speed, world.herd[0].isSliding, world.herd[0].goesHome) = (from, .zero, false, false)
        _ = world.takeTold()
        let (told, down) = slide(&world, to: from - SIMD2(0.4, 0), speed: 330)
        XCTAssertTrue(told.contains(.climbs))
        XCTAssertEqual(down, 0)
        while let rider = world.rider, world.herd[rider].up < 0.9 {
            world.run(1 / 120)
            XCTAssertEqual(world.rings.down, 0, "not while it climbs")
        }
        world.run(0.6)
        XCTAssertEqual(world.rings.down, 1, accuracy: 0.05, "and then it is a hand that rests")
    }

    func test_aPuzzleTakenUp_orAll_playing_takesTheMonthAway() {
        var world = world()
        slide(&world, to: world.plan.slabs[20].middle, speed: 100)
        world.run(0.5)
        world.letGo(speed: .zero)
        world.takeUp(20)
        world.run(0.5)
        XCTAssertEqual(world.rings.down, 0)
        world.putBack()
        _ = world.runOut()
        slide(&world, to: .zero, speed: 200)
        world.letGo(speed: .zero)
        while world.playing == nil { world.run(1 / 120) }
        world.run(0.5)
        XCTAssertEqual(world.rings.down, 0)
        XCTAssertNil(world.rings.month)
    }

    func test_aPress_isNotAHandThatRests() {
        var world = world()
        world.send(to: 20)
        _ = world.runOut()
        world.press(at: world.crystal.at)
        world.run(0.39)
        XCTAssertEqual(world.rings.down, 0, "a press is as long as four tenths of a second")
        world.run(0.4)
        XCTAssertEqual(world.rings.month, 20 / 13)
    }

    /// Somebody presses the crystal, waits, and throws it.
    func test_aThrowAfterAShortRest_showsNothing() {
        for wait in [Float(0.1), 0.25, 0.39] {
            var world = world()
            world.press(at: .zero)
            world.run(wait)
            let way = simd_normalize(SIMD2<Float>(1, 0.8))
            let from = world.crystal.at
            for i in 1...18 {
                world.drag(to: from + way * 1200 / world.camera.scale * Float(i) / 120)
                world.run(1 / 120)
                XCTAssertEqual(world.rings.down, 0, "\(wait)")
            }
            world.letGo(speed: way * 1200)
            for _ in 0..<240 {
                world.run(1 / 120)
                XCTAssertEqual(world.rings.down, 0, "\(wait)")
            }
        }
    }

    // MARK: The table

    func test_aHandOnTheTable_orItsRim_hasTheMonthThatStandsAt() {
        for isRim in [false, true] {
            var world = world()
            if isRim {
                world.raiseTable(true)
                _ = world.runOut()
                world.takeTable(at: world.tableSeen.at + SIMD2(0, world.tableSeen.radius * 0.8))
            } else {
                world.press(at: .zero)
            }
            world.run(0.7)
            XCTAssertEqual(world.rings.month, 39 / 13, isRim ? "the rim" : "the crystal in its place")
        }
        var world = world()
        world.rings.numbers.isLifted = true
        world.press(at: .zero)
        world.run(1)
        XCTAssertNil(world.rings.month, "unless it has to be lifted")
    }

    func test_theRimTurnedBack_goesFromMonthToMonth_andOneThrownShowsNothing() {
        var world = world(36, each: 12)
        world.raiseTable(true)
        _ = world.runOut()
        let still = world
        func rim(_ angle: Float) -> SIMD2<Float> {
            still.tableSeen.at + SIMD2(-sin(angle), cos(angle)) * still.tableSeen.radius * 0.8
        }
        var (angle, seen): (Float, [Int]) = (0, [])
        world.takeTable(at: rim(0))
        for _ in 0..<Int(5 * 120) {
            angle -= 3 / 120
            world.turnTable(to: rim(angle))
            world.run(1 / 120)
            if let month = world.rings.month, month != seen.last { seen.append(month) }
        }
        XCTAssertEqual(seen, [2, 1, 0], "each once, back in time")
        world.letGoTable(at: rim(angle), speed: .zero)
        _ = world.runOut()
        XCTAssertTrue(isAtRest(world))

        angle = 0
        world.raiseTable(true)
        _ = world.runOut()
        world.takeTable(at: rim(0))
        for _ in 0..<18 {
            angle -= 18 / 120
            world.turnTable(to: rim(angle))
            world.run(1 / 120)
            XCTAssertEqual(world.rings.down, 0)
        }
        world.letGoTable(at: rim(angle), speed: SIMD2(1800, 0))
        for _ in 0..<600 {
            world.run(1 / 120)
            XCTAssertEqual(world.rings.down, 0)
        }
    }

    // MARK: Which month

    func test_oneThatJoinedLate_isOfTheMonthItWasSolvedIn_whereverItLies() {
        var world = world(40, late: [37: 0])
        slide(&world, to: world.plan.slabs[39].middle, speed: 100)
        world.run(0.6)
        XCTAssertLessThan(light(world, 37), 0.4, "it lies among the last and is not one of them")
        world.letGo(speed: .zero)
        slide(&world, to: world.plan.slabs[37].middle, speed: 100)
        world.run(0.8)
        XCTAssertEqual(world.rings.month, 0)
        XCTAssertGreaterThanOrEqual(light(world, 2), 0.99)
    }

    func test_whereEveryPuzzleIsOfOneMonth_nothingIsToldApart() {
        var world = world(3)
        let (_, down) = slide(&world, to: world.plan.slabs[2].middle, speed: 100)
        let told = world.run(1)
        XCTAssertEqual(down, 0)
        XCTAssertEqual(months(told), 0)
        XCTAssertTrue(isAtRest(world))
        XCTAssertTrue(world.runOut(), "and nothing waits to be drawn")
    }

    // MARK: Without a hand

    func test_aMonthCanBeShownWithoutAHand_untilThereIsOne() {
        var world = world()
        world.showMonth(1)
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.rings.month, 1)
        XCTAssertEqual(world.rings.down, 1)
        XCTAssertGreaterThanOrEqual(light(world, 14), 0.99)
        world.run(3)
        XCTAssertEqual(world.rings.month, 1, "it stays")
        world.takeUp(14)
        world.run(1)
        XCTAssertNil(world.rings.month)
        XCTAssertEqual(world.rings.down, 0)
    }

    // MARK: Less motion, and whoever is new

    func test_withLessMotion_onlyTheLightChanges() {
        var world = world(calm: true)
        slide(&world, to: world.plan.slabs[20].middle, speed: 100)
        world.run(1)
        XCTAssertEqual(world.rings.month, 20 / 13)
        for index in world.plan.slabs.indices {
            XCTAssertEqual(world.lies(index).high, 0, accuracy: 1e-3)
            XCTAssertEqual(world.lies(index).size, 1)
        }
    }

    func test_whoeverIsNew_seesAMonthSooner_andForLonger_once() {
        var world = world()
        world.rings.isNew = true
        slide(&world, to: world.plan.slabs[30].middle, speed: 190)
        XCTAssertNotNil(world.rings.month, "faster than a slow hand is for anybody else")
        world.letGo(speed: .zero)
        world.run(world.rings.numbers.lingers * 2)
        XCTAssertNotNil(world.rings.month)
        XCTAssertTrue(world.runOut())
        XCTAssertFalse(world.rings.isNew)
        slide(&world, to: world.plan.slabs[20].middle, speed: 190)
        XCTAssertNil(world.rings.month)
    }

    func test_theTickOfAMonth_isLowerAndSofterThanAJoint_andNotHeard() {
        let (month, joint, night) = (FloorFeel.taps(for: .month), FloorFeel.taps(for: .joint(0.5)), FloorFeel.taps(for: .night))
        XCTAssertEqual(month.count, 1)
        XCTAssertLessThan(month[0].sharpness, joint[0].sharpness / 2)
        XCTAssertGreaterThan(month[0].intensity, night[0].intensity)
        XCTAssertGreaterThan(month[0].after, 0)
        var sounds = FloorSounds(isOn: true)
        XCTAssertNil(sounds.hear(.month, note: 0, at: 1))
    }
}
