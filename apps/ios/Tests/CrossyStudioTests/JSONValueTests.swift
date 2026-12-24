import Foundation
import XCTest

@testable import CrossyStudio

// JSON goes back as it came (INV-S15). Checked against Foundation's own reader where the two agree,
// and on its own where Foundation would lose something.

final class JSONValueTests: XCTestCase {
    private func parse(
        _ text: String, file: StaticString = #filePath, line: UInt = #line
    ) throws -> JSONValue {
        try XCTUnwrap(JSONValue(text), text, file: file, line: line)
    }

    func test_whatWasSentGoesBack_INVS15() throws {
        for text in [
            "null", "true", "false", "0", "-0", "12", "-1.5", "0.1", "1e3", "1E-7", "\"\"", "\"é\"",
            "[]", "{}", "[1,[2,[]],{}]", #"{"a":1,"b":{"c":[null,true,"x"]}}"#,
            // Past what a double holds.
            "9007199254740993", "12345678901234567890123", "0.12345678901234567891", "1e400", "50.0",
            // Order is kept, and keys that are numbers do not move.
            #"{"b":1,"a":2,"10":3,"9":4}"#,
        ] {
            XCTAssertEqual(try parse(text).text, text)
        }
    }

    func test_spaceIsReadAndNotKept() throws {
        XCTAssertEqual(try parse(" \n\t{ \"a\" : [ 1 , 2 ] }\r\n").text, #"{"a":[1,2]}"#)
    }

    func test_strings_escapesAndAll() throws {
        let cases: [(String, String)] = [
            (#""\"\\\/\b\f\n\r\t""#, "\"\\/\u{8}\u{C}\n\r\t"),
            (#""Aé中""#, "Aé中"),
            (#""😀""#, "😀"),
            ("\"👩‍👩‍👧 \u{2028}\"", "👩‍👩‍👧 \u{2028}"),
            (#""\u0000\u001f""#, "\0\u{1F}"),
        ]
        for (json, text) in cases {
            guard case .string(let read) = try parse(json) else { return XCTFail(json) }
            XCTAssertEqual(Array(read.unicodeScalars), Array(text.unicodeScalars), json)
            // Out and in again, and Foundation reads the same.
            let written = JSONValue.string(text).text
            XCTAssertEqual(try parse(written), .string(text))
            let foundation = try JSONSerialization.jsonObject(
                with: Data(written.utf8), options: .fragmentsAllowed)
            XCTAssertEqual(foundation as? String, text)
        }
    }

    func test_whatIsNotJSONDoesNotRead() {
        for text in [
            "", " ", "nul", "tru", "01", "1.", ".5", "+1", "1e", "-", "NaN", "\"", "\"\n\"", #""\x""#,
            #""\u12""#, "[", "[1,]", "[1 2]", "{", "{a:1}", #"{"a"}"#, #"{"a":1,}"#, "1 2", "[]]",
        ] {
            XCTAssertNil(JSONValue(text), text)
        }
        XCTAssertNil(JSONValue(parsing: [0x22, 0xFF, 0x22]), "not UTF-8")
    }

    /// Half of a pair is not a character, and Swift would put another in its place. The document is
    /// refused rather than changed.
    func test_halfAPairIsRefused_neverReplaced_INVS15() {
        for text in [#""\ud83d""#, #""\ude00""#, #""\ud83dx""#, #""\ud83dA""#] {
            XCTAssertNil(JSONValue(text), text)
        }
    }

    func test_nestingHasALimit_soAFileCannotEndTheApp() {
        let deep = String(repeating: "[", count: 100_000) + String(repeating: "]", count: 100_000)
        XCTAssertNil(JSONValue(deep))
        let fine = String(repeating: "[", count: 200) + String(repeating: "]", count: 200)
        XCTAssertEqual(JSONValue(fine)?.text, fine)
    }

    // MARK: - Equality

    func test_equalMeansTheSameValues_whateverTheOrder_PROTOCOL12c() throws {
        XCTAssertEqual(try parse(#"{"a":1,"b":[2]}"#), try parse(#"{"b":[2],"a":1}"#))
        XCTAssertNotEqual(try parse("[1,2]"), try parse("[2,1]"))
        XCTAssertNotEqual(try parse(#"{"a":null}"#), try parse("{}"))
        XCTAssertNotEqual(try parse("1"), try parse("true"))
        XCTAssertNotEqual(try parse("1"), try parse(#""1""#))
    }

    func test_numbersAreEqualByValue_andNeverRounded() throws {
        for (a, b) in [
            ("50", "50.0"), ("50", "5e1"), ("0.5", "5E-1"), ("0", "-0"), ("100", "1e+2"),
            ("0.0", "0e9"),
        ] {
            XCTAssertEqual(try parse(a), try parse(b), "\(a) \(b)")
        }
        for (a, b) in [
            ("1", "-1"), ("9007199254740992", "9007199254740993"), ("1", "10"), ("0.1", "0.01"),
            ("1e400", "1e401"),
        ] {
            XCTAssertNotEqual(try parse(a), try parse(b), "\(a) \(b)")
        }
    }

    func test_twoSpellingsOfOneAccent_areTwoStringsAndTwoKeys_INVS15() throws {
        let json = "{\"\u{E9}\":1,\"e\u{301}\":2}"
        let object = try parse(json)
        XCTAssertEqual(object.text, json)
        XCTAssertNotEqual(JSONValue.string("\u{E9}"), .string("e\u{301}"))
    }

    // MARK: - Objects

    func test_anObjectsFields_setReplacedAndTakenOut() {
        // Long enough to be looked up another way than a short one.
        var object = JSONObject()
        for i in 0..<40 { object["k\(i)"] = .number(JSONNumber(i)) }
        object["k3"] = .null
        object["k7"] = nil
        object["none"] = nil
        XCTAssertEqual(object.count, 39)
        XCTAssertEqual(object["k3"], .null)
        XCTAssertNil(object["k7"])
        XCTAssertEqual(object["k39"], .number(JSONNumber(39)))
        XCTAssertEqual(object.keys.prefix(8), ["k0", "k1", "k2", "k3", "k4", "k5", "k6", "k8"])
        object["k7"] = .bool(true)
        XCTAssertEqual(object.keys.last, "k7")
    }

    func test_ofOneKeyTwice_theLastIsRead() throws {
        XCTAssertEqual(try parse(#"{"a":1,"b":2,"a":3}"#).text, #"{"a":3,"b":2}"#)
    }

    func test_numbersThisAppWrites() {
        XCTAssertEqual(JSONNumber(50.0)?.text, "50")
        XCTAssertEqual(JSONNumber(0.1)?.text, "0.1")
        XCTAssertNil(JSONNumber(.infinity))
        XCTAssertNil(JSONNumber(.nan))
        XCTAssertEqual(JSONNumber(text: "5e1").whole, 50)
        XCTAssertNil(JSONNumber(text: "0.5").whole)
        XCTAssertNil(JSONNumber(text: "1e400").whole)
        for value in [1e-9, 1.5e300, -2.25, 123456789012345680.0] {
            let text = JSONNumber(value)?.text ?? ""
            XCTAssertEqual(JSONValue(text)?.text, text, "valid JSON")
            XCTAssertEqual(Double(text), value)
        }
    }

    // MARK: - Nothing is printed

    func test_nothingOfAValueIsPrinted_INVS11() throws {
        let value = try parse(#"{"SECRET":["SECRET",{"a":"SECRET"}]}"#)
        guard case .object(let object) = value else { return XCTFail("an object") }
        for one in [value, object, [value], ["x": object]] as [Any] {
            var printed = "\(one) \(String(reflecting: one))"
            dump(one, to: &printed)
            XCTAssertFalse(printed.contains("SECRET"), printed)
        }
    }
}
