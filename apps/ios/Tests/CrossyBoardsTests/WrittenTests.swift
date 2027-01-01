import CrossyProtocol
import XCTest

@testable import CrossyBoards

// A number is as long here as every other reader has it, since a strip is measured by its JSON.

final class WrittenTests: XCTestCase {
    func test_aNumberIsWrittenAsEveryReaderWritesIt_PROTOCOL12() {
        let all: [(Double, String)] = [
            (0, "0"), (-0.0, "0"), (12, "12"), (-3.5, "-3.5"), (0.1, "0.1"), (0.00001, "0.00001"),
            (-0.0000012, "-0.0000012"), (1e-7, "1e-7"), (1.5e-9, "1.5e-9"), (1e20, "100000000000000000000"),
            (1e21, "1e+21"), (1.5e300, "1.5e+300"), (0.1 + 0.2, "0.30000000000000004"),
        ]
        for (value, text) in all { XCTAssertEqual(Written.number(value), text) }
    }

    func test_theBytesAreThoseOfTheJSON_PROTOCOL12() {
        let text = #"{"a":[1,-2.5,true,false,null],"bé":"\"\\\n\u0001 🌊","c":{},"d":[]}"#
        XCTAssertEqual(Written.bytes(SentJSON(Data(text.utf8))!), text.utf8.count)
    }
}
