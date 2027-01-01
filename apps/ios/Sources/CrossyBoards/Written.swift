// What was read, as JSON again: for how much of it there is, which is counted in bytes, and for tests.

import CrossyProtocol

public enum Written {
    /// A number as JSON has it: no point where it is whole.
    public static func number(_ value: Double) -> String {
        if value == value.rounded(), abs(value) < 1e15 { return String(Int(value)) }
        let text = "\(value)"
        guard let e = text.firstIndex(of: "e"), let power = Int(text[text.index(after: e)...]) else { return text }
        guard (-6..<21).contains(power) else {
            return text[..<e].replacing(".0", with: "") + (power < 0 ? "e-" : "e+") + "\(abs(power))"
        }
        // Written out, as small a number or as large a one as a reader writes out.
        let isNegative = value < 0
        let digits = text[..<e].filter(\.isNumber)
        let bare = String(digits.reversed().drop { $0 == "0" }.reversed())
        let out =
            power < 0
            ? "0." + String(repeating: "0", count: -power - 1) + bare
            : bare + String(repeating: "0", count: max(0, power + 1 - bare.count))
        return (isNegative ? "-" : "") + out
    }

    /// How many bytes of UTF-8 a value takes as JSON with no spaces.
    public static func bytes(_ json: SentJSON) -> Int {
        switch json {
        case .null: 4
        case .bool(let bool): bool ? 4 : 5
        case .number(let value): number(value).utf8.count
        case .string(let text): bytes(text)
        case .array(let list): list.reduce(0) { $0 + bytes($1) } + max(0, list.count - 1) + 2
        case .object(let object):
            object.reduce(0) { $0 + bytes($1.key) + 1 + bytes($1.value) } + max(0, object.count - 1) + 2
        }
    }
    private static func bytes(_ text: String) -> Int {
        text.utf8.reduce(2) { sum, byte in
            switch byte {
            case UInt8(ascii: "\""), UInt8(ascii: "\\"), 8, 9, 10, 12, 13: sum + 2
            case 0..<32: sum + 6
            default: sum + 1
            }
        }
    }

    /// An object of whatever was said.
    public static func object(_ fields: [(String, SentJSON?)]) -> SentJSON {
        .object(fields.reduce(into: [:]) { object, field in object[field.0] = field.1 })
    }
    public static func list(_ numbers: [Double]) -> SentJSON { .array(numbers.map { .number($0) }) }
    static func list(_ texts: [String]) -> SentJSON { .array(texts.map { .string($0) }) }
}

extension BoardPart {
    var json: SentJSON { Written.list([from, to]) }
}
extension BoardTrack {
    var json: SentJSON {
        switch self {
        case .one(let value): .number(value)
        case .values(let all): Written.list(all)
        }
    }
}
extension BoardMark {
    var json: SentJSON {
        let said: (String, SentJSON) =
            switch ink {
            case .path(let path): ("path", .number(Double(path)))
            case .glow(let far): ("glow", .number(far))
            case .marks(let marks): ("marks", .array(marks.map(\.json)))
            }
        return Written.object([
            said, ("color", color?.json), ("line", line?.json), ("cut", cut ? .bool(true) : nil), ("see", see?.json),
            ("at", at.map { .array($0.map { Written.list($0.said) }) }), ("in", inside.map { .number(Double($0)) }),
            ("x", x?.json), ("y", y?.json), ("turn", turn?.json), ("size", size?.json), ("when", when?.json),
            ("ease", ease.map { .string($0.rawValue) }),
        ])
    }
}
extension BoardDrawing {
    public var json: SentJSON {
        Written.object([
            ("box", Written.list([box.x, box.y, box.w, box.h])), ("paths", Written.list(paths)),
            ("marks", .array(marks.map(\.json))),
        ])
    }
}
extension BoardColors {
    var json: SentJSON { Written.object([("day", Written.list(day)), ("night", Written.list(night))]) }
}
extension ArtFrame {
    var json: SentJSON {
        Written.object([("x", .number(x)), ("y", .number(y)), ("w", .number(w)), ("h", .number(h))])
    }
}
extension DressedLayer {
    public var json: SentJSON {
        let drawn: [(String, SentJSON?)] =
            switch self {
            case .picture(let layer): [("picture", .string(layer.picture))]
            case .drawn(let layer): [("drawing", layer.drawing.json), ("colors", layer.colors.json)]
            }
        return Written.object(
            drawn + [
                ("alt", alt.map { .string($0) } ?? .null), ("frame", frame.json),
                ("on", on.map { .string($0.rawValue) }), ("strength", strength.map { .number($0) }),
            ])
    }
}
extension StripSquares {
    var json: SentJSON {
        Written.object([
            ("cells", Written.list(cells.map(Double.init))), ("way", way.map { .string($0.rawValue) }),
            ("when", when?.json), ("line", line.map { .string($0) }),
        ])
    }
}
extension StripThingChange {
    var json: SentJSON {
        Written.object([
            ("shown", shown.map { .number($0) }), ("way", way.map { .string($0.rawValue) }),
            ("state", state.map { .number($0) }), ("strength", strength.map { .number($0) }),
            ("colors", colors?.json), ("frame", frame?.json), ("alt", alt.map { .string($0) }), ("when", when?.json),
            ("moves", moves?.json),
        ])
    }
}
extension StripBoard {
    var json: SentJSON {
        Written.object([
            ("ms", ms.map { .number($0) }), ("hold", hold.map { .number($0) }),
            ("things", things.isEmpty ? nil : .object(things.mapValues(\.json))),
            ("dark", dark.map { Written.object([("to", .number($0.to)), ("when", $0.when?.json)]) }),
            ("gone", gone?.json), ("lit", lit?.json),
        ])
    }
}
extension StripThing {
    var json: SentJSON {
        let drawn: (String, SentJSON) =
            switch body {
            case .drawing(let drawing): ("drawing", drawing.json)
            case .picture(let hash): ("picture", .string(hash))
            }
        return Written.object([
            ("id", .string(id)), ("on", on.map { .string($0.rawValue) }), ("over", over.map { .string($0.rawValue) }),
            ("ms", ms.map { .number($0) }), drawn,
        ])
    }
}
extension BoardStrip {
    public var json: SentJSON {
        Written.object([("things", .array(things.map(\.json))), ("boards", .array(boards.map(\.json)))])
    }
}
