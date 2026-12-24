// What a crew nobody named is called (PROTOCOL.md section 12d, "Names"), pinned by
// vectors/crews/names.json; the twin of packages/protocol/src/crews/names.ts. Names out, never a sentence:
// the app joins them by its own list rules and has its own words for "Someone", "2 more" and a crew of one.
import CrossyProtocol

/// A name somebody gave, or the names to say with how many more there are. A nil name is "Someone".
public enum CrewTitle: Sendable, Equatable {
    case named(String)
    case people([String?], more: Int)
}

public struct NamedPerson: Sendable, Equatable {
    public let userId: String
    public let name: String?

    public init(userId: String, name: String?) {
        self.userId = userId
        self.name = name
    }
}

/// The most names a title says before it counts the rest.
private let titleNames = 5

/// A crew's title for one reader: its other people, so nobody reads their own name and everybody reads
/// whoever made it. `you` is nil for someone looking in from the link.
public func crewTitle(name: String?, people: [NamedPerson], you: String?) -> CrewTitle {
    if let name { return .named(name) }
    let others = people.filter { $0.userId != you }
    let said = others.count > titleNames ? others.prefix(titleNames - 1) : others[...]
    return .people(said.map { PersonName.whole($0.name) }, more: others.count - said.count)
}

extension CrewBrief {
    public func title(for you: String?) -> CrewTitle {
        let named = people.map { NamedPerson(userId: $0.userId, name: $0.name) }
        return crewTitle(name: name, people: named, you: you)
    }
}
