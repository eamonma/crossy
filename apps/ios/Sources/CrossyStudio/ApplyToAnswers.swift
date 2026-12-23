// The commands that change what is written about an answer. Only these write to `answers` (INV-S2).

extension StudioDocument {
    func applyingToAnswers(_ command: StudioCommand) -> StudioDocument {
        switch command {
        case .addClue(let letters, let new, let place): return adding(new, to: letters, place)
        case .editClue(let letters, let id, let edit, let place):
            return withClue(letters, id, at: place) { $0.edited(edit) }
        case .acceptClue(let letters, let id):
            return withClue(letters, id) { clue in
                var clue = clue
                clue.accepted = true
                return clue
            }
        case .setFinalClue(let letters, let id):
            return withRecord(letters) { record in
                guard var record else { return nil }
                if let id {
                    let clue = record.clues.first { $0.id == id }
                    guard let clue, clue.accepted, !clue.isBlank else { return record }
                }
                record.final = id
                return record
            }
        case .removeClue(let letters, let id):
            return withRecord(letters) { record in
                guard var record, record.clues.contains(where: { $0.id == id }) else {
                    return record
                }
                record.clues.removeAll { $0.id == id }
                if record.final == id { record.final = nil }
                return record
            }
        case .moveClue(let letters, let id, let to):
            return withRecord(letters) { record in
                guard var record, let from = record.clues.firstIndex(where: { $0.id == id }) else {
                    return record
                }
                var clues = record.clues
                let clue = clues.remove(at: from)
                clues.insert(clue, at: max(0, min(clues.count, to)))
                record.clues = clues
                return record
            }
        case .setAnswer(let letters, let edit, let place):
            return withRecord(letters) { record in
                (record ?? AnswerRecord()).edited(edit, letters).lastWorkedOn(at: place)
            }
        case .removeAnswer(let letters): return withRecord(letters) { _ in nil }
        case .addThemeEntry(let written, let required):
            return withRecord(lettersOf(written)) { record in
                (record ?? AnswerRecord()).asThemeEntry(written, required: required)
            }
        case .removeThemeEntry(let letters): return removingThemeEntry(letters)
        default: return self
        }
    }

    private func adding(_ new: NewClue, to letters: Letters, _ place: Place?) -> StudioDocument {
        let clue = Clue(new)
        let isTaken = answers.values.contains { $0.clues.contains { $0.id == clue.id } }
        guard !isTaken, isClue(clue) else { return self }
        return withRecord(letters) { record in
            var next = record ?? AnswerRecord()
            guard next.clues.count < StudioLimits.clues else { return record }
            next.clues.append(clue)
            return next.lastWorkedOn(at: place)
        }
    }

    private func removingThemeEntry(_ letters: Letters) -> StudioDocument {
        withRecord(letters) { record in
            guard let record, record.themeEntry || record.revealer else { return record }
            let rest = record.json.without("themeEntry", "revealer", "required")
            // A written form alone is worth keeping only for an entry that uses it. Without this a theme
            // entry removed before it was placed would stay among the words not in the grid.
            let isBare = isEmptyRecord(rest.without("answer", "enumeration"))
            if isBare && derive(self).notInGrid.contains(letters) { return nil }
            return AnswerRecord(json: rest)
        }
    }

    /// Change one record. Nil, or a record with nothing in it, takes it out.
    private func withRecord(
        _ letters: Letters, _ change: (AnswerRecord?) -> AnswerRecord?
    ) -> StudioDocument {
        guard isLetters(letters) else { return self }
        let before = answers[letters]
        var after = change(before)
        if let record = after, isEmptyRecord(record.json) { after = nil }
        if let before, var kept = after {
            // Where the maker was is worth saving only with something they changed there.
            kept.json["lastEntry"] = before.json["lastEntry"]
            guard kept != before else { return self }
        } else if before == nil, answers.count >= StudioLimits.answers {
            return self
        }
        var next = self
        next.answers[letters] = after
        return next
    }

    private func withClue(
        _ letters: Letters, _ id: String, at place: Place? = nil, _ change: (Clue) -> Clue
    ) -> StudioDocument {
        withRecord(letters) { record in
            guard var record, let i = record.clues.firstIndex(where: { $0.id == id }) else {
                return record
            }
            record.clues[i] = change(record.clues[i])
            return record.lastWorkedOn(at: place)
        }
    }
}

extension Clue {
    fileprivate init(_ new: NewClue) {
        var json = JSONObject([("id", .string(new.id)), ("source", .string(new.source.rawValue))])
        if let from = new.from {
            var origin = JSONObject([("name", .string(from.name))])
            origin.set("version", from.version)
            origin.set("at", from.at)
            json["from"] = .object(origin)
        }
        json["difficulty"] = new.difficulty.map(JSONValue.number)
        self.init(json: json)
        parts = normalParts(new.parts)
        accepted = new.source == .maker
    }

    fileprivate func edited(_ edit: ClueEdit) -> Clue {
        var next = self
        if let parts = edit.parts.map(normalParts), parts != self.parts {
            next.parts = parts
            if source != .maker { next.edited = true }
        }
        switch edit.difficulty {
        case .set(let difficulty): next.difficulty = difficulty
        case .clear: next.difficulty = nil
        case nil: break
        }
        if let ignored = edit.ignoredWarnings { next.ignoredWarnings = ignored }
        return isClue(next) ? next : self
    }
}

extension AnswerRecord {
    fileprivate func lastWorkedOn(at place: Place?) -> AnswerRecord {
        guard let place, isPlace(place) else { return self }
        var next = self
        next.lastEntry = place
        return next
    }

    fileprivate func edited(_ edit: AnswerEdit, _ letters: Letters) -> AnswerRecord {
        var next = self
        switch edit.answer {
        case .clear, .set(""): next.answer = nil
        // The written form can only be one that spells these letters (INV-S14).
        case .set(let written):
            if written.utf16.count <= StudioLimits.letters * 2, lettersOf(written) == letters {
                next.answer = written
            }
        case nil: break
        }
        if let line = edit.enumeration { next.enumeration = line.kept(StudioLimits.line) }
        if let text = edit.explanation { next.explanation = text.kept(StudioLimits.paragraph) }
        if let text = edit.note { next.note = text.kept(StudioLimits.paragraph) }
        if let revealer = edit.revealer { next.revealer = revealer == .set(true) }
        switch edit.required {
        case .set(let required): next.required = required
        case .clear: next.required = nil
        case nil: break
        }
        return next
    }
}

extension FieldEdit<String> {
    /// The text to keep, or nil for none.
    fileprivate func kept(_ limit: Int) -> String? {
        guard case .set(let text) = self, !text.isEmpty else { return nil }
        return cut(text, limit)
    }
}
