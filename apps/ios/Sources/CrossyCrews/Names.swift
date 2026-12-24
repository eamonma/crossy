// What a crew nobody named is called, and a person's first name (PROTOCOL.md section 12d, "Names"),
// pinned by vectors/crews/names.json; the twin of packages/protocol/src/crews/names.ts. Names out, never
// a sentence: the app joins them by its own list rules and has its own words for "Someone", "2 more"
// and a crew of one.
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

/// A display name up to its first space, or nil for no name. The one form of a name shown to someone
/// who is signed out.
public func firstName(_ name: String?) -> String? {
    words(of: name).first
}

/// The most names a title says before it counts the rest.
private let titleNames = 5

/// A display name's words. A name from a sign-in provider may not have been tidied. Split by scalar:
/// a space with an accent after it is one character to Swift, and still a space.
private func words(of name: String?) -> [String] {
    (name ?? "").unicodeScalars.split(whereSeparator: isSpace).map { String($0) }
}

/// `COLLAPSIBLE_WHITESPACE` in packages/protocol/src/display-name.ts.
private func isSpace(_ scalar: Unicode.Scalar) -> Bool {
    switch scalar.value {
    case 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000: return true
    default: return false
    }
}

/// A crew's title for one reader: its other people, so nobody reads their own name and everybody reads
/// whoever made it. `you` is nil for someone looking in from the link.
public func crewTitle(name: String?, people: [NamedPerson], you: String?) -> CrewTitle {
    if let name { return .named(name) }
    let others = people.filter { $0.userId != you }
    let said = others.count > titleNames ? others.prefix(titleNames - 1) : others[...]
    let firsts = said.map { firstName($0.name) }
    let names = zip(said, firsts).map { person, first in
        guard let first, firsts.filter({ same($0, first) }).count > 1 else { return first }
        return words(of: person.name).joined(separator: " ")
    }
    return .people(names, more: others.count - said.count)
}

/// Scalar for scalar. `==` would also take a letter and its accent for the one character they make.
private func same(_ a: String?, _ b: String) -> Bool {
    a?.unicodeScalars.elementsEqual(b.unicodeScalars) ?? false
}

extension CrewBrief {
    public func title(for you: String?) -> CrewTitle {
        let named = people.map { NamedPerson(userId: $0.userId, name: $0.name) }
        return crewTitle(name: name, people: named, you: you)
    }
}
