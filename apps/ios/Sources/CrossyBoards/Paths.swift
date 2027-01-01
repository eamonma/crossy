// A path's words: `M`, `L`, `Q`, `C` and `Z`, absolute, each written out.

import Foundation

public enum BoardPath {
    /// One letter and its numbers.
    public struct Word: Sendable, Hashable {
        public let letter: Character
        public let numbers: [Double]

        public init(_ letter: Character, _ numbers: [Double]) {
            self.letter = letter
            self.numbers = numbers
        }
    }

    private static let count: [Character: Int] = ["M": 2, "L": 2, "Q": 4, "C": 6, "Z": 0]
    private static let farthest = 100_000.0

    /// Nil where anything in it is not understood.
    public static func words(of path: String) -> [Word]? {
        var words: [Word] = []
        var letter: Character?
        var rest = String.UnicodeScalarView()
        /// The word that has been read, if it is one.
        func end() -> Bool {
            guard let letter else { return rest.allSatisfy(isSpace) }
            let said = rest.split { isSpace($0) || $0 == "," }.map { number(String($0)) }
            guard said.count == count[letter], said.allSatisfy({ $0 != nil }) else { return false }
            words.append(Word(letter, said.compactMap(\.self)))
            return true
        }
        for scalar in path.unicodeScalars {
            guard ("A"..."Z").contains(scalar) || ("a"..."z").contains(scalar) else {
                rest.append(scalar)
                continue
            }
            guard end() else { return nil }
            (letter, rest) = (Character(scalar), .init())
        }
        guard end(), words.first?.letter == "M" else { return nil }
        return words
    }

    /// Digits, and no more than one point with digits on both sides of it.
    private static func number(_ text: String) -> Double? {
        var digits = text.utf8[...]
        if digits.first == UInt8(ascii: "-") { digits = digits.dropFirst() }
        let parts = digits.split(separator: UInt8(ascii: "."), omittingEmptySubsequences: false)
        guard parts.count <= 2, parts.allSatisfy({ !$0.isEmpty && $0.allSatisfy { (48...57).contains($0) } }),
            let value = Double(text), abs(value) <= farthest
        else { return nil }
        return value
    }

    static func isSpace(_ scalar: Unicode.Scalar) -> Bool {
        scalar.properties.isWhitespace && scalar != "\u{85}" || scalar == "\u{FEFF}"
    }

    /// In tenths of a unit: a thousandth of a square, a fifth of a pixel at the closest zoom there is.
    static func tenth(_ value: Double) -> Double { rounded(value, to: 10) }

    static func text(_ words: [Word]) -> String { text(words, rounding: tenth) }
    public static func text(_ words: [Word], rounding: (Double) -> Double) -> String {
        words.map { word in
            String(word.letter) + word.numbers.map { Written.number(rounding($0)) }.joined(separator: " ")
        }.joined(separator: " ")
    }
}
