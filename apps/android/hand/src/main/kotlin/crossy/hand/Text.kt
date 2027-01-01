// A hand as text: base64url with no padding (packages/hand/HAND.md, "As text"). Written out here because a platform's own
// decoder lets through what another's does not.
package crossy.hand

private const val LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

const val LONGEST_TEXT = (Hand.LONGEST_BYTES * 4 + 2) / 3

/** Null for a hand that has no bytes. */
fun Hand.text(): String? {
    val bytes = bytes() ?: return null
    val text = StringBuilder()
    var held = 0
    var bits = 0
    for (byte in bytes) {
        held = (held shl 8) or (byte.toInt() and 255)
        bits += 8
        while (bits >= 6) {
            bits -= 6
            text.append(LETTERS[held shr bits])
            held = held and ((1 shl bits) - 1)
        }
    }
    if (bits > 0) text.append(LETTERS[held shl (6 - bits)])
    return text.toString()
}

fun Hand.Companion.read(text: String): HandRead {
    val start = decoded(text.take(4)) ?: return HandRead.Refused(HandRefusal.TEXT)
    if (start.isNotEmpty() && start[0].toInt() != VERSION) return HandRead.Refused(HandRefusal.VERSION)
    if (text.length > LONGEST_TEXT) return HandRead.Refused(HandRefusal.LONG)
    val bytes = decoded(text) ?: return HandRead.Refused(HandRefusal.TEXT)
    return read(bytes)
}

private fun decoded(text: String): ByteArray? {
    if (text.length % 4 == 1) return null
    val bytes = ByteArray(text.length * 6 / 8)
    var at = 0
    var held = 0
    var bits = 0
    for (letter in text) {
        val six = LETTERS.indexOf(letter)
        if (six < 0) return null
        held = (held shl 6) or six
        bits += 6
        if (bits < 8) continue
        bits -= 8
        bytes[at++] = (held shr bits).toByte()
        held = held and ((1 shl bits) - 1)
    }
    return if (held == 0) bytes else null
}
