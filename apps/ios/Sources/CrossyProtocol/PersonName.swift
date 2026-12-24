// What a person is called (PROTOCOL.md section 12d, "Names"), pinned by vectors/crews/names.json, `whole`
// and `initial`; the twin of `wholeName` and `initialOf` in packages/protocol/src/display-name.ts.

public enum PersonName {
    /// A name as every screen says it, or nil for no name, which reads "Someone". Whole: nothing cuts a
    /// name at a space, and a place too narrow for one wraps it or ends it in an ellipsis by width. It is
    /// only tidied, as a name from a sign-in provider may not have been. By scalar: a space with an accent
    /// after it is one character to Swift, and still a space.
    public static func whole(_ name: String?) -> String? {
        var tidy = String.UnicodeScalarView()
        for scalar in (name ?? "").unicodeScalars {
            guard isSpace(scalar) else {
                tidy.append(scalar)
                continue
            }
            if let last = tidy.last, last != " " { tidy.append(" ") }
        }
        if tidy.last == " " { tidy.removeLast() }
        return tidy.isEmpty ? nil : String(tidy)
    }

    /// The letter on a person's face: the first character of the name, an emoji and a letter with its
    /// accent being one, in ASCII capitals (INV-1). Empty for an empty name.
    public static func initial(of name: String) -> String {
        guard let first = whole(name)?.first else { return "" }
        return String(
            decoding: String(first).utf8.map { $0 >= 0x61 && $0 <= 0x7A ? $0 - 0x20 : $0 }, as: UTF8.self)
    }

    /// `COLLAPSIBLE_WHITESPACE` in packages/protocol/src/display-name.ts.
    private static func isSpace(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.value {
        case 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000: return true
        default: return false
        }
    }
}
