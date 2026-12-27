import CrossyFloor
import XCTest
import simd

/// Every face looks out, so that culling the far side of a thing leaves its near side.
final class FloorShapesTests: XCTestCase {
    private func check(_ corners: [FloorCorner], _ name: String) {
        XCTAssertGreaterThan(corners.count, 100, name)
        XCTAssertEqual(corners.count % 3, 0, name)
        var turned = 0
        for i in stride(from: 0, to: corners.count, by: 3) {
            let (a, b, c) = (corners[i], corners[i + 1], corners[i + 2])
            let face = simd_cross(b.place - a.place, c.place - a.place)
            guard simd_length(face) > 1e-7 else { continue }
            if simd_dot(face, a.way + b.way + c.way) < 0 { turned += 1 }
        }
        XCTAssertEqual(turned, 0, "\(name): faces wound the wrong way")
    }

    func test_slab() { check(FloorShapes.slab(), "slab") }
    func test_crystal() { check(FloorShapes.crystal(), "crystal") }
    func test_table() { check(FloorShapes.table(), "table") }
    func test_theBell() {
        check(FloorShapes.foot(), "foot")
        check(FloorShapes.dome(), "dome")
    }
    func test_button() { check(FloorShapes.button(), "button") }

    func test_theCrystalIsAsHighAsItsShapeSays_andOneAcross() {
        let corners = FloorShapes.crystal()
        XCTAssertEqual(corners.map(\.place.z).max()!, FloorShapes.crystalHigh, accuracy: 1e-3)
        XCTAssertEqual(corners.map(\.place.x).max()!, 1, accuracy: 0.01)
    }
}
