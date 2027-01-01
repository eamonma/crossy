// The names that an event can say, in the one form they are kept in. A prop's are not here: they are the show's own.

enum StageName {
    static func prop(_ n: Int) -> String { "prop \(n)" }

    /// Nil for what names nobody on any board.
    static func of(_ said: String) -> String? {
        let words = said.unicodeScalars.split { $0.properties.isWhitespace && $0 != "\u{85}" || $0 == "\u{FEFF}" }
            .map(String.init)
        guard let first = words.first else { return nil }
        let isMany = ["letters", "squares", "cells"].contains(first)
        switch words.count {
        case 1: return isMany || first == "board" ? first : nil
        case 3:
            if ["letter", "square", "cell"].contains(first), isCount(words[1]), isCount(words[2]) {
                return words.joined(separator: " ")
            }
            guard first == "letters" || first == "cells", words[1] == "of", isAnswer(words[2]) else { return nil }
            return "\(first) of \(upper(words[2]))"
        case 4:
            guard isMany, words[1] == "in", words[2] == "row" || words[2] == "column", isCount(words[3])
            else { return nil }
            return words.joined(separator: " ")
        default: return nil
        }
    }

    private static func isCount(_ text: String) -> Bool {
        (1...2).contains(text.utf8.count) && text.utf8.allSatisfy { (48...57).contains($0) }
    }
    private static func isAnswer(_ text: String) -> Bool {
        (2...25).contains(text.utf8.count)
            && text.utf8.allSatisfy { (65...90).contains($0) || (97...122).contains($0) }
    }
    private static func upper(_ text: String) -> String {
        String(decoding: text.utf8.map { (97...122).contains($0) ? $0 - 32 : $0 }, as: UTF8.self)
    }
}
