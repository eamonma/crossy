// Opening a saved puzzle (design/studio/ARCHITECTURE.md, section 4.5; INV-S9). An older document is brought
// up to today's shape by a chain of steps, one per schema version, kept for good and pinned by
// vectors/studio/migrate.json.

public enum CannotOpen: Error, Sendable, Equatable {
    /// Saved by a newer Crossy than this one. It is not damaged: update the app and open it.
    case schemaTooNew
    /// Not a puzzle, or a damaged one.
    case unreadable([Violation])
}

extension StudioDocument {
    public static let schemaVersion = 2

    /// `steps[n]` takes a document at schema n + 1 to n + 2.
    private static let steps: [@Sendable (inout JSONObject) -> Void] = [
        // A black square can be a suggestion. Every one from before is the maker's.
        { $0["schemaVersion"] = .number(2) }
    ]

    /// A saved document in today's shape, with any field this version does not know still in it.
    public static func open(_ json: JSONValue) throws(CannotOpen) -> StudioDocument {
        var json = json
        if var object = json.object, case .number(let version)? = object["schemaVersion"] {
            if version.double > Double(schemaVersion) { throw .schemaTooNew }
            if let from = version.whole, from >= 1 {
                for step in steps.dropFirst(from - 1) { step(&object) }
                json = .object(object)
            }
        }
        let broken = validate(json)
        guard broken.isEmpty, let object = json.object else { throw .unreadable(broken) }
        return StudioDocument(sound: object)
    }
}
