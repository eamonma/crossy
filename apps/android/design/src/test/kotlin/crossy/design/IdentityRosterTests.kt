package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Mirrors apps/ios/Tests/CrossyDesignTests/IdentityRosterTests.swift. Pins the roster
// structure and values against the apps/ios/DESIGN.md §3 table (ID-8: twelve paired colors,
// hash-indexed; values tune on device, structure is fixed). Order is part of the proposed
// cross-client contract: reordering reassigns every user's color.
class IdentityRosterTests {
    private data class RosterRow(val name: String, val light: Int, val dark: Int)

    // The DESIGN.md §3 table, verbatim: name, light ground, dark ground.
    private val table = listOf(
        RosterRow("violet", 0x8B68E8, 0xC0A8FF),
        RosterRow("orange", 0xF56C2A, 0xFF7C00),
        RosterRow("teal", 0x01887E, 0x16C2A5),
        RosterRow("pink", 0xE5619D, 0xFF8CC0),
        RosterRow("gold", 0xC29C0C, 0xE9B12C),
        RosterRow("blue", 0x0A6ADB, 0x5295FE),
        RosterRow("green", 0x599D33, 0x93C850),
        RosterRow("brown", 0x98551B, 0xB98963),
        RosterRow("plum", 0x883498, 0xC56ED6),
        RosterRow("sky", 0x37A5D3, 0x68C3ED),
        RosterRow("red", 0xD32C3B, 0xFC596C),
        RosterRow("slate", 0x485570, 0x9698BA),
    )

    // ID-8: the structure is fixed at twelve.
    @Test
    fun rosterHasTwelveColors_ID8() {
        assertEquals(12, IdentityRoster.colors.size)
    }

    // Every entry matches the DESIGN.md §3 table exactly, in table order.
    @Test
    fun rosterMatchesDesignTable_namesOrderAndValues_ID8() {
        assertEquals(table.size, IdentityRoster.colors.size)
        for ((index, expected) in table.withIndex()) {
            val color = IdentityRoster.colors[index]
            assertEquals(expected.name, color.name, "slot $index name")
            assertEquals(expected.light, color.lightGround.rgb24, "${expected.name} light ground")
            assertEquals(expected.dark, color.darkGround.rgb24, "${expected.name} dark ground")
        }
    }

    // Paired per ground: every entry carries a distinct light and dark value, and no two
    // entries collide on either ground (distinctness is what makes the roster legible at 12
    // px).
    @Test
    fun rosterPairsAreDistinctPerGround_ID8() {
        for (color in IdentityRoster.colors) {
            assertNotEquals(color.lightGround, color.darkGround, "${color.name} pair collapsed")
        }
        assertEquals(12, IdentityRoster.colors.map { it.lightGround }.toSet().size)
        assertEquals(12, IdentityRoster.colors.map { it.darkGround }.toSet().size)
        assertEquals(12, IdentityRoster.colors.map { it.name }.toSet().size)
    }

    // Every hash lands in a valid slot (root DESIGN.md §8: total function of user_id, no
    // fallback color path).
    @Test
    fun slotIsAlwaysInRange_rootDESIGN8() {
        for (userId in listOf("", "a", "9f46807f-c1c5-4b8d-8302-2e1dfb51e30f", "z".repeat(64))) {
            val slot = IdentityRoster.slot(userId)
            assertTrue(slot in 0 until 12, "slot $slot out of range for $userId")
        }
    }

    // Hex round-trip sanity for the value type the roster is built from.
    @Test
    fun rgbColorHexFormatting() {
        assertEquals("#8B68E8", RGBColor(0x8B68E8).hexString)
        assertEquals("#000000", RGBColor(0x000000).hexString)
        assertEquals("#00000F", RGBColor(0x00000F).hexString)
        assertEquals("#FFFFFF", RGBColor(0xFFFFFF).hexString)
        assertEquals(0xC0A8FF, RGBColor(red = 0xC0, green = 0xA8, blue = 0xFF).rgb24)
    }

    // ARGB packing: the opaque 32-bit form :ui feeds Compose `Color(argb)`; alpha is 0xFF.
    @Test
    fun rgbColorArgbIsOpaque() {
        assertEquals(0xFF8B68E8.toInt(), RGBColor(0x8B68E8).argb)
        assertEquals(0xFF000000.toInt(), RGBColor(0x000000).argb)
        assertEquals(0xFFFFFFFF.toInt(), RGBColor(0xFFFFFF).argb)
    }

    // Wire-color slotting (PROTOCOL.md §4 participant `color`; the server's string is
    // authoritative, root DESIGN.md §8): the slot is the 24-bit value mod 12.
    @Test
    fun slotForWireColor_takesTheLow24BitResidue() {
        assertEquals(0, IdentityRoster.slotForWireColor("#000000"))
        assertEquals(11, IdentityRoster.slotForWireColor("#00000B"))
        assertEquals(0, IdentityRoster.slotForWireColor("#00000C"))
        // 0x7F77DD = 8353757 = 12 * 696146 + 5 (the PROTOCOL.md §4 example color).
        assertEquals(5, IdentityRoster.slotForWireColor("#7F77DD"))
        assertEquals(
            IdentityRoster.colors[5].name,
            IdentityRoster.colorForWireColor("#7F77DD")?.name,
        )
    }

    // Hex digits fold bytewise, case-insensitive (INV-1: ASCII-only, no locale).
    @Test
    fun wireSlot_isTheSlotOfTheColourTheServerGives() {
        // A user of IdentityHashTests, and the colour they have on the wire.
        assertEquals(IdentityRoster.slotForWireColor("#83471A"), IdentityRoster.wireSlot("9f46807f-c1c5-4b8d-8302-2e1dfb51e30f"))
        assertEquals(IdentityRoster.slotForWireColor("#EF8704"), IdentityRoster.wireSlot("d4c3b2a1-f6e5-4d8c-a9b8-c7d6e5f40312"))
    }

    @Test
    fun slotForWireColor_acceptsBothHexCases_INV1() {
        assertEquals(
            IdentityRoster.slotForWireColor("#a1b2c3"),
            IdentityRoster.slotForWireColor("#A1B2C3"),
        )
    }

    // Anything but `#` plus six ASCII hex digits is rejected; callers fall back to the
    // user-id hash, so a malformed wire never crashes or forks a color.
    @Test
    fun slotForWireColor_rejectsMalformedStrings() {
        for (wire in listOf("", "#", "7F77DD", "#7F77D", "#7F77DDA", "#7G77DD", "#7F77Dé", "teal")) {
            assertNull(IdentityRoster.slotForWireColor(wire), "accepted $wire")
            assertNull(IdentityRoster.colorForWireColor(wire), "accepted $wire")
        }
    }
}
