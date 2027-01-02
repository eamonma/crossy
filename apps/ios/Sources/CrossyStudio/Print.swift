// A puzzle as people would solve it, as one short string, to tell whether that has changed since it was
// published. What is private to the maker is not in it: a note, a draft or a setting changes nothing here
// (INV-S12). The twin of apps/web/src/studio/publishing/print.ts over `compile` in
// packages/studio/src/publish.ts, pinned by the `compiled` of vectors/studio/publish.json. Publishing
// itself is the server's; nothing but the string leaves this file.
import CrossyEngine

/// Nil when the puzzle has errors, so there is nothing people would solve. The same puzzle gives the same
/// string on the website.
public func printOf(_ document: StudioDocument) -> String? {
    compiled(document, derive(document)).map { hashOf(canonical($0)) }
}

/// What a room would be given. Every field is named here and nothing is copied whole.
func compiled(_ document: StudioDocument, _ view: PuzzleView) -> JSONValue? {
    guard check(document, view).isEmpty else { return nil }
    let squares = document.grid.squares
    func places(_ test: (Square) -> Bool) -> JSONValue {
        .array(squares.indices.filter { test(squares[$0]) }.map(JSONValue.number))
    }
    func clues(_ dir: Dir) -> JSONValue {
        let entries = view.entries.filter { $0.place.dir == dir }
        return .array(entries.map { clueToPrint(document, view, $0) })
    }
    let isShaded = { (square: Square) in square.isOpen && square.shade != nil }
    let isCircled = { (square: Square) in square.isOpen && square.circle }
    let isRebus = { (square: Square) in square.isOpen && (square.fill ?? "").utf8.count > 1 }

    var puzzle = JSONObject([
        ("rows", .number(document.grid.rows)), ("cols", .number(document.grid.cols)),
        ("blocks", places { !$0.isOpen }), ("circles", places(isCircled)),
    ])
    if squares.contains(where: isShaded) { puzzle["shadedCircles"] = places(isShaded) }
    puzzle["clues"] = .object([("across", clues(.across)), ("down", clues(.down))])
    let note = noteOf(document.meta.blurb ?? "")
    if !note.isEmpty { puzzle["note"] = .string(note) }
    let copyright = oneLine(document.meta.copyright ?? "")
    if !copyright.isEmpty { puzzle["copyright"] = .string(copyright) }
    puzzle["solution"] = .array(squares.map { $0.fill.map(JSONValue.string) ?? .null })
    let features = JSONValue.object([
        ("rebus", .bool(squares.contains(where: isRebus))),
        ("circles", .bool(squares.contains(where: isCircled))),
        ("shadedCircles", .bool(squares.contains(where: isShaded))),
    ])
    return .object([
        ("puzzle", .object(puzzle)), ("features", features),
        ("title", line(document.meta.title)), ("author", line(document.meta.byline)),
    ])
}

private func line(_ text: String) -> JSONValue {
    let line = trimmed(text)
    return line.isEmpty ? .null : .string(line)
}

/// Any run of spaces is one, and none is at either end.
private func oneLine(_ text: String) -> String {
    textOf(tidy([Run(text: text, styles: [])]))
}

/// The note to solvers as PROTOCOL.md section 12 has one: its own lines, with one empty line between them at
/// most, and none at either end.
private func noteOf(_ text: String) -> String {
    var lines: [String] = []
    for line in text.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline) {
        let line = oneLine(String(line))
        if line.isEmpty, lines.last?.isEmpty ?? true { continue }
        lines.append(line)
    }
    if lines.last?.isEmpty == true { lines.removeLast() }
    return lines.joined(separator: "\n")
}

// MARK: - A clue's text and runs, by the run laws of PROTOCOL.md section 12

private struct Run {
    var text: String
    var styles: [CluePart.Style]
}

private func clueToPrint(
    _ document: StudioDocument, _ view: PuzzleView, _ entry: EntryView
) -> JSONValue {
    let record = entry.letters.flatMap { document.answers[$0] }
    let parts = record?.shownClue?.parts ?? []
    var runs = tidy(
        parts.map { part in
            Run(
                text: clueText([part], numberOf: view.slices.number),
                styles: part.text == nil ? [] : part.styles)
        })
    // A clue brought in from elsewhere may end with its count already.
    if document.rules.enumerations, let count = record?.count,
        !textOf(runs).hasSuffix("(\(count))")
    {
        runs = tidy(runs + [Run(text: " (\(count))", styles: [])])
    }
    var clue = JSONObject([
        ("number", .number(entry.number)), ("text", .string(textOf(runs))),
        ("cellIndices", .array(entry.squares.map(JSONValue.number))),
    ])
    // Law 2: a clue with no style has no runs.
    if runs.contains(where: { !$0.styles.isEmpty }) {
        clue["runs"] = .array(runs.map { .object(CluePart.text($0.text, $0.styles).json) })
    }
    return .object(clue)
}

private func textOf(_ runs: [Run]) -> String { runs.map(\.text).joined() }

/// Laws 3, 5, 6 and 10: any run of spaces is one space in the style of its first, none is at either end,
/// and neighbours with one style are joined.
private func tidy(_ runs: [Run]) -> [Run] {
    var out: [Run] = []
    var spaced = true
    for run in runs {
        var text = String.UnicodeScalarView()
        for scalar in run.text.unicodeScalars {
            guard isSpace(scalar) else {
                text.append(scalar)
                spaced = false
                continue
            }
            if !spaced { text.append(" ") }
            spaced = true
        }
        guard !text.isEmpty else { continue }
        if let last = out.last, last.styles == run.styles {
            out[out.count - 1].text += String(text)
        } else {
            out.append(Run(text: String(text), styles: run.styles))
        }
    }
    // A space at the end is dropped, and its run too when it held nothing else.
    guard spaced, let end = out.popLast() else { return out }
    let kept = String(end.text.unicodeScalars.dropLast())
    return kept.isEmpty ? out : out + [Run(text: kept, styles: end.styles)]
}

// MARK: - One string

/// JSON with its keys in order, so equal values are equal strings.
private func canonical(_ value: JSONValue) -> String {
    switch value {
    case .array(let values): return "[" + values.map(canonical).joined(separator: ",") + "]"
    case .object(let object):
        let fields = object.fields.sorted { sortsBefore($0.key, $1.key) }
        let written = fields.map { JSONValue.string($0.key).text + ":" + canonical($0.value) }
        return "{" + written.joined(separator: ",") + "}"
    default: return value.text
    }
}

/// cyrb53: 53 bits, enough to tell a puzzle from its own next version.
private func hashOf(_ text: String) -> String {
    var a: UInt32 = 0xdead_beef
    var b: UInt32 = 0x41c6_ce57
    for unit in text.utf16 {
        a = (a ^ UInt32(unit)) &* 2_654_435_761
        b = (b ^ UInt32(unit)) &* 1_597_334_677
    }
    a = ((a ^ (a >> 16)) &* 2_246_822_507) ^ ((b ^ (b >> 13)) &* 3_266_489_909)
    b = ((b ^ (b >> 16)) &* 2_246_822_507) ^ ((a ^ (a >> 13)) &* 3_266_489_909)
    return String(UInt64(b & 2_097_151) << 32 + UInt64(a), radix: 36)
}
