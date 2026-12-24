// Opening a saved puzzle (design/studio/ARCHITECTURE.md, section 4.5; INV-S9). Schema 1 is the first, so
// there is nothing older to bring up to date yet.

public enum CannotOpen: Error, Sendable, Equatable {
    /// Saved by a newer Crossy than this one. It is not damaged: update the app and open it.
    case schemaTooNew
    /// Not a puzzle, or a damaged one.
    case unreadable([Violation])
}

extension StudioDocument {
    public static let schemaVersion = 1

    /// A saved document, with any field this version does not know still in it.
    public static func open(_ json: JSONValue) throws(CannotOpen) -> StudioDocument {
        if case .number(let version)? = json.object?["schemaVersion"],
            version.double > Double(schemaVersion)
        {
            throw .schemaTooNew
        }
        let broken = validate(json)
        guard broken.isEmpty, let object = json.object else { throw .unreadable(broken) }
        return StudioDocument(sound: object)
    }
}
