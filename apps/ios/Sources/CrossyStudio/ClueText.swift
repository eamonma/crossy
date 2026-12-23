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
