// A message by its catalog key, for the rare reader that holds the key as data rather than
// naming a `Copy` member: a theme's name, whose key lives in vectors/themes and in
// CrossyDesign's Themes.swift, so a new theme needs no Swift edit here. Hand-written, beside
// the generated Copy.swift; reads the same tables. Everything else reads `Copy.<surface>`.

import Foundation

public enum CopyLookup {
    /// The message `key` holds in `table` (a surface's .strings, "Settings"), or nil when the
    /// table has no such key.
    public static func string(_ key: String, table: String) -> String? {
        let missing = "\u{0}missing"
        let value = NSLocalizedString(
            key, tableName: table, bundle: .module, value: missing, comment: "")
        return value == missing ? nil : value
    }
}
