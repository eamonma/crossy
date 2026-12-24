// JSON as it was sent. A puzzle is one JSON document that other versions of Crossy also write, so what
// this app does not know has to go back as it came (INV-S15). Decoding into Swift types would drop a
// field, and Foundation's number would round one; here a number keeps the text it was written in, and
// two strings are equal when their scalars are. Swift's own `==` also takes a letter and its accent for
// the one character they make, and would lose one of two keys spelled that way.

public enum JSONValue: Sendable, Unlogged {
    case null
    case bool(Bool)
    case number(JSONNumber)
    case string(String)
    case array([JSONValue])
    case object(JSONObject)
}

/// Whether two strings are the same scalar for scalar.
func sameText(_ a: String, _ b: String) -> Bool {
    a.utf8.elementsEqual(b.utf8)
}

/// Whether one string sorts before another by UTF-16 code unit, as every reader sorts them.
func sortsBefore(_ a: String, _ b: String) -> Bool {
    a.utf16.lexicographicallyPrecedes(b.utf16)
}

// MARK: - Equality: the same JSON value, whatever the order of an object's keys

extension JSONValue: Equatable {
    public static func == (a: JSONValue, b: JSONValue) -> Bool {
        switch (a, b) {
        case (.null, .null): return true
        case (.bool(let a), .bool(let b)): return a == b
        case (.number(let a), .number(let b)): return a == b
        case (.string(let a), .string(let b)): return sameText(a, b)
        case (.array(let a), .array(let b)): return a == b
        case (.object(let a), .object(let b)): return a == b
        default: return false
        }
    }
}

/// A number in the text it was written in.
public struct JSONNumber: Sendable, Equatable, Unlogged {
    public let text: String

    init(text: String) { self.text = text }
    public init(_ whole: Int) { text = String(whole) }

    /// Nil for a value JSON cannot hold.
    public init?(_ value: Double) {
        guard value.isFinite else { return nil }
        let isWhole = value == value.rounded() && abs(value) < 1e15
        text = isWhole ? String(Int(value)) : String(value)
    }

    public var double: Double { Double(text) ?? .nan }

    /// Nil when it is not whole, or is past what a double counts exactly.
    public var whole: Int? {
        let value = double
        guard value == value.rounded(), abs(value) <= 9_007_199_254_740_991 else { return nil }
        return Int(value)
    }

    /// By value, and never through a double, which would make two long numbers one.
    public static func == (a: JSONNumber, b: JSONNumber) -> Bool {
        if a.text == b.text { return true }
        guard let a = a.decimal, let b = b.decimal else { return false }
        return a == b
    }

    /// The value as digits with no zero at either end, times a power of ten.
    private struct Decimal: Equatable {
        var isNegative = false
        var digits: [UInt8] = []
        var exponent = 0
    }

    private var decimal: Decimal? {
        let parts = text.split(whereSeparator: { $0 == "e" || $0 == "E" })
        guard let mantissa = parts.first else { return nil }
        var decimal = Decimal()
        if parts.count == 2 {
            guard let exponent = Int(parts[1]), abs(exponent) < 1_000_000_000 else { return nil }
            decimal.exponent = exponent
        }
        var pastPoint = false
        for byte in mantissa.utf8 {
            switch byte {
            case UInt8(ascii: "-"): decimal.isNegative = true
            case UInt8(ascii: "."): pastPoint = true
            default:
                if pastPoint { decimal.exponent -= 1 }
                if byte != UInt8(ascii: "0") || !decimal.digits.isEmpty {
                    decimal.digits.append(byte)
                }
            }
        }
        while decimal.digits.last == UInt8(ascii: "0") {
            decimal.digits.removeLast()
            decimal.exponent += 1
        }
        return decimal.digits.isEmpty ? Decimal() : decimal
    }
}

/// An object's fields, in the order they came.
public struct JSONObject: Sendable, Unlogged {
    public private(set) var keys: [String] = []
    private var values: [JSONValue] = []
    /// Where each key is, once there are too many to look through. The answers of a puzzle run to
    /// thousands; a square has three fields.
    private var places: [ExactText: Int] = [:]
    private static let few = 8

    /// A key, equal to another scalar for scalar.
    private struct ExactText: Hashable, Sendable {
        let text: String
        static func == (a: Self, b: Self) -> Bool { sameText(a.text, b.text) }
        func hash(into hasher: inout Hasher) {
            for byte in text.utf8 { hasher.combine(byte) }
        }
    }

    private func place(of key: String) -> Int? {
        if keys.count > Self.few { return places[ExactText(text: key)] }
        return keys.firstIndex { sameText($0, key) }
    }

    /// Note where the last key is. The first to be too many notes them all.
    private mutating func noteLast() {
        guard keys.count > Self.few else { return }
        if keys.count == Self.few + 1 {
            noteAll()
        } else {
            places[ExactText(text: keys[keys.count - 1])] = keys.count - 1
        }
    }

    private mutating func noteAll() {
        places = [:]
        guard keys.count > Self.few else { return }
        for (i, key) in keys.enumerated() { places[ExactText(text: key)] = i }
    }

    public init() {}

    public init(_ fields: [(String, JSONValue)]) {
        for (key, value) in fields { self[key] = value }
    }

    public var isEmpty: Bool { keys.isEmpty }
    public var count: Int { keys.count }
    public var fields: [(key: String, value: JSONValue)] {
        zip(keys, values).map { (key: $0, value: $1) }
    }

    /// Setting nil takes the field out.
    public subscript(key: String) -> JSONValue? {
        get { place(of: key).map { values[$0] } }
        set {
            switch (place(of: key), newValue) {
            case (nil, nil): break
            case (nil, let value?):
                keys.append(key)
                values.append(value)
                noteLast()
            case (let i?, let value?): values[i] = value
            case (let i?, nil):
                keys.remove(at: i)
                values.remove(at: i)
                noteAll()
            }
        }
    }

    /// Without some fields.
    func without(_ taken: String...) -> JSONObject {
        var copy = self
        for key in taken { copy[key] = nil }
        return copy
    }
}

extension JSONObject: Equatable {
    public static func == (a: JSONObject, b: JSONObject) -> Bool {
        a.count == b.count && a.fields.allSatisfy { b[$0.key] == $0.value }
    }
}

// MARK: - Reading

extension JSONValue {
    /// Nil for bytes that are not one JSON value in UTF-8, or that Swift could not hold exactly.
    public init?(parsing bytes: some Sequence<UInt8>) {
        let bytes = Array(bytes)
        // Decoding puts a replacement where the bytes are not UTF-8.
        guard String(decoding: bytes, as: UTF8.self).utf8.elementsEqual(bytes) else { return nil }
        var reader = Reader(bytes: bytes)
        guard let value = try? reader.document() else { return nil }
        self = value
    }

    public init?(_ text: String) {
        self.init(parsing: text.utf8)
    }
}

private struct Reader {
    struct NotJSON: Error {}

    let bytes: [UInt8]
    private var at = 0
    /// How far in the values may go. No puzzle comes near it.
    private static let deepest = 256

    init(bytes: [UInt8]) { self.bytes = bytes }

    mutating func document() throws -> JSONValue {
        let value = try value(depth: 0)
        skipSpace()
        guard at == bytes.count else { throw NotJSON() }
        return value
    }

    private var next: UInt8? { at < bytes.count ? bytes[at] : nil }

    private mutating func skipSpace() {
        while let byte = next, byte == 0x20 || byte == 0x0A || byte == 0x0D || byte == 0x09 {
            at += 1
        }
    }

    private mutating func take(_ character: Unicode.Scalar) -> Bool {
        guard next == UInt8(ascii: character) else { return false }
        at += 1
        return true
    }

    private mutating func expect(_ word: String) throws {
        for scalar in word.unicodeScalars {
            guard take(scalar) else { throw NotJSON() }
        }
    }

    private mutating func value(depth: Int) throws -> JSONValue {
        guard depth <= Self.deepest else { throw NotJSON() }
        skipSpace()
        switch next {
        case UInt8(ascii: "n"):
            try expect("null")
            return .null
        case UInt8(ascii: "t"):
            try expect("true")
            return .bool(true)
        case UInt8(ascii: "f"):
            try expect("false")
            return .bool(false)
        case UInt8(ascii: "\""): return .string(try string())
        case UInt8(ascii: "["): return .array(try array(depth: depth))
        case UInt8(ascii: "{"): return .object(try object(depth: depth))
        default: return .number(try number())
        }
    }

    private mutating func array(depth: Int) throws -> [JSONValue] {
        try expect("[")
        skipSpace()
        if take("]") { return [] }
        var values: [JSONValue] = []
        while true {
            values.append(try value(depth: depth + 1))
            skipSpace()
            if take("]") { return values }
            try expect(",")
        }
    }

    private mutating func object(depth: Int) throws -> JSONObject {
        try expect("{")
        skipSpace()
        var object = JSONObject()
        if take("}") { return object }
        while true {
            skipSpace()
            let key = try string()
            skipSpace()
            try expect(":")
            object[key] = try value(depth: depth + 1)
            skipSpace()
            if take("}") { return object }
            try expect(",")
        }
    }

    private mutating func digits() throws {
        let start = at
        while let byte = next, (0x30...0x39).contains(byte) { at += 1 }
        guard at > start else { throw NotJSON() }
    }

    private mutating func number() throws -> JSONNumber {
        let start = at
        _ = take("-")
        if !take("0") { try digits() }
        if take(".") { try digits() }
        if take("e") || take("E") {
            if !take("+") { _ = take("-") }
            try digits()
        }
        return JSONNumber(text: String(decoding: bytes[start..<at], as: UTF8.self))
    }

    private mutating func string() throws -> String {
        try expect("\"")
        var out: [UInt8] = []
        while let byte = next {
            at += 1
            switch byte {
            case UInt8(ascii: "\""): return String(decoding: out, as: UTF8.self)
            case UInt8(ascii: "\\"): out.append(contentsOf: try escaped().utf8)
            case 0..<0x20: throw NotJSON()
            default: out.append(byte)
            }
        }
        throw NotJSON()
    }

    private mutating func escaped() throws -> String {
        guard let byte = next else { throw NotJSON() }
        at += 1
        switch byte {
        case UInt8(ascii: "\""): return "\""
        case UInt8(ascii: "\\"): return "\\"
        case UInt8(ascii: "/"): return "/"
        case UInt8(ascii: "b"): return "\u{8}"
        case UInt8(ascii: "f"): return "\u{C}"
        case UInt8(ascii: "n"): return "\n"
        case UInt8(ascii: "r"): return "\r"
        case UInt8(ascii: "t"): return "\t"
        case UInt8(ascii: "u"): return String(Character(try scalar()))
        default: throw NotJSON()
        }
    }

    /// After `\u`. Half of a pair is not a scalar, and is refused: Swift would put another in its place.
    private mutating func scalar() throws -> Unicode.Scalar {
        let first = try hex()
        if let scalar = Unicode.Scalar(first) { return scalar }
        guard first < 0xDC00 else { throw NotJSON() }
        try expect("\\u")
        let second = try hex()
        guard (0xDC00...0xDFFF).contains(second),
            let scalar = Unicode.Scalar(0x10000 + (first - 0xD800) << 10 + (second - 0xDC00))
        else { throw NotJSON() }
        return scalar
    }

    private mutating func hex() throws -> UInt32 {
        var value: UInt32 = 0
        for _ in 0..<4 {
            guard let byte = next, let digit = Character(Unicode.Scalar(byte)).hexDigitValue else {
                throw NotJSON()
            }
            value = value << 4 + UInt32(digit)
            at += 1
        }
        return value
    }
}

// MARK: - Writing

extension JSONValue {
    /// The value as JSON text.
    public var text: String {
        var out = ""
        write(to: &out)
        return out
    }

    private func write(to out: inout String) {
        switch self {
        case .null: out += "null"
        case .bool(let value): out += value ? "true" : "false"
        case .number(let number): out += number.text
        case .string(let text): Self.write(text, to: &out)
        case .array(let values):
            out += "["
            for (i, value) in values.enumerated() {
                if i > 0 { out += "," }
                value.write(to: &out)
            }
            out += "]"
        case .object(let object):
            out += "{"
            for (i, field) in object.fields.enumerated() {
                if i > 0 { out += "," }
                Self.write(field.key, to: &out)
                out += ":"
                field.value.write(to: &out)
            }
            out += "}"
        }
    }

    private static func write(_ text: String, to out: inout String) {
        out += "\""
        for scalar in text.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case "\0"..<" ":
                let hex = String(scalar.value, radix: 16)
                out += "\\u" + String(repeating: "0", count: 4 - hex.count) + hex
            default: out.unicodeScalars.append(scalar)
            }
        }
        out += "\""
    }
}
