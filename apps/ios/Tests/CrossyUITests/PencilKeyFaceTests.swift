import XCTest

@testable import CrossyUI

// The pencil key while the reaction fan stands over its place (D33). The fan's last
// emoji slot runs over the pencil key, so the key's face (its glyph, and the graphite
// fill while pencil mode is on) must leave from inside the glass. An opacity applied
// outside the glass is not honored in the row's GlassEffectContainer: the pencil
// glyph stayed drawn beside the last emoji, shrunk by the replace's scale.

final class PencilKeyFaceTests: XCTestCase {
    func test_standingKey_showsItsPencilOnGlass_D33() {
        let face = PencilKeyFace(isOn: false, fanOpen: false, material: .glass)
        XCTAssertTrue(face.glyphShown)
        XCTAssertEqual(face.graphiteOpacity, 0)
        XCTAssertEqual(face.surfaceOpacity, 1)
    }

    func test_standingKey_wearsGraphiteWhilePencilModeIsOn_D33() {
        let face = PencilKeyFace(isOn: true, fanOpen: false, material: .glass)
        XCTAssertTrue(face.glyphShown)
        XCTAssertEqual(face.graphiteOpacity, 1)
    }

    func test_openFan_leavesTheLastSlotItsReactionAlone_D33() {
        for isOn in [false, true] {
            let face = PencilKeyFace(isOn: isOn, fanOpen: true, material: .glass)
            XCTAssertFalse(face.glyphShown, "pencil on: \(isOn)")
            XCTAssertEqual(face.graphiteOpacity, 0, "pencil on: \(isOn)")
        }
    }

    /// Glass fuses with the last slot's glass over it, like the pieces that ride inside
    /// the direction bar, so it stays and nothing fades through the slot.
    func test_openFan_keepsFusingGlass_D33() {
        let face = PencilKeyFace(isOn: true, fanOpen: true, material: .glass)
        XCTAssertEqual(face.surfaceOpacity, 1)
    }

    /// Paper and the blur fallback do not fuse: the key is drawn over the row's pieces,
    /// so its surface would paint over the last emoji.
    func test_openFan_hidesASurfaceThatDoesNotFuse_D33() {
        for material in [KeyMaterial.paper, .blur] {
            let face = PencilKeyFace(isOn: true, fanOpen: true, material: material)
            XCTAssertFalse(face.glyphShown, "\(material)")
            XCTAssertEqual(face.graphiteOpacity, 0, "\(material)")
            XCTAssertEqual(face.surfaceOpacity, 0, "\(material)")
        }
    }

    func test_closingFan_returnsTheKeyAsItWas_D33() {
        for material in [KeyMaterial.glass, .paper, .blur] {
            for isOn in [false, true] {
                let face = PencilKeyFace(isOn: isOn, fanOpen: false, material: material)
                XCTAssertTrue(face.glyphShown)
                XCTAssertEqual(face.graphiteOpacity, isOn ? 1 : 0)
                XCTAssertEqual(face.surfaceOpacity, 1)
            }
        }
    }
}
