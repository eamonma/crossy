// What each command does, pinned by vectors/studio/commands.json; the twin of packages/studio/src/apply.ts.
// Pure: the same document and command give the same result, and that result passes every check (INV-S4). A
// command the document cannot take, or that changes nothing, gives an equal document. A field this version
// does not know is kept (INV-S15).

extension StudioDocument {
    public func applying(_ command: StudioCommand) -> StudioDocument {
        switch command {
        case .fill, .clear, .accept, .lock, .unlock, .addBlock, .removeBlock, .setVoid, .setCircle,
            .setGiven, .setShade, .setBar, .resize, .acceptAutofill:
            return applyingToGrid(command)
        case .addClue, .editClue, .acceptClue, .setFinalClue, .removeClue, .moveClue, .setAnswer,
            .removeAnswer, .addThemeEntry, .removeThemeEntry:
            return applyingToAnswers(command)
        case .exclude, .allow, .setAutofill, .setRule, .setMeta, .setNotes:
            return applyingToSettings(command)
        }
    }

    private func applyingToSettings(_ command: StudioCommand) -> StudioDocument {
        var next = self
        switch command {
        case .exclude(let written):
            let word = lettersOf(written)
            let others = autofill.excluded.filter { $0 != word }
            guard isLetters(word), others.count < StudioLimits.excluded else { break }
            next.autofill.excluded = (others + [word]).sorted(by: sortsBefore)
        case .allow(let written):
            let word = lettersOf(written)
            next.autofill.excluded = autofill.excluded.filter { $0 != word }
        case .setAutofill(let minScore, let wordLists):
            if let score = minScore.flatMap(JSONNumber.init) {
                next.autofill.json["minScore"] = .number(score)
            }
            if let wordLists, isWordLists(wordLists) {
                next.autofill.json["wordLists"] = .array(wordLists.map { .object($0.json) })
            }
        case .setRule(let edit):
            for (key, isValue) in ruleValues {
                if let value = edit.json[key], isValue(value) { next.rules.json[key] = value }
            }
        case .setMeta(let edit): next.meta.set(edit)
        case .setNotes(let notes):
            let kept = cut(notes, StudioLimits.notes)
            if kept != self.notes ?? "" { next.other.set("notes", kept.isEmpty ? nil : kept) }
        default: break
        }
        return next
    }
}

extension Meta {
    fileprivate mutating func set(_ edit: MetaEdit) {
        if let title = edit.title { json.set("title", cut(title, StudioLimits.line)) }
        if let byline = edit.byline { json.set("byline", cut(byline, StudioLimits.line)) }
        let optional = [
            ("editor", edit.editor, StudioLimits.line),
            ("copyright", edit.copyright, StudioLimits.line),
            ("blurb", edit.blurb, StudioLimits.paragraph), ("date", edit.date, StudioLimits.line),
        ]
        for (key, line, limit) in optional {
            guard let line else { continue }
            json.set(key, line.isEmpty ? nil : cut(line, limit))
        }
    }
}
