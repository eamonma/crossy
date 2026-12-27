import XCTest
import simd

@testable import CrossyFloor

/// The table under a finger: only its own angle answers that at once, and everything else keeps still.
final class FloorTableTests: XCTestCase {
    private static let crews = [1, 3, 8, 25, 200]

    private struct Frame {
        let at: SIMD2<Float>
        let radius: Float
        let finger: Float
        let turn: Float
        let shown: Int
        let ticks: Int
    }
    private func ticks(_ told: [FloorTold]) -> Int { told.filter { $0 == .night }.count }

    private func up(_ count: Int, calm: Bool = false) -> FloorWorld {
        var world = Floors.world(Floors.crew(count))
        world.isCalm = calm
        _ = world.runOut()
        world.raiseTable(true)
        _ = world.runOut()
        _ = world.takeTold()
        return world
    }
    /// Where on the screen the rim is, so far round from the reader's side.
    private func rim(_ world: FloorWorld, _ angle: Float) -> SIMD2<Float> {
        let on = SIMD2(cos(angle + .pi / 2), sin(angle + .pi / 2)) * world.table.radius * 0.8
        return world.onScreen(on, high: world.table.top)
    }
    /// A finger on the rim, taken round at so many radians a second.
    private func turned(_ world: inout FloorWorld, by speed: Float, for seconds: Float) -> [Frame] {
        let still = world
        var angle: Float = 0
        world.takeTable(at: rim(still, angle))
        return (0..<Int(seconds * 120)).map { _ in
            angle += speed / 120
            world.turnTable(to: rim(still, angle))
            world.step(1 / 120)
            let seen = world.tableSeen
            return Frame(
                at: seen.at, radius: seen.radius, finger: angle, turn: world.turning.turn, shown: world.shown,
                ticks: ticks(world.takeTold()))
        }
    }

    // MARK: Still

    func test_aFingerGoingRoundSteadily_turnsTheTable_andMovesNothingElse() {
        for count in Self.crews {
            var world = up(count)
            let was = world
            let far = min(Float(count) / 12 * 2 * .pi, 6)
            let frames = turned(&world, by: -1.6, for: far / 1.6)
            for (index, frame) in frames.enumerated() {
                XCTAssertLessThan(simd_distance(frame.at, was.tableSeen.at), 0.1, "\(count): its middle, frame \(index)")
                XCTAssertEqual(frame.radius, was.tableSeen.radius, accuracy: 0.1, "\(count): its size, frame \(index)")
            }
            XCTAssertEqual(world.camera, was.camera, "\(count): the view")
            for (a, b) in zip(frames, frames.dropFirst()).dropFirst(3) {
                XCTAssertEqual(b.turn - a.turn, b.finger - a.finger, accuracy: 1e-3, "\(count): as fast as the finger")
            }
            XCTAssertEqual(frames.last!.turn, frames.last!.finger, accuracy: 0.02, "\(count): and as far")
            XCTAssertEqual(frames.map(\.ticks).reduce(0, +), count - world.shown, "\(count): a tick for each that went")
            XCTAssertEqual(world.shown, count - Int(((far / (2 * .pi) * 12) + 0.35).rounded(.down)), "\(count)")
        }
    }

    func test_aFingerHeldStill_withATrembleOfHalfAPoint_changesNothing() {
        for count in Self.crews {
            for far in [Float(0.2), 0.6, 0.7, 0.8] {
                var world = up(count)
                let still = world
                _ = turned(&world, by: -far / 12 * 2 * .pi, for: 1)
                world.run(1)
                _ = world.takeTold()
                let (turn, shown, here, camera) = (world.turning.turn, world.shown, world.here, world.camera)
                let finger = rim(still, -far / 12 * 2 * .pi)
                var told: [FloorTold] = []
                for frame in 0..<240 {
                    let a = Float(frame) * 2.4
                    world.turnTable(to: finger + SIMD2(cos(a), sin(a * 1.7)) * 0.35)
                    world.step(1 / 120)
                    told += world.takeTold()
                    XCTAssertEqual(world.turning.turn, turn, accuracy: 0.006)
                }
                XCTAssertEqual(ticks(told), 0, "\(count) at \(far)")
                XCTAssertEqual(world.shown, shown)
                XCTAssertEqual(world.here, here)
                XCTAssertEqual(world.camera, camera)
            }
        }
    }

    /// Between two, and trembling far more than a finger does.
    func test_aPuzzleThatHasGone_doesNotComeAndGo() {
        var world = up(8)
        let still = world
        world.takeTable(at: rim(still, 0))
        var told: [FloorTold] = []
        for frame in 0..<480 {
            let puzzles = -0.65 + 0.12 * sin(Float(frame) * 0.3)
            world.turnTable(to: rim(still, puzzles / 12 * 2 * .pi))
            world.step(1 / 120)
            told += world.takeTold()
        }
        XCTAssertEqual(ticks(told), 1)
        XCTAssertEqual(world.shown, 7)
        // On the very brink half a point may take one, and does not bring it back.
        for far in [Float(0.645), 0.65, 0.655, 0.66] {
            var world = up(8)
            _ = turned(&world, by: -far / 12 * 2 * .pi, for: 1)
            let before = 8 - world.shown
            let finger = rim(still, -far / 12 * 2 * .pi)
            var told: [FloorTold] = []
            for frame in 0..<480 {
                world.turnTable(to: finger + SIMD2(cos(Float(frame) * 2.4), sin(Float(frame) * 4.1)) * 0.35)
                world.step(1 / 120)
                told += world.takeTold()
            }
            XCTAssertLessThanOrEqual(before + ticks(told), 1, "\(far)")
        }
    }

    func test_aPuzzleGoesByItself_andNotUnderTheFinger() {
        var world = up(8)
        let frames = turned(&world, by: -0.7 / 12 * 2 * .pi, for: 1)
        XCTAssertEqual(frames.last?.shown, 7)
        XCTAssertGreaterThan(world.here[7], 0)
        world.run(0.3)
        XCTAssertEqual(world.here[7], 0, "with the finger where it was")
        XCTAssertEqual(world.here[6], 1)
    }

    func test_closeUp_itShowsAllOfTheFloorFirst_andOnlyThenTurns() {
        var world = up(8)
        world.raiseTable(false)
        _ = world.runOut()
        world.look(scale: 200, holding: .zero, under: world.frame.size / 2)
        XCTAssertTrue(world.isNear)
        let from = world.tableSeen.at + SIMD2(0, world.tableSeen.radius * 0.8)
        world.takeTable(at: from)
        for frame in 0..<120 where world.isNear {
            world.turnTable(to: from + SIMD2(Float(frame), 0))
            XCTAssertEqual(world.turning.turn, 0)
            world.step(1 / 120)
        }
        XCTAssertFalse(world.isNear)
        _ = world.run(1)
        let was = world
        _ = turned(&world, by: -1, for: 1)
        XCTAssertEqual(world.camera, was.camera)
        XCTAssertEqual(world.turning.turn, -1, accuracy: 0.03)
    }

    func test_twoFingers_doNotMoveTheViewWhileItIsTurnedBack() {
        var world = up(8)
        _ = turned(&world, by: -1, for: 1)
        let was = world.camera
        world.look(scale: 300, holding: .zero, under: .zero)
        XCTAssertEqual(world.camera, was)
    }

    /// Across its middle an angle means nothing, and a finger that goes there throws it nowhere.
    func test_aFingerAcrossTheMiddle_doesNotSpinIt() {
        var world = up(25)
        let (from, middle) = (rim(world, 0), world.tableSeen.at)
        world.takeTable(at: from)
        for step in 0...60 {
            world.turnTable(to: from + (middle - from) * (Float(step) / 30) + SIMD2(1, 0))
            world.step(1 / 120)
        }
        XCTAssertLessThan(abs(world.turning.turn), 0.3)
    }

    // MARK: Thrown, and home

    func test_thrown_itSlowsEvenly_andComesHomeInOneSweep_withATickForEach() {
        for count in Self.crews {
            var world = up(count)
            let was = world.tableSeen
            _ = turned(&world, by: -6, for: 0.08)
            let begun = world.shown
            let p = rim(world, -0.48)
            world.letGoTable(at: p, speed: SIMD2(620, 0))
            var (turns, told, gone, last): ([Float], [FloorTold], Int, Int) = ([world.turning.turn], [], count - begun, begun)
            for _ in 0..<2400 where world.step(1 / 120) {
                turns.append(world.turning.turn)
                told += world.takeTold()
                gone += abs(world.shown - last)
                last = world.shown
                XCTAssertLessThan(simd_distance(world.tableSeen.at, was.at), world.turning.isAway ? 0.1 : 200)
            }
            XCTAssertEqual(world.turning.turn, 0)
            XCTAssertEqual(world.shown, count)
            XCTAssertEqual(ticks(told), gone - (count - begun), "\(count): never two for one")
            XCTAssertEqual(world.here, [Float](repeating: 1, count: count))

            let speeds = zip(turns, turns.dropFirst()).map { $1 - $0 }
            if count == 200 {
                // Back, less and less, and to a stand without a jerk.
                let back = Array(speeds.prefix { $0 < 0 })
                XCTAssertGreaterThan(back.count, 60)
                for (a, b) in zip(back, back.dropFirst()) {
                    XCTAssertGreaterThanOrEqual(b, a - 1e-5)
                    XCTAssertLessThan(b - a, 0.002)
                }
            }
            // Forward: faster, then slower, once.
            let home = speeds.drop { $0 <= 0 }.filter { $0 != 0 }
            let peak = home.firstIndex(of: home.max()!)!
            for (a, b) in zip(home[..<peak], home[..<peak].dropFirst()) { XCTAssertGreaterThanOrEqual(b, a - 2e-4, "\(count)") }
            for (a, b) in zip(home[peak...], home[peak...].dropFirst()) { XCTAssertLessThanOrEqual(b, a + 2e-4, "\(count)") }
        }
    }

    func test_ticksAreThinned_whenItTurnsFast() {
        var ticks = FloorTicks()
        XCTAssertTrue(ticks.takes(at: 10))
        XCTAssertFalse(ticks.takes(at: 10.02))
        XCTAssertTrue(ticks.takes(at: 10.06))
    }

    // MARK: Who stands there

    func test_anAnimalGoesWithItsPuzzle_theRestStay_andNobodyWalksUntilItIsStill() {
        var world = up(8)
        let slabs = world.plan.slabs
        world.stand([
            .init(kind: "closer", slab: 7, spot: slabs[7].middle), .init(kind: "sprinter", slab: 2, spot: slabs[2].middle),
        ])
        _ = world.runOut()
        let still = world
        world.takeTable(at: rim(still, 0))
        var told: [FloorTold] = []
        for frame in 1...60 {
            world.turnTable(to: rim(still, -0.55 * Float(frame) / 60))
            world.step(1 / 120)
            told += world.takeTold()
        }
        XCTAssertFalse(told.contains(.still))
        told = world.run(0.3)
        XCTAssertEqual(world.herd[0].here, 0, accuracy: 0.05)
        XCTAssertEqual(world.herd[1].at, slabs[2].middle)
        XCTAssertFalse(told.contains(.still))
        told = world.run(1)
        XCTAssertEqual(told.filter { $0 == .still }.count, 1, "now whoever stands elsewhere then may go there")
        // Back again before anyone was told to go: it is on its puzzle once more.
        world.letGoTable(at: rim(still, -0.55), speed: .zero)
        told = world.run(5)
        XCTAssertEqual(world.herd.map(\.here), [1, 1])
        XCTAssertEqual(told.filter { $0 == .still }.count, 1)
    }

    /// One that stood on a puzzle that has gone does not walk from there to where it stood before. It is there.
    func test_oneThatIsNotToBeSeen_doesNotWalk() {
        var world = up(8)
        let slabs = world.plan.slabs
        world.stand([.init(kind: "closer", slab: 7, spot: slabs[7].middle)])
        _ = world.runOut()
        world.turnBack(to: 4)
        world.run(3)
        world.stand([.init(kind: "closer", slab: 1, spot: slabs[1].middle)])
        world.run(0.1)
        XCTAssertEqual(world.herd[0].at, slabs[1].middle)
    }

    // MARK: It says that it turns

    /// How the table is turned in each frame until nothing moves.
    private func rests(_ world: inout FloorWorld) -> [Float] {
        var all: [Float] = []
        for _ in 0..<1800 {
            let goes = world.step(1 / 120)
            all.append(world.turning.turn)
            if !goes { break }
        }
        return all
    }

    /// Ten degrees and home in six tenths of a second, once everything else has come to rest, and nothing with it.
    func test_whoeverIsNew_seesTheRimRockALittle_andNothingElse() {
        for count in Self.crews {
            var world = Floors.world(Floors.crew(count))
            world.arrive(hints: true)
            let (camera, radius) = (world.camera, world.table.radius)
            let turns = rests(&world)
            let told = world.takeTold()
            let least = turns.min()!
            XCTAssertEqual(least, -10 * .pi / 180, accuracy: 0.002)
            XCTAssertLessThanOrEqual(turns.max()!, 0)
            let rocks = turns.filter { $0 != 0 }.count
            XCTAssertEqual(Float(rocks) / 120, 0.6, accuracy: 0.03)
            let begins = Float(turns.firstIndex { $0 != 0 }!) / 120
            XCTAssertGreaterThan(begins, 1.85, "after the light has gone out over the floor, and a moment more")
            XCTAssertLessThan(begins, 2.6)
            // Back, and home, once.
            let peak = turns.firstIndex(of: least)!
            for (a, b) in zip(turns[..<peak], turns[..<peak].dropFirst()) { XCTAssertLessThanOrEqual(b, a) }
            for (a, b) in zip(turns[peak...], turns[peak...].dropFirst()) { XCTAssertGreaterThanOrEqual(b, a) }
            XCTAssertEqual(turns.last, 0)
            XCTAssertFalse(told.contains(.night), "no puzzle goes")
            XCTAssertEqual(world.shown, count)
            XCTAssertEqual(world.camera, camera)
            XCTAssertEqual(world.table.radius, radius)
            XCTAssertFalse(world.isRaised)
        }
    }
    func test_theTableDoesNotComeUp_forWhoeverComes() {
        for hints in [false, true] {
            var world = Floors.world(Floors.crew(8))
            let was = world.table.radius
            world.arrive(hints: hints)
            for _ in 0..<1200 where world.step(1 / 120) {
                XCTAssertEqual(world.table.radius, was, accuracy: 1e-4)
                XCTAssertFalse(world.isRaised)
            }
        }
    }
    func test_theRimDoesNotRock_onceAFingerHasBeenDown_orWithReducedMotion() {
        var world = Floors.world(Floors.crew(8))
        world.arrive(hints: true)
        world.run(0.4)
        world.touch()
        XCTAssertTrue(rests(&world).allSatisfy { $0 == 0 })

        world = Floors.world(Floors.crew(8))
        world.isCalm = true
        world.arrive(hints: true)
        XCTAssertTrue(rests(&world).allSatisfy { $0 == 0 })
    }
    /// Touched while it rocks it goes home from there, and the table still does not come up. Taken, it is the hand's.
    func test_theRimRocking_givesWayToAFinger() {
        func rocking() -> FloorWorld {
            var world = Floors.world(Floors.crew(8))
            world.arrive(hints: true)
            while world.turning.turn > -0.12 { world.step(1 / 120) }
            return world
        }
        var world = rocking()
        let (turn, radius) = (world.turning.turn, world.table.radius)
        world.touch()
        world.step(1 / 120)
        XCTAssertEqual(world.turning.turn, turn, accuracy: 0.02, "no jump")
        XCTAssertEqual(world.turnedBack, 0, "a hint is no turning, and today is not marked for it")
        for _ in 0..<60 { world.step(1 / 120); XCTAssertEqual(world.table.radius, radius, accuracy: 1e-4) }
        XCTAssertEqual(world.turning.turn, 0)

        world = rocking()
        let was = world.turning.turn
        world.takeTable(at: rim(world, 0))
        world.run(1)
        XCTAssertEqual(world.turning.turn, was)
        XCTAssertGreaterThan(world.table.radius, radius)
    }

    // MARK: The bell

    private static let screens = [
        FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12),
        FloorFrame(size: SIMD2(393, 852), top: 116, left: 12, bottom: 146, right: 12),
        FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12),
        FloorFrame(size: SIMD2(1032, 1376), top: 116, left: 12, bottom: 132, right: 12),
    ]
    func test_theBellHasAPlaceOfItsOwn_clearOfEveryPuzzle_atEveryCountAndSize() {
        for screen in Self.screens {
            for count in [1, 3, 10, 25, 200] {
                var world = Floors.world(Floors.crew(count))
                world.frame = screen
                _ = world.runOut()
                let (at, r) = (world.bellSeen.at, world.bellSeen.radius)
                XCTAssertGreaterThanOrEqual(r * 2, 44)
                XCTAssertGreaterThanOrEqual(at.x - r, screen.left)
                XCTAssertLessThanOrEqual(at.x + r, screen.size.x - 8)
                // Its foot is seen as a low oval.
                XCTAssertLessThanOrEqual(at.y + r * 0.7, screen.size.y)
                for slab in world.plan.slabs {
                    let low = world.onScreen(slab.middle + slab.size / 2)
                    XCTAssertLessThan(low.y, at.y - r * FloorBell.tall, "\(count) on \(screen.size)")
                }
                XCTAssertTrue(world.takesBell(at: at))
                XCTAssertTrue(world.takesBell(at: at + SIMD2(22, 0)))
                XCTAssertTrue(world.takesBell(at: at - SIMD2(0, r * 1.2)), "its button")
                XCTAssertFalse(world.isRim(at: at))
                XCTAssertFalse(world.takesBell(at: world.tableSeen.at))
            }
        }
    }
    func test_theBellDoesNotTurnWithTheTable_andIsNotThereCloseUp() {
        var world = up(8)
        let was = world.bellPose
        _ = turned(&world, by: -1, for: 1)
        XCTAssertEqual(world.bellPose, was)
        world.letGoTable(at: .zero, speed: .zero)
        _ = world.runOut()
        world.look(scale: 220, holding: .zero, under: world.frame.size / 2)
        _ = world.runOut()
        XCTAssertFalse(world.takesBell(at: world.bellSeen.at))
        XCTAssertEqual(world.bell.here, 0)
        world.showAll()
        _ = world.runOut()
        XCTAssertEqual(world.bell.here, 1)
    }
    func test_itsButtonGoesDownUnderAFinger_andComesUp_andTheSoundIsSeenOnIt() {
        var world = up(3)
        world.pressBell(true)
        XCTAssertEqual(world.run(0.2), [.button(true)])
        XCTAssertGreaterThan(world.bell.down, 0.95)
        world.pressBell(false)
        XCTAssertEqual(world.run(0.05), [.button(false)])
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.bell.down, 0)
        XCTAssertFalse(world.bell.hasSound)
        world.setSound(true)
        XCTAssertTrue(world.runOut())
        XCTAssertTrue(world.bell.hasSound)
        XCTAssertFalse(FloorFeel.taps(for: .button(true)).isEmpty)
    }

    /// The website's (apps/web/src/crews/floor/bell.ts, mesh.ts), so that there is one bell.
    func test_theBellIsTheSameOneAsOnTheWeb() {
        var world = up(3)
        XCTAssertEqual(world.bellSeen.radius, 36)
        XCTAssertEqual(world.bellSeen.at.x, world.frame.size.x - 36 - 8)
        world.frame = Self.screens[3]
        XCTAssertEqual(world.bellSeen.radius, 42)
        XCTAssertEqual(world.bellSeen.at.x, world.frame.size.x / 2 + 214)
        XCTAssertEqual(FloorBell.leans, 0.76)
        XCTAssertEqual(FloorShapes.bellFoot, 0.5)
        XCTAssertEqual(FloorShapes.bellHigh, 1.5)
        XCTAssertEqual(FloorShapes.buttonGoes, 0.085)
        XCTAssertEqual(FloorShapes.button().map(\.place.z).max()!, 1.5, accuracy: 1e-4)
    }
}
