import XCTest

@testable import CrossyDesign

// Pins the roster structure and values against the apps/ios/DESIGN.md §3 table
// (ID-8: twelve paired colors, hash-indexed; values tune on device, structure is
// fixed). Order is part of the proposed cross-client contract: reordering
// reassigns every user's color.

final class IdentityRosterTests: XCTestCase {
    /// The DESIGN.md §3 table, verbatim: name, light ground, dark ground.
    private static let table: [(name: String, light: UInt32, dark: UInt32)] = [
        ("violet", 0x8B68E8, 0xC0A8FF),
        ("orange", 0xF56C2A, 0xFF7C00),
        ("teal", 0x01887E, 0x16C2A5),
        ("pink", 0xE5619D, 0xFF8CC0),
        ("gold", 0xC29C0C, 0xE9B12C),
        ("blue", 0x0A6ADB, 0x5295FE),
        ("green", 0x599D33, 0x93C850),
        ("brown", 0x98551B, 0xB98963),
        ("plum", 0x883498, 0xC56ED6),
        ("sky", 0x37A5D3, 0x68C3ED),
        ("red", 0xD32C3B, 0xFC596C),
        ("slate", 0x485570, 0x9698BA),
    ]

    // ID-8: the structure is fixed at twelve.
    func test_rosterHasTwelveColors_ID8() {
        XCTAssertEqual(IdentityRoster.colors.count, 12)
    }

    // Every entry matches the DESIGN.md §3 table exactly, in table order.
    func test_rosterMatchesDesignTable_namesOrderAndValues_ID8() {
        XCTAssertEqual(IdentityRoster.colors.count, Self.table.count)
        for (index, expected) in Self.table.enumerated() {
            let color = IdentityRoster.colors[index]
            XCTAssertEqual(color.name, expected.name, "slot \(index) name")
            XCTAssertEqual(color.lightGround.rgb24, expected.light, "\(expected.name) light ground")
            XCTAssertEqual(color.darkGround.rgb24, expected.dark, "\(expected.name) dark ground")
        }
    }

    // Paired per ground: every entry carries a distinct light and dark value, and
    // no two entries collide on either ground (distinctness is what makes the
    // roster legible at 12 px).
    func test_rosterPairsAreDistinctPerGround_ID8() {
        for color in IdentityRoster.colors {
            XCTAssertNotEqual(color.lightGround, color.darkGround, "\(color.name) pair collapsed")
        }
        XCTAssertEqual(Set(IdentityRoster.colors.map(\.lightGround)).count, 12)
        XCTAssertEqual(Set(IdentityRoster.colors.map(\.darkGround)).count, 12)
        XCTAssertEqual(Set(IdentityRoster.colors.map(\.name)).count, 12)
    }

    // Every hash lands in a valid slot (root DESIGN.md §8: total function of
    // user_id, no fallback color path).
    func test_slotIsAlwaysInRange_rootDESIGN8() {
        for userId in ["", "a", "9f46807f-c1c5-4b8d-8302-2e1dfb51e30f", String(repeating: "z", count: 64)] {
            let slot = IdentityRoster.slot(for: userId)
            XCTAssertTrue((0..<12).contains(slot), "slot \(slot) out of range for \(userId)")
        }
    }

    // Hex round-trip sanity for the value type the roster is built from.
    func test_rgbColorHexFormatting() {
        XCTAssertEqual(RGBColor(0x8B68E8).hexString, "#8B68E8")
        XCTAssertEqual(RGBColor(0x000000).hexString, "#000000")
        XCTAssertEqual(RGBColor(0x00000F).hexString, "#00000F")
        XCTAssertEqual(RGBColor(0xFFFFFF).hexString, "#FFFFFF")
        XCTAssertEqual(RGBColor(red: 0xC0, green: 0xA8, blue: 0xFF).rgb24, 0xC0A8FF)
    }

    // Wire-color slotting (PROTOCOL.md §4 participant `color`; the server's string
    // is authoritative, root DESIGN.md §8): the slot is the 24-bit value mod 12.
    func test_slotForWireColor_takesTheLow24BitResidue() {
        XCTAssertEqual(IdentityRoster.slot(forWireColor: "#000000"), 0)
        XCTAssertEqual(IdentityRoster.slot(forWireColor: "#00000B"), 11)
        XCTAssertEqual(IdentityRoster.slot(forWireColor: "#00000C"), 0)
        // 0x7F77DD = 8353757 = 12 * 696146 + 5 (the PROTOCOL.md §4 example color).
        XCTAssertEqual(IdentityRoster.slot(forWireColor: "#7F77DD"), 5)
        XCTAssertEqual(
            IdentityRoster.color(forWireColor: "#7F77DD")?.name,
            IdentityRoster.colors[5].name)
    }

    // Before the server has said a colour, the one it will say.
    func test_wireSlot_isTheSlotOfTheColourTheServerDerives() {
        for userId in ["maya", "priya", "b9c1f0ce-6b0a-4f3e-9a52-0d6f0c1e7a11"] {
            let wire = RGBColor(IdentityHash.fnv1a32(userId) & 0xFFFFFF).hexString
            XCTAssertEqual(IdentityRoster.wireSlot(for: userId), IdentityRoster.slot(forWireColor: wire))
        }
    }

    // Hex digits fold bytewise, case-insensitive (INV-1: ASCII-only, no locale).
    func test_slotForWireColor_acceptsBothHexCases_INV1() {
        XCTAssertEqual(
            IdentityRoster.slot(forWireColor: "#a1b2c3"),
            IdentityRoster.slot(forWireColor: "#A1B2C3"))
    }

    // Anything but `#` plus six ASCII hex digits is rejected; callers fall back to
    // the user-id hash, so a malformed wire never crashes or forks a color.
    func test_slotForWireColor_rejectsMalformedStrings() {
        for wire in ["", "#", "7F77DD", "#7F77D", "#7F77DDA", "#7G77DD", "#7F77Dé", "teal"] {
            XCTAssertNil(IdentityRoster.slot(forWireColor: wire), "accepted \(wire)")
            XCTAssertNil(IdentityRoster.color(forWireColor: wire), "accepted \(wire)")
        }
    }
}
