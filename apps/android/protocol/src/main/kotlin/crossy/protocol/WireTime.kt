// Reading a wire time to compare it. Times arrive as ISO 8601 strings from more than one service, with
// and without a fraction, and stay strings on the types here; a rule that has to order two of them reads
// both with this and never compares the text. Twin of apps/ios WireTime.swift.

package crossy.protocol

import java.time.DateTimeException
import java.time.OffsetDateTime
import java.time.ZoneOffset

public object WireTime {
    /** Only ASCII digits, whatever the phone's language. */
    private val shape = Regex(
        "([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\\.([0-9]+))?" +
            "(?:Z|([+-])([0-9]{2}):([0-9]{2}))",
    )

    /** An ISO 8601 date and time with its offset (`Z` or `±hh:mm`), as milliseconds since 1970. Null for
     *  anything else. A longer fraction is cut to milliseconds. */
    public fun milliseconds(iso: String): Long? {
        val parts = shape.matchEntire(iso)?.groupValues ?: return null
        fun number(i: Int): Int = parts[i].toInt()
        val offset = if (parts[8].isEmpty()) {
            0
        } else {
            val minutes = number(9) * 60 + number(10)
            if (number(9) > 23 || number(10) > 59) return null
            if (parts[8] == "-") -minutes else minutes
        }
        val fraction = parts[7].take(3).padEnd(3, '0').toInt()
        return try {
            val local = OffsetDateTime.of(
                number(1), number(2), number(3), number(4), number(5), number(6), 0, ZoneOffset.UTC,
            )
            (local.toEpochSecond() - offset * 60L) * 1000 + fraction
        } catch (_: DateTimeException) {
            null
        }
    }
}
