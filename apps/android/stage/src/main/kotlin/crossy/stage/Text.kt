// Words and numbers as a show is written in. Only ASCII is ever changed (INV-1), and what a space is is JavaScript's
// answer, on every phone.

package crossy.stage

import java.math.BigDecimal

internal fun isSpace(c: Char): Boolean = c.isWhitespace() && c !in '\u001C'..'\u001F' || c == '﻿'

internal fun isDigit(c: Char): Boolean = c in '0'..'9'

internal fun isLetter(c: Char): Boolean = c in 'A'..'Z' || c in 'a'..'z'

internal fun upper(text: String): String = text.map { if (it in 'a'..'z') it - 32 else it }.joinToString("")

internal fun lower(text: String): String = text.map { if (it in 'A'..'Z') it + 32 else it }.joinToString("")

/** To three places, which is a tenth of a pixel. A zero has no sign. */
internal fun rounded(value: Double): Double = Math.round(value * 1000) / 1000.0

/** A number of three places at the most, as JSON has it: no point where it is whole. */
internal fun written(value: Double): String =
    BigDecimal.valueOf(Math.round(value * 1000), 3).stripTrailingZeros().toPlainString()
