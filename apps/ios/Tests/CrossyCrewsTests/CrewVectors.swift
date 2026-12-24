import Foundation

// Reading vectors/crews, by path from this file. Strict: an object with a key the reader does not
// know, or without one it needs, is an error naming the case, so a vector this reader half understands
// cannot pass.

struct VectorError: Error, CustomStringConvertible {
    let description: String
}

enum CrewVectors {
    static let folder = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyCrewsTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/crews", isDirectory: true)

    static func read(_ file: String) throws -> Any {
        try JSONSerialization.jsonObject(
            with: Data(contentsOf: folder.appendingPathComponent(file)))
    }

    /// One list of cases in a file that holds several.
    static func cases(_ file: String, _ list: String, all: Set<String>) throws -> [Fields] {
        guard let object = try read(file) as? [String: Any], Set(object.keys) == all,
            let cases = object[list] as? [Any]
        else { throw VectorError(description: "\(file): expected \(all.sorted())") }
        return try cases.map { try Fields($0, file) }
    }
}

/// One JSON object and where it is, for the message.
struct Fields {
    let object: [String: Any]
    let context: String

    init(_ value: Any?, _ context: String) throws {
        guard let object = value as? [String: Any] else {
            throw VectorError(description: "\(context): expected an object")
        }
        self.object = object
        self.context = (object["name"] as? String).map { "\(context), \($0)" } ?? context
    }

    /// Exactly these keys, and any of `optional`.
    func only(_ needed: Set<String>, optional: Set<String> = []) throws {
        let keys = Set(object.keys)
        guard needed.isSubset(of: keys), keys.subtracting(needed).isSubset(of: optional) else {
            throw VectorError(description: "\(context): keys \(keys.sorted())")
        }
    }

    func get<T>(_ key: String, as type: T.Type = T.self) throws -> T {
        guard let value = object[key] as? T else {
            throw VectorError(description: "\(context): \(key) is not a \(T.self)")
        }
        return value
    }

    /// Nil for null and for a key that is not there (README.md: absent is null, false for a flag).
    func maybe<T>(_ key: String, as type: T.Type = T.self) throws -> T? {
        guard let value = object[key], !(value is NSNull) else { return nil }
        return try get(key, as: type)
    }

    func inside(_ key: String) throws -> Fields {
        try Fields(object[key], "\(context): \(key)")
    }

    func each(_ key: String) throws -> [Fields] {
        try get(key, as: [Any].self).map { try Fields($0, "\(context): \(key)") }
    }
}
