// The Reactions page's edit rules (design/settings/UX.md, "Reactions"), pure so the
// page only renders. One commit model: a pick replaces the selected emoji and saves at
// once through PATCH /me; a pick already in the set swaps the two, so the grid never
// builds a duplicate (the web's swap rule, now on every platform). Reset to defaults
// stands only when the set differs from the defaults (D25: nil is the default five).

import CrossyProtocol

enum ReactionSetEdit {
    /// The Suggested grid's columns. The grid's last cell is the "any emoji" cell.
    static let gridColumns = 8

    /// The house picks (owner strawman 2026-07-14, extended for the redesign's full
    /// rows): the default five first, so a person can always pick their way back, then
    /// the crowd favorites. With the trailing "any emoji" cell, three rows of eight.
    static let suggested: [String] = [
        "🔥", "🤔", "🐐", "💀", "😭", "🎉", "👀", "😎",
        "🤯", "❤️", "👏", "🧠", "🙏", "✨", "😤", "🥳",
        "💯", "👍", "😂", "🎯", "🙌", "😮", "😅",
    ]

    /// The set after placing `emoji` at `index`: a straight replace, or a swap when the
    /// emoji already stands elsewhere in the set. Picking the emoji already at `index`
    /// returns the set unchanged.
    static func placing(_ emoji: String, at index: Int, in set: [String]) -> [String] {
        guard set.indices.contains(index) else { return set }
        var next = set
        if let existing = set.firstIndex(of: emoji) {
            next.swapAt(existing, index)
        } else {
            next[index] = emoji
        }
        return next
    }

    /// Whether the Reset to defaults row stands: only for a personal set that differs
    /// from the default five (resetting the defaults would be a no-op write).
    static func showsReset(personal: [String]?) -> Bool {
        guard let personal else { return false }
        return personal != ReactionSetSpec.defaultSet
    }
}
