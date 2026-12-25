// The little of SQLite this module uses. It says why it failed by number and never by message: a message
// can quote what was being written (INV-S11).
import Foundation
import SQLite3

/// The phone's storage said no.
public enum StorageFailed: Error, Sendable, Equatable {
    case full
    case unavailable
}

enum SQLValue: Equatable {
    case null
    case int(Int)
    case text(String)

    init(_ value: Int?) { self = value.map(SQLValue.int) ?? .null }
    init(_ value: String?) { self = value.map(SQLValue.text) ?? .null }

    var int: Int? {
        guard case .int(let value) = self else { return nil }
        return value
    }
    var text: String? {
        guard case .text(let value) = self else { return nil }
        return value
    }
}

final class SQLite {
    private let connection: OpaquePointer
    private var statements: [String: OpaquePointer] = [:]

    init(_ file: URL) throws {
        var opened: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let result = sqlite3_open_v2(file.path, &opened, flags, nil)
        guard result == SQLITE_OK, let opened else {
            sqlite3_close_v2(opened)
            throw Self.failure(result)
        }
        connection = opened
        sqlite3_busy_timeout(connection, 2_000)
    }

    deinit {
        statements.values.forEach { sqlite3_finalize($0) }
        sqlite3_close_v2(connection)
    }

    private static func failure(_ code: Int32) -> StorageFailed {
        code & 0xFF == SQLITE_FULL ? .full : .unavailable
    }

    private func statement(_ sql: String) throws -> OpaquePointer {
        if let known = statements[sql] { return known }
        var made: OpaquePointer?
        let result = sqlite3_prepare_v2(connection, sql, -1, &made, nil)
        guard result == SQLITE_OK, let made else { throw Self.failure(result) }
        statements[sql] = made
        return made
    }

    /// Runs one statement and gives its rows.
    @discardableResult
    func run(_ sql: String, _ values: [SQLValue] = []) throws -> [[SQLValue]] {
        let statement = try statement(sql)
        defer {
            sqlite3_reset(statement)
            sqlite3_clear_bindings(statement)
        }
        for (i, value) in values.enumerated() { try bind(value, Int32(i + 1), statement) }
        var rows: [[SQLValue]] = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE { return rows }
            guard result == SQLITE_ROW else { throw Self.failure(result) }
            rows.append((0..<sqlite3_column_count(statement)).map { read(statement, $0) })
        }
    }

    private func bind(_ value: SQLValue, _ at: Int32, _ statement: OpaquePointer) throws {
        let result: Int32
        switch value {
        case .null: result = sqlite3_bind_null(statement, at)
        case .int(let whole): result = sqlite3_bind_int64(statement, at, Int64(whole))
        case .text(let text):
            // SQLite keeps a copy of its own.
            let copied = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
            result = sqlite3_bind_text(statement, at, text, Int32(text.utf8.count), copied)
        }
        guard result == SQLITE_OK else { throw Self.failure(result) }
    }

    private func read(_ statement: OpaquePointer, _ column: Int32) -> SQLValue {
        switch sqlite3_column_type(statement, column) {
        case SQLITE_INTEGER: return .int(Int(sqlite3_column_int64(statement, column)))
        case SQLITE_TEXT:
            guard let bytes = sqlite3_column_text(statement, column) else { return .null }
            let count = Int(sqlite3_column_bytes(statement, column))
            return .text(
                String(decoding: UnsafeBufferPointer(start: bytes, count: count), as: UTF8.self))
        default: return .null
        }
    }

    /// All of the work is kept, or none of it.
    func transaction<T>(_ work: () throws -> T) throws -> T {
        try run("BEGIN IMMEDIATE")
        do {
            let result = try work()
            try run("COMMIT")
            return result
        } catch {
            _ = try? run("ROLLBACK")
            throw error
        }
    }
}
