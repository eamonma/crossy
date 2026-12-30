import XCTest
import simd

@testable import CrossyFloor

/// The light over the rink: even while the wall is up, and the floor's own before and after.
final class HockeyLightTests: XCTestCase {
    private func world(isDark: Bool) -> FloorWorld {
        var world = Floors.world(Floors.crew(40))
        world.isDark = isDark
        _ = world.runOut()
        return world
    }

    func test_anEvenLightIsStraightAbove_andTheLampInTheGlassNoLongerBurns() {
        for isDark in [false, true] {
            var world = world(isDark: isDark)
            let (was, glow) = (world.light, simd_length(world.glow))
            world.playHockey()
            world.run(1.4)
            let now = world.light
            XCTAssertGreaterThan(now.sun.z, 0.85, "no long shadows")
            XCTAssertLessThan(simd_length(now.lampColour), simd_length(was.lampColour) * 0.35)
            XCTAssertEqual(world.gathers, 0, "nor the long one the glass throws by a low sun")
            XCTAssertGreaterThan(now.sky.x, was.sky.x)
            if isDark { XCTAssertLessThan(simd_length(world.glow), glow) }
        }
    }

    func test_aFlatThingIsAsBrightAsItWas_nearEnough_byDay_andBrighterByNight() {
        func flat(_ l: FloorLight) -> Float { l.sky.y + l.sunColour.y * (l.sun.z + 0.12) / 1.12 }
        for isDark in [false, true] {
            var world = world(isDark: isDark)
            let was = flat(world.light)
            world.playHockey()
            world.run(1.4)
            let now = flat(world.light)
            if isDark { XCTAssertGreaterThan(now, was * 1.5) } else { XCTAssertEqual(now, was, accuracy: was * 0.12) }
        }
    }

    func test_itComesAsTheWallRises_andGoesAsItSinks_withNoJump() {
        for isDark in [false, true] {
            var world = world(isDark: isDark)
            let floors = world.light
            var was = floors
            func watch(_ frames: Int) {
                for _ in 0..<frames {
                    world.step(1 / 120)
                    let now = world.light
                    XCTAssertLessThan(simd_distance(now.sun, was.sun), 0.05)
                    XCTAssertLessThan(simd_distance(now.sky, was.sky), 0.03)
                    was = now
                }
            }
            world.playHockey()
            watch(150)
            world.leaveHockey()
            watch(150)
            world.run(3)
            XCTAssertLessThan(simd_distance(world.light.sun, floors.sun), 1e-3)
            XCTAssertLessThan(simd_distance(world.light.sky, floors.sky), 1e-3)
        }
    }
}
