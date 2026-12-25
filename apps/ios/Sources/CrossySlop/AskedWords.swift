// What a person may type (PROTOCOL.md section 12e, "Words"), pinned by the `asked` cases of
// vectors/slop/words.json; the twin of `askedWords` in packages/protocol/src/slop/words.ts.
import Foundation

public enum AskedWords: Sendable, Equatable {
    public enum No: String, Sendable, Equatable { case short, long, characters }
    /// In the one form they are kept in.
    case words(String)
    case no(No)

    /// In code points, which is what the database counts.
    public static let fewest = 3
    public static let most = 140

    public init(_ typed: String) {
        var scalars: [Unicode.Scalar] = []
        for scalar in typed.precomposedStringWithCanonicalMapping.unicodeScalars {
            guard isSpace(scalar) else {
                scalars.append(scalar)
                continue
            }
            // Space, tab and line breaks: none at the start, one inside.
            if let last = scalars.last, last != " " { scalars.append(" ") }
        }
        if scalars.last == " " { scalars.removeLast() }
        if scalars.contains(where: isDisallowed) {
            self = .no(.characters)
        } else if scalars.filter({ !isZeroWidth($0) }).count < Self.fewest {
            self = .no(.short)
        } else if scalars.count > Self.most {
            self = .no(.long)
        } else {
            self = .words(String(String.UnicodeScalarView(scalars)))
        }
    }

    /// How long they are, as they would be sent.
    public static func count(_ typed: String) -> Int {
        var count = 0
        var wasSpace = true
        for scalar in typed.precomposedStringWithCanonicalMapping.unicodeScalars {
            let space = isSpace(scalar)
            if !(space && wasSpace) { count += 1 }
            wasSpace = space
        }
        return wasSpace && count > 0 ? count - 1 : count
    }

    /// Too few words for much of a puzzle.
    public static func isVague(_ typed: String) -> Bool {
        guard case .words(let words) = AskedWords(typed) else { return false }
        return words.split(separator: " ").count < 3
    }
}

/// Tab, the two line breaks and `COLLAPSIBLE_WHITESPACE` in packages/protocol/src/display-name.ts.
private func isSpace(_ scalar: Unicode.Scalar) -> Bool {
    switch scalar.value {
    case 0x09, 0x0A, 0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000: return true
    default: return false
    }
}
/// A control, or a character that turns text round to read as something else.
private func isDisallowed(_ scalar: Unicode.Scalar) -> Bool {
    switch scalar.value {
    case 0x00...0x1F, 0x7F...0x9F, 0x202A...0x202E, 0x2066...0x2069: return true
    default: return false
    }
}
private func isZeroWidth(_ scalar: Unicode.Scalar) -> Bool {
    switch scalar.value {
    case 0x200B...0x200D, 0x2060, 0xFEFF: return true
    default: return false
    }
}
