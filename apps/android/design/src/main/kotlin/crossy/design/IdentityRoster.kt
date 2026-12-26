// Mirrors apps/ios/Sources/CrossyDesign/IdentityRoster.swift. The twelve-color identity
// roster (apps/ios/DESIGN.md §3, ID-8): the only color in the system. Each color is a
// light-ground/dark-ground pair, tuned to hold on bone and on void, distinct at 12 px in
// the corner of a cell. The values may be tuned, and then every client's copy moves with
// vectors/identity/roster.json; the structure (12, paired per ground, hash-indexed) does not move.
//
// Ratification status: the hash (IdentityHash.fnv1a32) is the ratified cross-client
// contract (root DESIGN.md §8; canonical code apps/session/src/color.ts). The roster and
// the mod-12 slot mapping below are PROPOSED by apps/ios/DESIGN.md §3 and await
// ratification with the web workstream: today the server derives the wire color directly as
// `hash & 0xffffff` formatted `#RRGGBB` (colorForUser in color.ts) and clients render that
// string; no palette exists on the web side yet. Once ratified, the roster moves to shared
// ground and both clients index it the same way.
package crossy.design

/// One roster entry: a name and its ground pair.
data class IdentityColor(
    val name: String,
    val lightGround: RGBColor,
    val darkGround: RGBColor,
)

object IdentityRoster {
    val violet = IdentityColor("violet", RGBColor(0x8B68E8), RGBColor(0xC0A8FF))
    val orange = IdentityColor("orange", RGBColor(0xF56C2A), RGBColor(0xFF7C00))
    val teal = IdentityColor("teal", RGBColor(0x01887E), RGBColor(0x16C2A5))
    val pink = IdentityColor("pink", RGBColor(0xE5619D), RGBColor(0xFF8CC0))
    val gold = IdentityColor("gold", RGBColor(0xC29C0C), RGBColor(0xE9B12C))
    val blue = IdentityColor("blue", RGBColor(0x0A6ADB), RGBColor(0x5295FE))
    val green = IdentityColor("green", RGBColor(0x599D33), RGBColor(0x93C850))
    val brown = IdentityColor("brown", RGBColor(0x98551B), RGBColor(0xB98963))
    val plum = IdentityColor("plum", RGBColor(0x883498), RGBColor(0xC56ED6))
    val sky = IdentityColor("sky", RGBColor(0x37A5D3), RGBColor(0x68C3ED))
    val red = IdentityColor("red", RGBColor(0xD32C3B), RGBColor(0xFC596C))
    val slate = IdentityColor("slate", RGBColor(0x485570), RGBColor(0x9698BA))

    /// The roster in slot order, exactly the apps/ios/DESIGN.md §3 table order. Slot order
    /// is part of the (proposed) cross-client contract: reordering reassigns everyone's
    /// color.
    val colors: List<IdentityColor> = listOf(
        violet, orange, teal, pink, gold, blue,
        green, brown, plum, sky, red, slate,
    )

    /// Roster slot for a user: `fnv1a32(user_id) mod 12`. Deterministic and
    /// device-independent, so the same user resolves to the same slot everywhere (root
    /// DESIGN.md §8). PROPOSED mapping, pending ratification (header note).
    fun slot(userId: String): Int =
        (IdentityHash.fnv1a32(userId) % colors.size.toUInt()).toInt()

    /// The slot of the colour the server gives a user, for somebody no wire string has come for yet:
    /// `slotForWireColor` of the string the server would derive.
    fun wireSlot(userId: String): Int =
        ((IdentityHash.fnv1a32(userId) and 0xFFFFFFu) % colors.size.toUInt()).toInt()

    /// The roster color for a user, via `slot`.
    fun color(userId: String): IdentityColor = colors[slot(userId)]

    /// Roster slot from the wire color string (PROTOCOL.md §4 participant `color`). The
    /// server derives that string from the identity hash (`hash & 0xffffff` formatted
    /// `#RRGGBB`, apps/session/src/color.ts) and the server's string is authoritative:
    /// slotting from it keeps every client on the same slot given the same wire, even if a
    /// local hash port drifted. Note this and `slot` take different residues (low 24 bits vs
    /// the full hash, mod 12); wherever a wire string exists it wins, and `slot` is the
    /// offline fallback. Returns null unless the string is exactly `#` plus six ASCII hex
    /// digits (case-insensitive, folded bytewise per INV-1).
    fun slotForWireColor(color: String): Int? {
        val bytes = color.encodeToByteArray()
        if (bytes.size != 7 || bytes[0].toInt() != '#'.code) return null
        var value = 0u
        for (i in 1 until bytes.size) {
            val byte = bytes[i].toInt()
            val digit: Int = when (byte) {
                in '0'.code..'9'.code -> byte - '0'.code
                in 'A'.code..'F'.code -> byte - 'A'.code + 10
                in 'a'.code..'f'.code -> byte - 'a'.code + 10
                else -> return null
            }
            value = (value shl 4) or digit.toUInt()
        }
        return (value % colors.size.toUInt()).toInt()
    }

    /// The roster color for a wire color string, via `slotForWireColor`.
    fun colorForWireColor(color: String): IdentityColor? =
        slotForWireColor(color)?.let { colors[it] }
}
