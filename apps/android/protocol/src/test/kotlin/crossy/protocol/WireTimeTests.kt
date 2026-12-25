package crossy.protocol

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// Times are ISO 8601 UTC from more than one service, with and without milliseconds, so they are
// compared as times and never as text (vectors/crews/README.md). Twin of apps/ios WireTimeTests.swift.
class WireTimeTests {
    private val whole = 1_797_969_600_000

    @Test
    fun aTimeIsMillisecondsSince1970() {
        assertEquals(0, WireTime.milliseconds("1970-01-01T00:00:00Z"))
        assertEquals(whole, WireTime.milliseconds("2026-12-22T20:00:00.000Z"))
        assertEquals(1_709_251_199_999, WireTime.milliseconds("2024-02-29T23:59:59.999Z"))
        assertEquals(-500, WireTime.milliseconds("1969-12-31T23:59:59.500Z"))
    }

    @Test
    fun theFractionIsOptionalAndAnyLength() {
        assertEquals(whole, WireTime.milliseconds("2026-12-22T20:00:00Z"))
        assertEquals(whole + 500, WireTime.milliseconds("2026-12-22T20:00:00.5Z"))
        assertEquals(whole + 123, WireTime.milliseconds("2026-12-22T20:00:00.123456789012Z"))
    }

    @Test
    fun anOffsetIsReadAndUtcIsTheSameInstant() {
        assertEquals(whole, WireTime.milliseconds("2026-12-22T20:00:00+00:00"))
        assertEquals(whole, WireTime.milliseconds("2026-12-22T13:00:00-07:00"))
    }

    @Test
    fun anythingElseIsNotATime() {
        for (text in listOf(
            "", "yesterday", "2026-12-22", "2026-13-22T20:00:00Z", "2026-02-30T20:00:00Z",
            "2026-12-22T24:00:01Z", "2026-12-22T20:60:00Z", "2026-12-22T20:00:00", "2026-12-22T20:00:00.Z",
            "2026-12-22T20:00:00Zz", "２026-12-22T20:00:00Z", "2026-12-22T20:00:00+24:00",
        )) {
            assertNull(WireTime.milliseconds(text), text)
        }
    }
}
