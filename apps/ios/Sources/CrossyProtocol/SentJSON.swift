// JSON as it was sent, for the parts of a payload that are read by rules of their own and never by their shape
// alone: what is drawn on a board, and what a puzzle ends with. What cannot be read there was never said, so it may
// not cost the payload around it.

import Foundation

public typealias SentJSON = EndgameJSON

extension EndgameJSON: Codable {
    public init(from decoder: any Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() {
            self = .null
        } else if let bool = try? value.decode(Bool.self) {
            self = .bool(bool)
        } else if let number = try? value.decode(Double.self) {
            self = .number(number)
        } else if let text = try? value.decode(String.self) {
            self = .string(text)
        } else if let list = try? value.decode([EndgameJSON].self) {
            self = .array(list)
        } else if let object = try? value.decode([String: EndgameJSON].self) {
            self = .object(object)
        } else {
            // A number that no double holds.
            self = .null
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var value = encoder.singleValueContainer()
        switch self {
        case .null: try value.encodeNil()
        case .bool(let bool): try value.encode(bool)
        case .number(let number): try value.encode(number)
        case .string(let text): try value.encode(text)
        case .array(let list): try value.encode(list)
        case .object(let object): try value.encode(object)
        }
    }

    /// Nil for bytes that are not JSON.
    public init?(_ data: Data) {
        guard let read = EndgameWire.parse(data) else { return nil }
        self = read
    }

    public subscript(key: String) -> EndgameJSON? {
        if case .object(let object) = self { object[key] } else { nil }
    }
    public var list: [EndgameJSON]? {
        if case .array(let list) = self { list } else { nil }
    }
    public var text: String? {
        if case .string(let text) = self { text } else { nil }
    }
    /// A number that is one.
    public var number: Double? {
        if case .number(let number) = self, number.isFinite { number } else { nil }
    }
}
