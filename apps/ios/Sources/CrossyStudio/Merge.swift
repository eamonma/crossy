// Two devices' edits as one document, or a clash (design/studio/ARCHITECTURE.md, section 4.3; INV-S7),
// pinned by vectors/studio/merge.json; the twin of packages/studio/src/merge.ts. Neither side comes first:
// swapping them gives the same answer. The caller decides what a clash keeps.

public enum Merged: Sendable, Equatable {
    case merged(StudioDocument)
    case clash
}

/// Both sides' edits to `base`, when they are independent. They clash when both changed the same address,
/// when one resized the grid and the other changed it, when any entry of the four grids holds squares
/// changed by both, when one took out what the other wrote about, or when an answer would show another
/// clue than the side that last chose it does.
public func merge(
    base: StudioDocument, mine: StudioDocument, theirs: StudioDocument
) -> Merged {
    let (byMine, byTheirs) = apart(base.changes(to: mine), base.changes(to: theirs))
    if byTheirs.isEmpty { return .merged(mine) }
    if byMine.isEmpty { return .merged(theirs) }
    if resizes(byMine) && byTheirs.contains(where: \.isOfGrid) { return .clash }
    if resizes(byTheirs) && byMine.contains(where: \.isOfGrid) { return .clash }
    if byTheirs.contains(where: { isOfTakenOut($0, base, mine) }) { return .clash }
    if byMine.contains(where: { isOfTakenOut($0, base, theirs) }) { return .clash }

    var changes: [Change] = []
    let mineAt = Dictionary(byMine.map { ($0.path, $0) }) { first, _ in first }
    for change in byTheirs {
        guard var own = mineAt[change.path] else {
            changes.append(change)
            continue
        }
        guard let after = mergedList(own, change) else { return .clash }
        own.before = own.after
        own.after = after
        changes.append(own)
    }
    guard var document = try? mine.patched(with: changes) else { return .clash }
    // Each side may have cleared some of the last letters of one autofill run.
    document.keepRunsInUse(document.autofill.runs)
    guard validate(document.json).isEmpty,
        !sharesAnEntry([base, mine, theirs, document], byMine, byTheirs),
        !showsAnotherClue(base, mine, theirs, document)
    else { return .clash }
    return .merged(document)
}

/// Each side's changes without the ones both made: those are not a difference between them.
private func apart(_ mine: [Change], _ theirs: [Change]) -> ([Change], [Change]) {
    func without(_ changes: [Change], _ others: [Change]) -> [Change] {
        var after: [String: JSONValue?] = [:]
        for change in others { after[change.path] = .some(change.after) }
        return changes.filter { change in
            guard let other = after[change.path] else { return true }
            return other != change.after
        }
    }
    return (without(mine, theirs), without(theirs, mine))
}

extension Change {
    fileprivate var isOfGrid: Bool {
        switch owner {
        case .square, .grid: return true
        default: return false
        }
    }
}

private func resizes(_ changes: [Change]) -> Bool {
    changes.contains { $0.owner == .grid && ($0.field == "rows" || $0.field == "cols") }
}

/// A change to an answer or a clue in the base that the other side took out.
private func isOfTakenOut(
    _ change: Change, _ base: StudioDocument, _ other: StudioDocument
) -> Bool {
    guard case .answer(let letters) = change.owner else { return false }
    guard let was = base.answers[letters], let now = other.answers[letters] else {
        return (base.answers[letters] == nil) != (other.answers[letters] == nil)
    }
    let path = change.field.split(separator: "/", maxSplits: 2)
    guard path.count == 3, path[0] == "clue" else { return false }
    func has(_ record: AnswerRecord) -> Bool { record.clues.contains { $0.id == path[1] } }
    return has(was) && !has(now)
}

/// The value of the side that changed it, or of both when they agree. Nil: they do not.
private func agreed<T: Equatable>(_ was: T, _ one: T, _ two: T) -> T? {
    if one == two || two == was { return one }
    return one == was ? two : nil
}

/// Three addresses hold a list whose members do not depend on each other. Nil: a clash.
private func mergedList(_ one: Change, _ two: Change) -> JSONValue? {
    switch (one.owner, one.field) {
    case (.autofill, "excluded"):
        let words = members(texts(one.before), texts(one.after), texts(two.after))
        return .array(words.sorted(by: sortsBefore).map(JSONValue.string))
    case (.autofill, "runs"): return mergedRuns(one.before, one.after, two.after)
    case (.answer, "order"):
        return mergedOrder(texts(one.before), texts(one.after), texts(two.after)).map {
            .array($0.map(JSONValue.string))
        }
    default: return nil
    }
}

private func texts(_ value: JSONValue?) -> [String] {
    guard case .array(let list)? = value else { return [] }
    return list.compactMap(\.string)
}

/// The members of any list, once each, without those of `was` that a side took out.
private func members(_ was: [String], _ one: [String], _ two: [String]) -> [String] {
    let inBoth = Set(one).intersection(two)
    var seen = Set(was.filter { !inBoth.contains($0) })
    return (was + one + two).filter { seen.insert($0).inserted }
}

/// Runs by number. Autofill on both sides gives two runs one number, which is a clash.
private func mergedRuns(_ was: JSONValue?, _ one: JSONValue?, _ two: JSONValue?) -> JSONValue? {
    let sides = [was, one, two].map { $0?.object ?? JSONObject() }
    var merged = JSONObject()
    for run in sides.flatMap(\.keys) {
        guard let record = agreed(sides[0][run], sides[1][run], sides[2][run]) else { return nil }
        merged[run] = record
    }
    return .object(merged)
}

/// Candidate clues, when each side only took some out and added others at the end. New ones follow the
/// old: each side's stay together, and the side whose ids sort first goes first, since neither side may
/// win.
private func mergedOrder(_ was: [String], _ one: [String], _ two: [String]) -> [String]? {
    func added(_ side: [String]) -> [String] { side.filter { !was.contains($0) } }
    func keepsOrder(_ side: [String]) -> Bool {
        was.filter(side.contains) + added(side) == side
    }
    guard keepsOrder(one), keepsOrder(two) else { return nil }
    let oneFirst = sortsBefore(
        added(one).joined(separator: ","), added(two).joined(separator: ","))
    return oneFirst ? members(was, one, two) : members(was, two, one)
}

/// Whether an entry of any grid holds squares changed by both. The base and the sides are not enough: two
/// devices each taking out one of two neighbouring black squares join their changes into an entry that only
/// the merge has.
private func sharesAnEntry(
    _ documents: [StudioDocument], _ mine: [Change], _ theirs: [Change]
) -> Bool {
    let byMine = Set(mine.map(\.owner))
    let byTheirs = Set(theirs.map(\.owner))
    return documents.contains { document in
        derive(document).entries.contains { entry in
            let squares = entry.squares.map { i in
                Owner.square(row: i / document.grid.cols, col: i % document.grid.cols)
            }
            return squares.contains(where: byMine.contains)
                && squares.contains(where: byTheirs.contains)
        }
    }
}

/// An answer shows one of its clues, so a merge can keep every clue and still show one that a side did not
/// choose. The clue it shows has to be the one a side changed to, or the one both had.
private func showsAnotherClue(
    _ base: StudioDocument, _ mine: StudioDocument, _ theirs: StudioDocument,
    _ merged: StudioDocument
) -> Bool {
    merged.answers.keys.contains { letters in
        func shown(_ document: StudioDocument) -> String? {
            document.answers[letters]?.shownClue?.id
        }
        guard let chosen = agreed(shown(base), shown(mine), shown(theirs)) else { return true }
        return chosen != shown(merged)
    }
}
