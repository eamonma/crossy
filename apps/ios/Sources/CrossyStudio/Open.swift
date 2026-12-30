// Opening a saved puzzle (design/studio/ARCHITECTURE.md, section 4.5; INV-S9). A schema is read one release
// before it is written, so the newest one read can be past the one a new puzzle is made with.

public enum CannotOpen: Error, Sendable, Equatable {
    /// Saved by a newer Crossy than this one. It is not damaged: update the app and open it.
    case schemaTooNew
    /// Not a puzzle, or a damaged one.
    case unreadable([Violation])
}

extension StudioDocument {
    public static let schemaVersion = 1
    /// A document of this schema is opened, and saved again, as it is.
    static let newestRead = 2

    /// A saved document, with any field this version does not know still in it.
    public static func open(_ json: JSONValue) throws(CannotOpen) -> StudioDocument {
        if case .number(let version)? = json.object?["schemaVersion"],
            version.double > Double(newestRead)
        {
            throw .schemaTooNew
        }
        let broken = validate(json)
        guard broken.isEmpty, let object = json.object else { throw .unreadable(broken) }
        return StudioDocument(sound: object)
    }
}
