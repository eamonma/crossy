// Reading an answer forgivingly (PROTOCOL.md section 14), as packages/protocol/src/reading.ts does: a
// row that does not read is dropped alone, since a newer server may send a kind this build has never
// heard of.

/// A value, or nil where it does not read. It never throws, so the list around it goes on.
private struct Attempt<Value: Decodable>: Decodable {
    let value: Value?

    init(from decoder: any Decoder) throws {
        value = try? Value(from: decoder)
    }
}

extension KeyedDecodingContainer {
    /// Every row that reads. A list that is missing or is not a list still throws.
    func rows<Row: Decodable>(_ type: Row.Type = Row.self, forKey key: Key) throws -> [Row] {
        try decode([Attempt<Row>].self, forKey: key).compactMap(\.value)
    }

    /// A time as its wire string, once it is known to be one.
    func time(forKey key: Key) throws -> String {
        try checkedTime(decode(String.self, forKey: key), forKey: key)
    }

    func timeIfPresent(forKey key: Key) throws -> String? {
        guard let text = try decodeIfPresent(String.self, forKey: key) else { return nil }
        return try checkedTime(text, forKey: key)
    }

    private func checkedTime(_ text: String, forKey key: Key) throws -> String {
        guard WireTime.milliseconds(text) != nil else { throw unreadable(key, "not a time") }
        return text
    }

    func unreadable(_ key: Key, _ why: String) -> DecodingError {
        .dataCorruptedError(forKey: key, in: self, debugDescription: why)
    }
}
