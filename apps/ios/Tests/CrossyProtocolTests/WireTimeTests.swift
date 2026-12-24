import CrossyProtocol
import XCTest

// Times are ISO 8601 UTC from more than one service, with and without milliseconds, so they are
// compared as times and never as text (vectors/crews/README.md).

final class WireTimeTests: XCTestCase {
    func test_aTimeIsMillisecondsSince1970() {
        XCTAssertEqual(WireTime.milliseconds("1970-01-01T00:00:00Z"), 0)
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T20:00:00.000Z"), 1_797_969_600_000)
        XCTAssertEqual(WireTime.milliseconds("2024-02-29T23:59:59.999Z"), 1_709_251_199_999)
        XCTAssertEqual(WireTime.milliseconds("1969-12-31T23:59:59.500Z"), -500)
    }

    func test_theFractionIsOptionalAndAnyLength() {
        let whole = WireTime.milliseconds("2026-12-22T20:00:00.000Z")
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T20:00:00Z"), whole)
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T20:00:00.5Z"), whole.map { $0 + 500 })
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T20:00:00.123456Z"), whole.map { $0 + 123 })
    }

    func test_anOffsetIsReadAndUTCIsTheSameInstant() {
        let whole = WireTime.milliseconds("2026-12-22T20:00:00.000Z")
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T20:00:00+00:00"), whole)
        XCTAssertEqual(WireTime.milliseconds("2026-12-22T13:00:00-07:00"), whole)
    }

    func test_anythingElseIsNotATime() {
        for text in [
            "", "yesterday", "2026-12-22", "2026-13-22T20:00:00Z", "2026-02-30T20:00:00Z",
            "2026-12-22T24:00:01Z", "2026-12-22T20:60:00Z", "2026-12-22T20:00:00", "2026-12-22T20:00:00.Z",
            "2026-12-22T20:00:00Zz", "２026-12-22T20:00:00Z",
        ] {
            XCTAssertNil(WireTime.milliseconds(text), text)
        }
    }
}
