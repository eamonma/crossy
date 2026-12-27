import CrossyFloor
import XCTest
import simd

final class FloorLightTests: XCTestCase {
    private func light(isDark: Bool, _ change: (inout FloorWorld) -> Void = { _ in }) -> FloorLight {
        var world = FloorWorld(plan: Floors.few, tones: [SIMD3(1, 0.4, 0.2), SIMD3(0.2, 1, 0.8), SIMD3(1, 1, 1), SIMD3(1, 1, 1)])
        world.frame = Floors.phone
        world.isDark = isDark
        _ = world.runOut()
        change(&world)
        _ = world.runOut()
        return world.light
    }

    func test_byNightTheCrystalIsTheLamp_andByDayTheSunIs() {
        let (night, day) = (light(isDark: true), light(isDark: false))
        XCTAssertGreaterThan(simd_reduce_max(night.lampColour), simd_reduce_max(night.sunColour) * 4)
        XCTAssertGreaterThan(simd_reduce_max(day.sunColour), simd_reduce_max(day.lampColour) * 2)
        XCTAssertGreaterThan(night.shine, 0)
        XCTAssertEqual(day.shine, 0)
    }

    func test_itsLightTakesTheColourOfThePuzzleUnderIt() {
        let plain = light(isDark: true)
        let orange = light(isDark: true) { $0.send(to: 0) }
        XCTAssertLessThan(orange.lampColour.y / orange.lampColour.x, plain.lampColour.y / plain.lampColour.x - 0.2)
    }

    func test_tippingThePhoneMovesTheSunALittle_andItStaysUp() {
        let level = light(isDark: false).sun
        let tipped = light(isDark: false) { $0.tip = SIMD2(1, -1) }.sun
        XCTAssertEqual(simd_length(tipped), 1, accuracy: 1e-4)
        XCTAssertGreaterThan(simd_distance(level, tipped), 0.05)
        XCTAssertLessThan(simd_distance(level, tipped), 0.4)
        XCTAssertGreaterThan(tipped.z, 0.2)
    }

    func test_withLessMotionThePhonesTipMovesNoLight() {
        let level = light(isDark: false).sun
        let tipped = light(isDark: false) { $0.isCalm = true; $0.tip = SIMD2(1, -1) }.sun
        XCTAssertLessThan(simd_distance(level, tipped), 1e-5)
    }
}
