// Which puzzles a maker sees, and what a puzzle's row on the phone says is left to do for it. Pure, and
// the twin of apps/web/src/studio/account/belongs.ts.

extension MakerSession {
    /// The account a new puzzle goes to by itself, if there is one.
    var keepsIn: String? { mayStart ? account : nil }
}

enum AccountWork: Equatable {
    case save
    case remove
    case restore
}

extension DevicePuzzle {
    func isOf(_ maker: String?) -> Bool { maker != nil && account?.owner == maker }

    /// Whether whoever is here may see it at all: it is theirs, or nobody's.
    func isShown(to who: MakerSession) -> Bool { account == nil || isOf(who.account) }

    /// What the account has to be told about a puzzle that is not open.
    func work(for who: MakerSession) -> AccountWork? {
        guard let account, !account.isGone, isOf(who.account) else { return nil }
        if deletedAt != nil { return account.isDeleted ? nil : .remove }
        if account.isDeleted { return .restore }
        if account.saved == revision { return nil }
        return account.revision != nil || who.mayStart ? .save : nil
    }

    /// Another device deleted this puzzle or brought it back, so the copy here goes the same way. Nil: no
    /// news, or the maker has done something here since that the account has not heard yet, and that comes
    /// first.
    func trashNews(kept: [ListedPuzzle], deleted: [ListedPuzzle]) -> PuzzleDatabase.Follow? {
        guard let account, account.isDeleted == (deletedAt != nil) else { return nil }
        if account.isDeleted { return kept.contains { $0.id == id } ? .kept : nil }
        guard let at = deleted.first(where: { $0.id == id })?.deletedAt, account.saved == revision
        else { return nil }
        return .deleted(at: at)
    }
}

extension ShownPuzzle {
    init(_ listed: ListedPuzzle) {
        self.init(
            id: listed.id, summary: listed.summary, createdAt: listed.createdAt,
            savedAt: listed.savedAt, deletedAt: listed.deletedAt, isPublished: listed.isPublished)
    }

    init(_ row: DevicePuzzle) {
        self.init(
            id: row.id, summary: row.summary, createdAt: row.createdAt, savedAt: row.savedAt,
            deletedAt: row.deletedAt, isPublished: row.account?.isPublished ?? false)
    }
}

/// One shelf of what one maker sees: what is here and theirs or nobody's, and what is only there.
func shelf(
    _ shelf: Shelf, here rows: [DevicePuzzle], there: [ListedPuzzle], for who: MakerSession
) -> [ShownPuzzle] {
    let here = rows.filter { ($0.deletedAt != nil) == (shelf == .deleted) && $0.isShown(to: who) }
    let listed = Dictionary(there.map { ($0.id, $0) }) { first, _ in first }
    let shown = here.map { row in
        var puzzle = ShownPuzzle(row)
        guard let account = row.account, !account.isGone else {
            puzzle.canSaveToAccount = who.keepsIn != nil
            puzzle.isGoneFromAccount = row.account != nil
            return puzzle
        }
        // Until the account has listed it, what this phone last heard.
        guard let newer = listed[row.id] else { return puzzle }
        // Another device has saved it since, and nothing here is waiting to be sent.
        if account.saved == row.revision, newer.revision > account.revision ?? 0 {
            return ShownPuzzle(newer)
        }
        puzzle.isPublished = newer.isPublished
        return puzzle
    }
    let known = Set(rows.map(\.id))
    let onlyThere = there.filter { !known.contains($0.id) }.map(ShownPuzzle.init)
    func latest(_ puzzle: ShownPuzzle) -> Int { puzzle.deletedAt ?? puzzle.savedAt }
    return (shown + onlyThere).sorted { a, b in
        latest(a) == latest(b) ? a.id < b.id : latest(a) > latest(b)
    }
}
