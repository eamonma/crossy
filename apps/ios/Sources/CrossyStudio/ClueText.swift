// A clue's text: its one form, which of an answer's clues is shown, and how it reads with today's
// numbers. The twin of packages/studio/src/clue.ts.

/// Clue text in its one form (check D8), PROTOCOL.md section 12's run laws 3 to 5: no empty run, styles in
/// order, and neighbours with the same styles joined. Spaces are left alone, so the space a maker has
/// just typed is still there; publishing trims them.
public func normalParts(_ parts: [CluePart]) -> [CluePart] {
    var out: [CluePart] = []
    var left = StudioLimits.clue
    for part in parts {
        guard let text = part.text else {
            out.append(part)
            continue
        }
        let kept = cut(text, left)
        left -= kept.utf16.count
        guard !kept.isEmpty else { continue }
        let styles = CluePart.Style.allCases.filter(part.styles.contains)
        if let last = out.last, let before = last.text, last.styles == styles {
            out[out.count - 1] = .text(before + kept, styles)
        } else {
            out.append(.text(kept, styles))
        }
    }
    return out
}

extension Clue {
    /// No text and no reference: a clue being typed, not one anybody can read.
    public var isBlank: Bool {
        parts.allSatisfy { $0.text.map { trimmed($0).isEmpty } ?? false }
    }
}

extension AnswerRecord {
    /// The clue an answer has: the final one, else the first the maker accepted, else the first. A blank
    /// one is no clue. A final clue emptied to be typed again is no clue either: another candidate never
    /// stands in for it.
    public var shownClue: Clue? {
        let clues = self.clues
        if let final = clues.first(where: { $0.id == self.final }) {
            return final.isBlank ? nil : final
        }
        let written = clues.filter { !$0.isBlank }
        return written.first(where: \.accepted) ?? written.first
    }

    /// The answer's count: "3,5" for ice cream, "2-4" for no-show. The maker's own, else worked out from
    /// the answer as written; none when nobody has written it down.
    public var count: String? {
        var own = trimmed(enumeration ?? "")
        if own.hasPrefix("("), own.hasSuffix(")"), own.utf16.count > 1 {
            own = trimmed(String(own.dropFirst().dropLast()))
        }
        return own.isEmpty ? answer.map(countOf) : own
    }
}

/// Each word's length, with a hyphen where the answer has one and a comma where it has a space.
private func countOf(_ written: String) -> String {
    enum Piece {
        case letter
        case hyphen
        case space
    }
    let pieces = written.unicodeScalars.compactMap { scalar -> Piece? in
        switch scalar {
        case "A"..."Z", "a"..."z", "0"..."9": return .letter
        // The hyphens and dashes from U+2010 to U+2015.
        case "-", "\u{2010}"..."\u{2015}": return .hyphen
        default: return isSpace(scalar) ? .space : nil
        }
    }
    var out = ""
    var length = 0
    var gap: Piece?
    for piece in pieces {
        guard piece == .letter else {
            // Any space in the gap makes it a space.
            gap = gap == .space ? .space : piece
            continue
        }
        if let between = gap, length > 0 {
            out += String(length) + (between == .space ? "," : "-")
            length = 0
        }
        gap = nil
        length += 1
    }
    return length > 0 ? out + String(length) : out
}

/// A clue as plain text: each reference as the words a solver reads, with today's number, or "?" for an
/// entry that has gone.
public func clueText(_ parts: [CluePart], numberOf: (Place) -> Int?) -> String {
    parts.map { part in
        guard let place = part.place else { return part.text ?? "" }
        let number = numberOf(place).map { String($0) } ?? "?"
        if part.short { return number }
        return number + (place.dir == .across ? " Across" : " Down")
    }.joined()
}
