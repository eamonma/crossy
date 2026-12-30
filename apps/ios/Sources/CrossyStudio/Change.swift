// The one form every edit takes once it is made (design/studio/ARCHITECTURE.md, section 4.1): a set of
// addresses, each with its value before and after. Undo, compare and merge all use it. The twin of
// packages/studio/src/changes.ts.
//
//   schemaVersion  type  grid/rows  grid/cols  grid/{field}
//   sq/{row}/{col}/kind            a suggested black square is one value, whole: two devices never settle
//                                  that it is black on one and whose it is on the other
//   sq/{row}/{col}/letter          fill, suggested, run, locked and given: one value, because half of it
//                                  from one device and half from another means nothing
//   sq/{row}/{col}/{field}         a mark, a bar, or a field this version does not know
//   ans/{LETTERS}/order            the clue ids, in order; the record exists when this does
//   ans/{LETTERS}/{field}
//   ans/{LETTERS}/clue/{id}/{field}
//   rules/{field}  meta/{field}  autofill/{field}
//   notes, and any part of the document this version does not know: one value each

/// A part of the document that changes on its own.
enum Owner: Sendable, Hashable {
    /// The rest of the document, as if it were one part.
    case top
    case grid
    case square(row: Int, col: Int)
    case answer(Letters)
    case rules
    case meta
    case autofill

    var prefix: String {
        switch self {
        case .top: return ""
        case .grid: return "grid/"
        case .square(let row, let col): return "sq/\(row)/\(col)/"
        case .answer(let letters): return "ans/\(letters)/"
        case .rules: return "rules/"
        case .meta: return "meta/"
        case .autofill: return "autofill/"
        }
    }
}

/// One address and its value on each side. Nil: not there.
public struct Change: Sendable, Equatable, Unlogged {
    let owner: Owner
    let field: String
    public var before: JSONValue?
    public var after: JSONValue?

    /// The address. It can hold an answer's letters.
    public var path: String { owner.prefix + field }
}

/// The changes do not start from this document.
public struct ChangeDoesNotFit: Error, Sendable, Equatable {}

extension StudioDocument {
    /// What changed from this document to another, in address order.
    public func changes(to after: StudioDocument) -> [Change] {
        var owners: [Owner] = [.top, .grid, .rules, .meta, .autofill]
        for row in 0..<max(grid.rows, after.grid.rows) {
            for col in 0..<max(grid.cols, after.grid.cols)
            where square(row: row, col: col) != after.square(row: row, col: col) {
                owners.append(.square(row: row, col: col))
            }
        }
        if answers != after.answers {
            for letters in Set(answers.keys).union(after.answers.keys)
            where answers[letters] != after.answers[letters] {
                owners.append(.answer(letters))
            }
        }
        var changes: [Change] = []
        for owner in owners {
            let (was, now) = (values(of: owner), after.values(of: owner))
            for key in was.keys + now.keys.filter({ was[$0] == nil }) where was[key] != now[key] {
                changes.append(Change(owner: owner, field: key, before: was[key], after: now[key]))
            }
        }
        return changes.sorted { sortsBefore($0.path, $1.path) }
    }

    /// Put changes in, or take them back out. Every value is checked against the side the changes start
    /// from first, so a document that moved on is refused whole, never half changed.
    public func patched(
        with changes: [Change], back: Bool = false
    ) throws(ChangeDoesNotFit) -> StudioDocument {
        var touched: [Owner: JSONObject] = [:]
        for change in changes {
            var values = touched[change.owner] ?? self.values(of: change.owner)
            let (from, to) = back ? (change.after, change.before) : (change.before, change.after)
            guard values[change.field] == from else { throw ChangeDoesNotFit() }
            values[change.field] = to
            touched[change.owner] = values
        }
        var next = self
        for (owner, values) in touched {
            switch owner {
            case .top: next.other = values
            case .rules: next.rules.json = values
            case .meta: next.meta.json = values
            case .autofill: next.autofill.json = values
            case .answer(let letters):
                next.answers[letters] = values.isEmpty ? nil : AnswerRecord(values: values)
            case .grid, .square: break
            }
        }
        try next.setGrid(touched, from: self)
        return next
    }

    private mutating func setGrid(
        _ touched: [Owner: JSONObject], from old: StudioDocument
    ) throws(ChangeDoesNotFit) {
        let values = touched[.grid] ?? old.values(of: .grid)
        guard let rows = values.whole("rows"), let cols = values.whole("cols"), rows > 0, cols > 0
        else { throw ChangeDoesNotFit() }
        var squares: [Square] = []
        for i in 0..<rows * cols {
            let (row, col) = (i / cols, i % cols)
            var square = old.square(row: row, col: col)
            if let changed = touched[.square(row: row, col: col)] {
                square = changed.isEmpty ? nil : Square(values: changed)
            }
            // The changes leave a square out of the grid.
            guard let square else { throw ChangeDoesNotFit() }
            squares.append(square)
        }
        grid = Grid(rows: rows, cols: cols, squares: squares, other: values.without("rows", "cols"))
    }

    /// A part's values by address, without the part's own. None for a part that is not there.
    private func values(of owner: Owner) -> JSONObject {
        switch owner {
        case .top: return other
        case .rules: return rules.json
        case .meta: return meta.json
        case .autofill: return autofill.json
        case .square(let row, let col):
            return square(row: row, col: col)?.values ?? JSONObject()
        case .answer(let letters): return answers[letters]?.values ?? JSONObject()
        case .grid:
            var values = grid.other
            values["rows"] = .number(grid.rows)
            values["cols"] = .number(grid.cols)
            return values
        }
    }
}

// MARK: - Squares and records by address

private let letterFields: Set<String> = ["fill", "suggested", "run", "locked", "given"]

extension Square {
    fileprivate var values: JSONObject {
        if kind == .block, suggested { return JSONObject([("kind", .object(json))]) }
        let letter = json.fields.filter { letterFields.contains($0.key) }
        var values = JSONObject()
        if !letter.isEmpty { values["letter"] = .object(letter.map { ($0, $1) }) }
        for (field, value) in json.fields where !letterFields.contains(field) {
            values[field] = value
        }
        return values
    }

    fileprivate init(values: JSONObject) {
        if let block = values["kind"]?.object {
            self.init(json: block)
            return
        }
        var json = values.without("letter")
        for (field, value) in values.object("letter").fields { json[field] = value }
        self.init(json: json)
    }
}

extension AnswerRecord {
    fileprivate var values: JSONObject {
        let clues = self.clues
        var values = json.without("clues")
        values["order"] = .array(clues.map { .string($0.id) })
        for clue in clues {
            for (field, value) in clue.json.fields where field != "id" {
                values["clue/\(clue.id)/\(field)"] = value
            }
        }
        return values
    }

    fileprivate init(values: JSONObject) {
        var record = JSONObject()
        var clues: [String: JSONObject] = [:]
        for (field, value) in values.fields where field != "order" {
            let path = field.split(separator: "/", maxSplits: 2).map { String($0) }
            if path.count == 3, path[0] == "clue" {
                clues[path[1], default: JSONObject([("id", .string(path[1]))])][path[2]] = value
            } else {
                record[field] = value
            }
        }
        let order = values.list("order").compactMap(\.string)
        record["clues"] = .array(
            order.map { .object(clues[$0] ?? JSONObject([("id", .string($0))])) })
        self.init(json: record)
    }
}
