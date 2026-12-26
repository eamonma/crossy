// The endgame's two reads (design/post-game/ENDGAME.md section 7; PROTOCOL.md section 12):
// GET /games/{id}/keystrokes, the play log with every letter anyone typed, and
// GET /games/{id}/picks, the few moments worth a sentence, letter-free. The server decides what
// is told; these readers only check the shape of an answer.
//
// Not Codable on purpose. The keystrokes are whole or nothing (a log with one unreadable
// keystroke cannot be played in order), while a pick this build cannot read is dropped and the
// rest stand. A sentence's values are typed by the member they carry, and a newer server may send
// a type this build has never heard of, so they are kept as JSON and judged where they are
// formatted (CrossyUI EndgameSentences).
//
// INV-6: every `value` below was typed by a member and broadcast when it was typed; no field is
// read from a solution. The keystrokes are served only to people who were members when the game
// completed, so a 403 there is an ordinary answer (a later joiner), never an error.

import Foundation

/// A word, as the wire names it.
public struct EndgameClue: Sendable, Equatable, Hashable {
    public let number: Int
    public let direction: Direction

    public init(number: Int, direction: Direction) {
        self.number = number
        self.direction = direction
    }
}

/// One keystroke: a letter (or rebus string) written to a square, or an erasure. Its index in
/// `events` is its identity.
public struct EndgameKeystroke: Sendable, Equatable {
    public let cell: Int
    public let userId: String
    /// What was typed; nil for an erasure.
    public let value: String?
    /// The solve clock: active seconds from the first keystroke. Non-decreasing along the log.
    public let atSeconds: Double
    public let correct: Bool
    /// The square's first correct entry. Its `userId` owns the square.
    public let first: Bool

    public init(
        cell: Int, userId: String, value: String?, atSeconds: Double, correct: Bool, first: Bool
    ) {
        self.cell = cell
        self.userId = userId
        self.value = value
        self.atSeconds = atSeconds
        self.correct = correct
        self.first = first
    }
}

/// The keystroke that finished one or two words, and the words. Sent, never derived.
public struct EndgameFinishedRow: Sendable, Equatable {
    public let event: Int
    public let clues: [EndgameClue]

    public init(event: Int, clues: [EndgameClue]) {
        self.event = event
        self.clues = clues
    }
}

/// GET /games/{id}/keystrokes.
public struct EndgameKeystrokes: Sendable, Equatable {
    /// The solve length: the last keystroke's time.
    public let durationSeconds: Double
    public let events: [EndgameKeystroke]
    public let rows: [EndgameFinishedRow]

    public init(durationSeconds: Double, events: [EndgameKeystroke], rows: [EndgameFinishedRow]) {
        self.durationSeconds = durationSeconds
        self.events = events
        self.rows = rows
    }
}

/// A JSON value as it arrived, for a sentence's arguments.
public indirect enum EndgameJSON: Sendable, Equatable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case null
    case array([EndgameJSON])
    case object([String: EndgameJSON])
}

public struct EndgameSentence: Sendable, Equatable {
    /// A message under `endgame.pick` in the copy catalog, without the prefix.
    public let key: String
    public let args: [String: EndgameJSON]

    public init(key: String, args: [String: EndgameJSON]) {
        self.key = key
        self.args = args
    }
}

/// Picker version 3's two tiers (ENDGAME.md section 5.8). A full moment keeps today's treatment;
/// a beat is one short line at its own moment that never stops or slows the play.
public enum EndgameTier: String, Sendable, Equatable {
    case full, beat
}

public struct EndgamePick: Sendable, Equatable {
    /// Information for drawing and accessibility. Never used to choose words.
    public let slot: String
    public let kind: String
    /// Where the pick's row sits on the solve clock.
    public let atSeconds: Double
    /// Where its lead-in starts.
    public let playFromSeconds: Double
    /// The squares to light; the first is the one to look at. Empty for a vote.
    public let cells: [Int]
    public let sentences: [EndgameSentence]
    /// Version 3, additive: a beat or a full moment. A pick without one, or with a tier this build
    /// does not know, is full, as every pick was before.
    public let tier: EndgameTier
    /// Version 3, additive: the pick's one-line short form, when the server sent one this build
    /// can read. A beat's sentences already say it.
    public let short: EndgameSentence?

    /// Told in one line at its own moment, for that line's reading time, never told live.
    public var isBeat: Bool { tier == .beat }

    public init(
        slot: String, kind: String, atSeconds: Double, playFromSeconds: Double, cells: [Int],
        sentences: [EndgameSentence], tier: EndgameTier = .full, short: EndgameSentence? = nil
    ) {
        self.slot = slot
        self.kind = kind
        self.atSeconds = atSeconds
        self.playFromSeconds = playFromSeconds
        self.cells = cells
        self.sentences = sentences
        self.tier = tier
        self.short = short
    }
}

/// One title (ENDGAME.md section 5.9): a moment and the people in it, said as a name over a line.
/// Shape only: whether this build can say its name and line is judged where they are said
/// (CrossyUI EndgameTitleWords), and no word is ever chosen from `kind`.
public struct EndgameTitle: Sendable, Equatable {
    /// Information for drawing and accessibility. Never used to choose words.
    public let kind: String
    /// Whom it names; empty for a moment that is the whole room's.
    public let userIds: [String]
    /// Its moment on the solve clock.
    public let atSeconds: Double
    /// The squares it is about, in the order they went in.
    public let cells: [Int]
    /// A key under `endgame.title` with typed values, as a pick's sentences are.
    public let name: EndgameSentence
    public let line: EndgameSentence

    public init(
        kind: String, userIds: [String], atSeconds: Double, cells: [Int], name: EndgameSentence,
        line: EndgameSentence
    ) {
        self.kind = kind
        self.userIds = userIds
        self.atSeconds = atSeconds
        self.cells = cells
        self.name = name
        self.line = line
    }
}

/// What one person was like over the whole game (design/post-game/PERSONALITIES.md): a name and a
/// counted line. Shape only, as a title's is; no word is ever chosen from `kind`.
public struct EndgamePersonality: Sendable, Equatable {
    public let userId: String
    /// Information. Never used to choose words, and empty where it was not sent.
    public let kind: String
    /// A key under `personality` with typed values, as a title's are.
    public let name: EndgameSentence
    public let line: EndgameSentence

    public init(userId: String, kind: String, name: EndgameSentence, line: EndgameSentence) {
        self.userId = userId
        self.kind = kind
        self.name = name
        self.line = line
    }
}

/// GET /games/{id}/picks whole: the picks, and beside them (additive, PROTOCOL.md section 14) the
/// titles, none for a room stored before titles, in the order sent, the rarest last; and what
/// everyone was like, none from a server that predates it, in the order sent.
public struct EndgamePicksBody: Sendable, Equatable {
    public let picks: [EndgamePick]
    public let titles: [EndgameTitle]
    public let personalities: [EndgamePersonality]

    public init(
        picks: [EndgamePick], titles: [EndgameTitle], personalities: [EndgamePersonality] = []
    ) {
        self.picks = picks
        self.titles = titles
        self.personalities = personalities
    }
}

public enum EndgameWire {
    /// The keystrokes body, or nil when it is not the contract's shape. Whole or nothing.
    public static func readKeystrokes(_ data: Data) -> EndgameKeystrokes? {
        guard case .object(let body)? = parse(data),
            let duration = seconds(body["durationSeconds"]),
            case .array(let rawEvents)? = body["events"],
            case .array(let rawRows)? = body["rows"]
        else { return nil }
        var events: [EndgameKeystroke] = []
        events.reserveCapacity(rawEvents.count)
        var clock = 0.0
        for raw in rawEvents {
            guard case .object(let e) = raw,
                let cell = index(e["cell"]),
                case .string(let userId)? = e["userId"],
                let at = seconds(e["atSeconds"]),
                case .bool(let correct)? = e["correct"],
                case .bool(let first)? = e["first"]
            else { return nil }
            let value: String?
            switch e["value"] {
            case .string(let typed)?: value = typed
            case .null?: value = nil
            default: return nil
            }
            // The clock never steps back (ENDGAME.md section 4), and play relies on it.
            guard at >= clock else { return nil }
            clock = at
            events.append(
                EndgameKeystroke(
                    cell: cell, userId: userId, value: value, atSeconds: at, correct: correct,
                    first: first))
        }
        var rows: [EndgameFinishedRow] = []
        for raw in rawRows {
            guard case .object(let r) = raw, let event = index(r["event"]),
                event < events.count, case .array(let rawClues)? = r["clues"]
            else { return nil }
            var clues: [EndgameClue] = []
            for c in rawClues {
                guard let clue = clue(c) else { return nil }
                clues.append(clue)
            }
            rows.append(EndgameFinishedRow(event: event, clues: clues))
        }
        return EndgameKeystrokes(durationSeconds: duration, events: events, rows: rows)
    }

    /// The picks, in the order sent, or nil when the body carries no list. A pick this build
    /// cannot read is dropped and the rest stand.
    public static func readPicks(_ data: Data) -> [EndgamePick]? {
        guard case .object(let body)? = parse(data), case .array(let raw)? = body["picks"]
        else { return nil }
        return raw.compactMap(pick)
    }

    /// The picks and the titles, or nil when the body carries no list of picks. A body without
    /// `titles`, or whose `titles` is not `{ reveal: [...] }`, has none. A title not of the
    /// contract's shape is dropped and the rest stand, in the order sent; so is a person of
    /// `personalities`.
    public static func readPicksBody(_ data: Data) -> EndgamePicksBody? {
        guard case .object(let body)? = parse(data), case .array(let raw)? = body["picks"]
        else { return nil }
        var titles: [EndgameTitle] = []
        if case .object(let t)? = body["titles"], case .array(let reveal)? = t["reveal"] {
            titles = reveal.compactMap(title)
        }
        var people: [EndgamePersonality] = []
        if case .array(let sent)? = body["personalities"] { people = sent.compactMap(personality) }
        return EndgamePicksBody(picks: raw.compactMap(pick), titles: titles, personalities: people)
    }

    /// A clue value as the wire spells it: `{number, direction}`.
    public static func clue(_ json: EndgameJSON?) -> EndgameClue? {
        guard case .object(let c)? = json, let number = index(c["number"]),
            case .string(let raw)? = c["direction"], let direction = Direction(rawValue: raw)
        else { return nil }
        return EndgameClue(number: number, direction: direction)
    }

    // MARK: - Reading

    private static func pick(_ json: EndgameJSON) -> EndgamePick? {
        guard case .object(let p) = json,
            case .string(let slot)? = p["slot"],
            case .string(let kind)? = p["kind"],
            let at = seconds(p["atSeconds"]),
            let from = seconds(p["playFromSeconds"]),
            case .array(let rawCells)? = p["cells"],
            case .array(let rawSentences)? = p["sentences"]
        else { return nil }
        var cells: [Int] = []
        for c in rawCells {
            guard let cell = index(c) else { return nil }
            cells.append(cell)
        }
        var sentences: [EndgameSentence] = []
        for s in rawSentences {
            guard let read = sentence(s) else { return nil }
            sentences.append(read)
        }
        // Additive fields (PROTOCOL.md section 14): an unknown tier is full, and a short form that
        // is not a sentence is none. Any field this build has never heard of is ignored.
        var tier = EndgameTier.full
        if case .string(let raw)? = p["tier"], raw == EndgameTier.beat.rawValue { tier = .beat }
        return EndgamePick(
            slot: slot, kind: kind, atSeconds: at, playFromSeconds: from, cells: cells,
            sentences: sentences, tier: tier, short: p["short"].flatMap(sentence))
    }

    private static func title(_ json: EndgameJSON) -> EndgameTitle? {
        guard case .object(let t) = json,
            case .string(let kind)? = t["kind"],
            case .array(let rawIds)? = t["userIds"],
            let at = seconds(t["atSeconds"]),
            case .array(let rawCells)? = t["cells"],
            let name = t["name"].flatMap(sentence),
            let line = t["line"].flatMap(sentence)
        else { return nil }
        var userIds: [String] = []
        for id in rawIds {
            guard case .string(let userId) = id else { return nil }
            userIds.append(userId)
        }
        var cells: [Int] = []
        for c in rawCells {
            guard let cell = index(c) else { return nil }
            cells.append(cell)
        }
        return EndgameTitle(
            kind: kind, userIds: userIds, atSeconds: at, cells: cells, name: name, line: line)
    }

    private static func personality(_ json: EndgameJSON) -> EndgamePersonality? {
        guard case .object(let p) = json, case .string(let userId)? = p["userId"],
            let name = p["name"].flatMap(sentence), let line = p["line"].flatMap(sentence)
        else { return nil }
        let kind = if case .string(let k)? = p["kind"] { k } else { "" }
        return EndgamePersonality(userId: userId, kind: kind, name: name, line: line)
    }

    /// A sentence as the wire spells it: `{key, args}`.
    private static func sentence(_ json: EndgameJSON) -> EndgameSentence? {
        guard case .object(let sentence) = json, case .string(let key)? = sentence["key"],
            case .object(let args)? = sentence["args"]
        else { return nil }
        return EndgameSentence(key: key, args: args)
    }

    /// A whole number, 0 or more.
    static func index(_ json: EndgameJSON?) -> Int? {
        guard case .number(let n)? = json, n.isFinite, n >= 0, n == n.rounded(),
            n <= Double(Int.max / 2)
        else { return nil }
        return Int(n)
    }

    /// Seconds: finite, 0 or more.
    static func seconds(_ json: EndgameJSON?) -> Double? {
        guard case .number(let n)? = json, n.isFinite, n >= 0 else { return nil }
        return n
    }

    static func parse(_ data: Data) -> EndgameJSON? {
        guard let object = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
        else { return nil }
        return convert(object)
    }

    private static func convert(_ any: Any) -> EndgameJSON {
        switch any {
        case let string as String: return .string(string)
        case let number as NSNumber:
            // JSONSerialization hands booleans over as NSNumber too; tell them apart by type,
            // so `true` is never read as 1.
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return .bool(number.boolValue) }
            return .number(number.doubleValue)
        case let array as [Any]: return .array(array.map(convert))
        case let object as [String: Any]: return .object(object.mapValues(convert))
        default: return .null
        }
    }
}
