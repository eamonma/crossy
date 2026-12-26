import XCTest
import simd

@testable import CrossyFloor

/// What the hand feels: quiet, and more for what is harder.
final class FloorFeelTests: XCTestCase {
    func test_glassOnPorcelain_isNothingAtRest_growsWithSpeed_andStaysQuiet() {
        XCTAssertEqual(FloorFeel.drag(speed: 0, isOnGlaze: true).intensity, 0)
        var last: Float = 0
        for speed in stride(from: Float(20), through: 3000, by: 40) {
            let now = FloorFeel.drag(speed: speed, isOnGlaze: true).intensity
            XCTAssertGreaterThanOrEqual(now, last)
            XCTAssertLessThanOrEqual(now, 0.4)
            last = now
        }
        XCTAssertGreaterThan(last, 0.25)
    }

    func test_overAJointThereIsLessToFeel() {
        XCTAssertLessThan(
            FloorFeel.drag(speed: 500, isOnGlaze: false).intensity, FloorFeel.drag(speed: 500, isOnGlaze: true).intensity)
    }

    func test_theTableIsTheHeaviest_andAJointTheSharpest() {
        let table = FloorFeel.taps(for: .table(1))
        let joint = FloorFeel.taps(for: .joint(1))
        let animal = FloorFeel.taps(for: .climbs)
        XCTAssertGreaterThan(table[0].intensity, joint[0].intensity)
        XCTAssertGreaterThan(joint[0].sharpness, table[0].sharpness)
        XCTAssertGreaterThan(animal.count, 1, "small feet, more than one")
        for tap in table + joint + animal { XCTAssertTrue((0...1).contains(tap.intensity) && (0...1).contains(tap.sharpness)) }
    }

    // MARK: As it was held

    // The owner held the floor on a phone on 2026-12-26 and approved how the crystal feels (docs/design/brand-log/
    // 2026-12-26-iphone-floor.md). These are its numbers as they were in that hand. A change to one is a change to
    // what was approved, and wants a hand again.

    func test_theCrystalsWeightAndGlide_areAsTheyWereApproved() {
        XCTAssertEqual(FloorCrystal.follows.hz, 4.8)
        XCTAssertEqual(FloorCrystal.follows.damp, 0.88)
        XCTAssertEqual(FloorCrystal.drag, 1.5)
        XCTAssertEqual(FloorCrystal.grip, 170)
        XCTAssertEqual(FloorCrystal.settles, 95)
        XCTAssertEqual(FloorCrystal.fastest, 2600)
        XCTAssertEqual(FloorPlan.margin, 0.24)
    }

    /// The same as a hand has it: where the crystal is a tenth of a second behind a finger, how far a throw goes,
    /// and how large it is.
    func test_whatComesOfThoseNumbers_isAsItWasApproved() {
        var world = Floors.world()
        _ = world.runOut()
        world.press(at: .zero)
        world.drag(to: SIMD2(1.3, 0))
        world.run(0.1)
        XCTAssertEqual(world.crystal.at.x, Self.approved.behind, accuracy: 0.004)
        var thrown = FloorCrystal()
        thrown.slide(speed: SIMD2(1000, 0), scale: 100)
        for _ in 0..<1200 { thrown.glide(1 / 120, scale: 100) }
        XCTAssertEqual(thrown.at.x * 100, Self.approved.thrown, accuracy: 1)
        for (scale, size) in Self.approved.sizes {
            var world = Floors.world()
            world.camera = FloorCamera(at: .zero, scale: scale)
            world.send(to: 0)
            _ = world.runOut()
            XCTAssertEqual(world.crystalSize * scale, size, accuracy: 0.1)
        }
    }
    private static let approved = (behind: Float(1.06596), thrown: Float(497.56), sizes: [(Float(26), Float(43)), (100, 66)])

    func test_whatIsFelt_isAsItWasApproved() {
        func drag(_ speed: Float, _ glaze: Bool = true) -> [Float] {
            let now = FloorFeel.drag(speed: speed, isOnGlaze: glaze)
            return [now.intensity, now.sharpness]
        }
        for (got, want) in [
            (drag(100), [Float(0.1177), 0.3454]), (drag(420), [0.21, 0.45]), (drag(1500), [0.2944, 0.5456]),
            (drag(420, false), [0.0945, 0.45]),
        ] {
            XCTAssertEqual(got[0], want[0], accuracy: 1e-3)
            XCTAssertEqual(got[1], want[1], accuracy: 1e-3)
        }
        typealias Tap = FloorFeel.Tap
        XCTAssertEqual(FloorFeel.taps(for: .joint(1)), [Tap(intensity: 0.55, sharpness: 0.85)])
        XCTAssertEqual(FloorFeel.taps(for: .edge(1)), [Tap(intensity: 0.8, sharpness: 0.45)])
        XCTAssertEqual(
            FloorFeel.taps(for: .table(1)),
            [Tap(intensity: 0.9, sharpness: 0.3), Tap(after: 0.012, intensity: 0.3, sharpness: 0.12, long: 0.09)])
        XCTAssertEqual(
            FloorFeel.taps(for: .climbs),
            [
                Tap(intensity: 0.28, sharpness: 0.6), Tap(after: 0.07, intensity: 0.22, sharpness: 0.7),
                Tap(after: 0.19, intensity: 0.42, sharpness: 0.35),
            ])
        XCTAssertEqual(FloorFeel.taps(for: .bump(1)), [Tap(intensity: 0.55, sharpness: 0.75)])
    }

    func test_itsLight_isAsItWasApproved() {
        func light(_ isDark: Bool) -> FloorLight {
            var world = Floors.world()
            world.isDark = isDark
            _ = world.runOut()
            return world.light
        }
        let (night, day) = (light(true), light(false))
        XCTAssertEqual(night.lampColour, SIMD3(1, 0.93, 0.8) * 2.5)
        XCTAssertEqual(night.sunColour, SIMD3(0.17, 0.2, 0.29))
        XCTAssertEqual(night.shine, 0.24)
        XCTAssertEqual(day.lampColour, SIMD3(1, 0.93, 0.8) * 0.42)
        XCTAssertEqual(day.sunColour, SIMD3(1.3, 1.23, 1.1))
        XCTAssertEqual(day.sun, simd_normalize(SIMD3(-0.7596, 0.5275, 0.38)))
    }
}
