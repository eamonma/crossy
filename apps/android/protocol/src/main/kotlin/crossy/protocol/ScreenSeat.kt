// The member side of screen seats (PROTOCOL.md §12b): the room menu's REST shapes and the one rule
// for reading a TV's pairing code. Twin of the member shapes in packages/protocol/src/seat.ts,
// apps/ios CrossyProtocol/ScreenSeat.swift and the iOS `ScreenCode.read`. A member redeems a TV's
// code from inside the room, lists the room's live seats and disconnects one. The TV's own shapes
// (its pairing, its poll, its token) are the TV's and have no twin here: a phone never holds a
// seat credential, and a code is never redeemed from a link the app was opened with (§12b step 2).

package crossy.protocol

import kotlinx.serialization.Serializable

/** The pairing code's rules (§12b): six of 28 characters, digits and capitals with every
 *  look-alike pair thinned. Twin of `SCREEN_CODE_ALPHABET` and `SCREEN_CODE_LENGTH`. */
public object ScreenCodeRule {
    public const val ALPHABET: String = "3479ABCDEFGHJKLMNPQRSTUVWXYZ"
    public const val LENGTH: Int = 6

    /** At most this many live seats per game; one more redemption is refused `SCREEN_LIMIT`. */
    public const val SEATS_PER_GAME_MAX: Int = 4
}

/** `POST /games/{id}/screens` body: the code as read on this phone; the API reads it again. */
@Serializable
public data class RedeemScreenRequest(val code: String)

/** `POST /games/{id}/screens` (201): the seat now bound to the room, awaiting its TV's poll.
 *  `expiresAt` stays the ISO 8601 wire string (§3). */
@Serializable
public data class RedeemScreenResponse(
    val seatId: String,
    val expiresAt: String,
)

/** One live seat as a member sees it in the room menu. `pairedBy` is the member who redeemed the
 *  code; `expiresAt` is the effective expiry. There is no free-text label (§12b). */
@Serializable
public data class ScreenSeatView(
    val seatId: String,
    val pairedBy: String,
    val createdAt: String,
    val expiresAt: String,
)

/** `GET /games/{id}/screens`: the game's live seats, oldest first. */
@Serializable
public data class ScreenSeatList(val screens: List<ScreenSeatView>)

/**
 * Reading a TV's code as typed or scanned (PROTOCOL.md §12b), the rule `vectors/party/seat.json`'s
 * code cases pin. The phone reads before it sends, so a typo is caught in the field; the API reads
 * again and is the authority. A `/tv/{code}` link the in-app scanner saw reads as its one segment,
 * query and fragment ignored; any other link is no code. ASCII whitespace (tab, line feed, carriage
 * return, space) and `-` are removed, nothing else, and casing is ASCII only (INV-1). Works on code
 * points, never UTF-16 units or grapheme clusters, so `\r\n` is two removals and an astral
 * character is one failure.
 */
public object ScreenCode {
    /** The canonical six characters, or null when the input is no code. */
    public fun read(input: String): String? {
        val points = input.codePoints().toArray()
        val unwrapped = unwrapLink(points) ?: return null
        val code = StringBuilder()
        for (point in unwrapped) {
            if (point in REMOVED) continue
            code.appendCodePoint(asciiUpper(point))
        }
        if (code.codePointCount(0, code.length) != ScreenCodeRule.LENGTH) return null
        if (!code.all { it in ScreenCodeRule.ALPHABET }) return null
        return code.toString()
    }

    private val REMOVED = setOf(0x09, 0x0A, 0x0D, 0x20, 0x2D)

    private fun asciiUpper(point: Int): Int = if (point in 0x61..0x7A) point - 0x20 else point

    private fun asciiLower(point: Int): Int = if (point in 0x41..0x5A) point + 0x20 else point

    private fun startsWith(points: IntArray, prefix: String): Boolean =
        points.size >= prefix.length && prefix.indices.all { asciiLower(points[it]) == prefix[it].code }

    /** A link's code: the one segment of a `/tv/` path. Not a link: the input as it is. Any other
     *  link: null. */
    private fun unwrapLink(points: IntArray): IntArray? {
        val rest = when {
            startsWith(points, "https://") -> points.copyOfRange(8, points.size)
            startsWith(points, "http://") -> points.copyOfRange(7, points.size)
            else -> return points
        }
        val end = rest.indexOfFirst { it == '?'.code || it == '#'.code }.let { if (it == -1) rest.size else it }
        val path = rest.copyOfRange(0, end)
        val slash = path.indexOf('/'.code)
        if (slash == -1) return null
        val segments = mutableListOf<IntArray>()
        var start = slash + 1
        for (i in start..path.size) {
            if (i == path.size || path[i] == '/'.code) {
                segments += path.copyOfRange(start, i)
                start = i + 1
            }
        }
        // "/tv/X" is exactly two segments after the host: "tv", then one non-empty code.
        if (segments.size != 2) return null
        if (!segments[0].contentEquals(intArrayOf('t'.code, 'v'.code))) return null
        if (segments[1].isEmpty()) return null
        return segments[1]
    }
}
