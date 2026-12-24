// Letters and the limits of a document (design/studio/ARCHITECTURE.md, section 8). ASCII only, byte by
// byte (INV-1). Lengths are in UTF-16 units, as every reader of a document counts them.

/// An answer's letters: A to Z and 0 to 9, ASCII upper case, two or more.
public typealias Letters = String

/// The most a document holds (check D10). Generous: they stop a runaway file, not a maker.
public enum StudioLimits {
    /// Rows and columns.
    public static let side = 50
    /// An entry of 50 rebus squares.
    public static let letters = 500
    public static let line = 200
    public static let clue = 1_000
    public static let paragraph = 5_000
    public static let notes = 50_000
    public static let clues = 100
    public static let answers = 5_000
    public static let excluded = 20_000
    public static let wordLists = 20
    public static let id = 64
    /// Letters in one square.
    public static let fill = 10
}

/// The letters a written answer spells: "ice cream" is ICECREAM. ASCII only (INV-1).
public func lettersOf(_ written: String) -> Letters {
    let kept = written.utf8.compactMap { byte -> UInt8? in
        let upper = (0x61...0x7A).contains(byte) ? byte - 0x20 : byte
        return isLetter(upper) ? upper : nil
    }
    return String(decoding: kept, as: UTF8.self)
}

private func isLetter(_ byte: UInt8) -> Bool {
    (0x41...0x5A).contains(byte) || (0x30...0x39).contains(byte)
}

/// One square's letters: PROTOCOL.md section 4's values.
func isFill(_ text: String) -> Bool {
    (1...StudioLimits.fill).contains(text.utf8.count) && text.utf8.allSatisfy(isLetter)
}

/// What an answer record is kept under, and what an excluded word is.
public func isLetters(_ text: String) -> Bool {
    (2...StudioLimits.letters).contains(text.utf8.count) && text.utf8.allSatisfy(isLetter)
}

/// Cut to a length, never through the middle of a character's pair.
func cut(_ text: String, _ length: Int) -> String {
    let units = text.utf16
    guard units.count > length else { return text }
    var end = units.index(units.startIndex, offsetBy: length)
    if end.samePosition(in: text.unicodeScalars) == nil { end = units.index(before: end) }
    return String(text.unicodeScalars[..<end])
}

/// White space as JavaScript's `\s` and `trim` have it, which is what the other readers use.
func isSpace(_ scalar: Unicode.Scalar) -> Bool {
    switch scalar.value {
    case 0x09...0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000,
        0xFEFF:
        return true
    default: return false
    }
}

func trimmed(_ text: String) -> String {
    let scalars = text.unicodeScalars
    guard let first = scalars.firstIndex(where: { !isSpace($0) }),
        let last = scalars.lastIndex(where: { !isSpace($0) })
    else { return "" }
    return String(scalars[first...last])
}
