// The twelve-color identity roster (apps/ios/DESIGN.md §3, ID-8): the only color in
// the system. Each color is a light-ground/dark-ground pair, tuned to hold on bone
// and on void, distinct at 12 px in the corner of a cell. The values may
// be tuned, and then every client's copy moves with vectors/identity/roster.json; the
// structure (12, paired per ground, hash-indexed) does not move.
//
// Ratification status: the hash (IdentityHash.fnv1a32) is the ratified cross-client
// contract (root DESIGN.md §8; canonical code apps/session/src/color.ts). The roster
// and the mod-12 slot mapping below are PROPOSED by apps/ios/DESIGN.md §3 and await
// ratification with the web workstream: today the server derives the wire color
// directly as `hash & 0xffffff` formatted `#RRGGBB` (colorForUser in color.ts) and
// clients render that string; no palette exists on the web side yet. Once ratified,
// the roster moves to shared ground and both clients index it the same way.

/// One roster entry: a name and its ground pair.
public struct IdentityColor: Hashable, Sendable {
    public let name: String
    public let lightGround: RGBColor
    public let darkGround: RGBColor

    public init(name: String, lightGround: RGBColor, darkGround: RGBColor) {
        self.name = name
        self.lightGround = lightGround
        self.darkGround = darkGround
    }
}

public enum IdentityRoster {
    public static let violet = IdentityColor(name: "violet", lightGround: RGBColor(0x8B68E8), darkGround: RGBColor(0xC0A8FF))
    public static let orange = IdentityColor(name: "orange", lightGround: RGBColor(0xF56C2A), darkGround: RGBColor(0xFF7C00))
    public static let teal = IdentityColor(name: "teal", lightGround: RGBColor(0x01887E), darkGround: RGBColor(0x16C2A5))
    public static let pink = IdentityColor(name: "pink", lightGround: RGBColor(0xE5619D), darkGround: RGBColor(0xFF8CC0))
    public static let gold = IdentityColor(name: "gold", lightGround: RGBColor(0xC29C0C), darkGround: RGBColor(0xE9B12C))
    public static let blue = IdentityColor(name: "blue", lightGround: RGBColor(0x0A6ADB), darkGround: RGBColor(0x5295FE))
    public static let green = IdentityColor(name: "green", lightGround: RGBColor(0x599D33), darkGround: RGBColor(0x93C850))
    public static let brown = IdentityColor(name: "brown", lightGround: RGBColor(0x98551B), darkGround: RGBColor(0xB98963))
    public static let plum = IdentityColor(name: "plum", lightGround: RGBColor(0x883498), darkGround: RGBColor(0xC56ED6))
    public static let sky = IdentityColor(name: "sky", lightGround: RGBColor(0x37A5D3), darkGround: RGBColor(0x68C3ED))
    public static let red = IdentityColor(name: "red", lightGround: RGBColor(0xD32C3B), darkGround: RGBColor(0xFC596C))
    public static let slate = IdentityColor(name: "slate", lightGround: RGBColor(0x485570), darkGround: RGBColor(0x9698BA))

    /// The roster in slot order, exactly the apps/ios/DESIGN.md §3 table order.
    /// Slot order is part of the (proposed) cross-client contract: reordering
    /// reassigns everyone's color.
    public static let colors: [IdentityColor] = [
        violet, orange, teal, pink, gold, blue,
        green, brown, plum, sky, red, slate,
    ]

    /// Roster slot for a user: `fnv1a32(user_id) mod 12`. Deterministic and
    /// device-independent, so the same user resolves to the same slot everywhere
    /// (root DESIGN.md §8). PROPOSED mapping, pending ratification (header note).
    public static func slot(for userId: String) -> Int {
        Int(IdentityHash.fnv1a32(userId) % UInt32(colors.count))
    }

    /// The slot of the colour the server gives a user, for somebody no wire string has come for yet:
    /// `slot(forWireColor:)` of the string the server would derive.
    public static func wireSlot(for userId: String) -> Int {
        Int((IdentityHash.fnv1a32(userId) & 0xFFFFFF) % UInt32(colors.count))
    }

    /// The roster color for a user, via `slot(for:)`.
    public static func color(for userId: String) -> IdentityColor {
        colors[slot(for: userId)]
    }

    /// Roster slot from the wire color string (PROTOCOL.md §4 participant `color`).
    /// The server derives that string from the identity hash (`hash & 0xffffff`
    /// formatted `#RRGGBB`, apps/session/src/color.ts) and the server's string is
    /// authoritative: slotting from it keeps every client on the same slot given the
    /// same wire, even if a local hash port drifted. Note this and `slot(for:)` take
    /// different residues (low 24 bits vs the full hash, mod 12); wherever a wire
    /// string exists it wins, and `slot(for:)` is the offline fallback. Returns nil
    /// unless the string is exactly `#` plus six ASCII hex digits (case-insensitive,
    /// folded bytewise per INV-1).
    public static func slot(forWireColor color: String) -> Int? {
        let bytes = Array(color.utf8)
        guard bytes.count == 7, bytes[0] == UInt8(ascii: "#") else { return nil }
        var value: UInt32 = 0
        for byte in bytes.dropFirst() {
            let digit: UInt32
            switch byte {
            case UInt8(ascii: "0")...UInt8(ascii: "9"): digit = UInt32(byte - UInt8(ascii: "0"))
            case UInt8(ascii: "A")...UInt8(ascii: "F"): digit = UInt32(byte - UInt8(ascii: "A")) + 10
            case UInt8(ascii: "a")...UInt8(ascii: "f"): digit = UInt32(byte - UInt8(ascii: "a")) + 10
            default: return nil
            }
            value = value << 4 | digit
        }
        return Int(value % UInt32(colors.count))
    }

    /// The roster color for a wire color string, via `slot(forWireColor:)`.
    public static func color(forWireColor color: String) -> IdentityColor? {
        slot(forWireColor: color).map { colors[$0] }
    }
}
