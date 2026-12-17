// A pick's words (design/post-game/ENDGAME.md section 6). The server chooses the sentences and
// sends each as a catalog key with typed values. This file looks the key up, formats each value by
// its type and joins the sentences in order. It holds no branching by a pick's kind and applies no
// threshold: a device that finds itself choosing a sentence has left the contract.
//
// The table below is the whole of what this build can say: one row per key of
// vectors/endgame/sentence-keys.json, bound to its generated catalog accessor, so a renamed
// argument in copy/endgame.yaml fails to compile here, and EndgameSentencesTests holds the names
// and types to the vector. A key that is not in the table is a key this build does not know: its
// pick has no words here. In the play it still keeps its row, silent (`tellAll`,
// vectors/endgame/log-rows.json); everywhere else it is dropped whole (`renderAll`).

import CrossyCopy
import CrossyProtocol
import Foundation

/// The value types of ENDGAME.md section 6.2.
public enum EndgameValueType: String, Sendable {
    case user, clue, duration, time, count, number

    /// A `count` or `number` prints as digits; the rest arrive as words.
    var isDigits: Bool { self == .count || self == .number }
}

/// One piece of a rendered paragraph: text as it is, or a person, who is drawn as their display
/// name with their colour dot beside it.
public enum SentencePart: Sendable, Equatable {
    case text(String)
    case person(userId: String, name: String)
}

/// A pick as this build tells it: the paragraph in pieces for drawing, the same paragraph as plain
/// text (for speech, and for the time it takes to read), and the words its sentences name. A pick
/// this build cannot say is silent: no parts, no text, no clues, and its squares still lit.
public struct RenderedPick: Sendable, Equatable {
    public let pick: EndgamePick
    public let parts: [SentencePart]
    public let text: String
    public let clues: [EndgameClue]
    /// The first sentence as rendered: the one line the strip says in play, and the words the
    /// clock times its reading by (ENDGAME-SURFACE.md section 2.8).
    public let lead: String

    public init(
        pick: EndgamePick, parts: [SentencePart], text: String, clues: [EndgameClue],
        lead: String? = nil
    ) {
        self.pick = pick
        self.parts = parts
        self.text = text
        self.clues = clues
        self.lead = lead ?? text
    }

    /// Whether this build can say the pick. A silent pick has a row in the play and no caption.
    public var says: Bool { !text.isEmpty }
}

public enum EndgameSentences {
    /// A formatted argument, as a catalog accessor takes it.
    enum Arg: Sendable {
        case words(String)
        case digits(Int)

        var words: String {
            switch self {
            case .words(let w): return w
            case .digits(let n): return String(n)
            }
        }
        var digits: Int {
            switch self {
            case .digits(let n): return n
            case .words: return 0
            }
        }
    }

    struct Sentence: Sendable {
        let types: [String: EndgameValueType]
        let format: @Sendable ([String: Arg]) -> String
    }

    private typealias P = Copy.endgame.pick

    // One row per key of vectors/endgame/sentence-keys.json.
    static let table: [String: Sentence] = [
        "opening.square": Sentence(types: ["user": .user, "clue": .clue]) {
            P.opening.square(user: $0["user"]!.words, clue: $0["clue"]!.words)
        },
        "opening.word": Sentence(types: ["clue": .clue, "time": .time]) {
            P.opening.word(clue: $0["clue"]!.words, time: $0["time"]!.words)
        },
        "silence.gap": Sentence(types: ["span": .duration]) {
            P.silence.gap(span: $0["span"]!.words)
        },
        "silence.next": Sentence(types: ["user": .user, "clue": .clue]) {
            P.silence.next(user: $0["user"]!.words, clue: $0["clue"]!.words)
        },
        "silence.nextFollowed": Sentence(
            types: ["user": .user, "clue": .clue, "count": .count, "window": .duration]
        ) {
            P.silence.nextFollowed(
                user: $0["user"]!.words, clue: $0["clue"]!.words, count: $0["count"]!.digits,
                window: $0["window"]!.words)
        },
        "silence.erased": Sentence(types: ["user": .user, "clue": .clue]) {
            P.silence.erased(user: $0["user"]!.words, clue: $0["clue"]!.words)
        },
        "silence.erasedFollowed": Sentence(
            types: ["user": .user, "clue": .clue, "count": .count, "window": .duration]
        ) {
            P.silence.erasedFollowed(
                user: $0["user"]!.words, clue: $0["clue"]!.words, count: $0["count"]!.digits,
                window: $0["window"]!.words)
        },
        "noPlacement.gap": Sentence(types: ["span": .duration, "count": .count]) {
            P.noPlacement.gap(span: $0["span"]!.words, count: $0["count"]!.digits)
        },
        "noPlacement.next": Sentence(types: ["user": .user, "clue": .clue]) {
            P.noPlacement.next(user: $0["user"]!.words, clue: $0["clue"]!.words)
        },
        "noPlacement.nextFollowed": Sentence(
            types: ["user": .user, "clue": .clue, "count": .count, "window": .duration]
        ) {
            P.noPlacement.nextFollowed(
                user: $0["user"]!.words, clue: $0["clue"]!.words, count: $0["count"]!.digits,
                window: $0["window"]!.words)
        },
        "wrongLetter.stood": Sentence(types: ["clue": .clue, "span": .duration]) {
            P.wrongLetter.stood(clue: $0["clue"]!.words, span: $0["span"]!.words)
        },
        "wrongLetter.passedReplaced": Sentence(types: ["count": .count, "user": .user]) {
            P.wrongLetter.passedReplaced(count: $0["count"]!.digits, user: $0["user"]!.words)
        },
        "wrongLetter.passedErased": Sentence(types: ["count": .count, "user": .user]) {
            P.wrongLetter.passedErased(count: $0["count"]!.digits, user: $0["user"]!.words)
        },
        "wrongLetter.replaced": Sentence(types: ["user": .user]) {
            P.wrongLetter.replaced(user: $0["user"]!.words)
        },
        "wrongLetter.erased": Sentence(types: ["user": .user]) {
            P.wrongLetter.erased(user: $0["user"]!.words)
        },
        "wrongLetter.passedReplacedPlain": Sentence(types: ["count": .count]) {
            P.wrongLetter.passedReplacedPlain(count: $0["count"]!.digits)
        },
        "wrongLetter.passedErasedPlain": Sentence(types: ["count": .count]) {
            P.wrongLetter.passedErasedPlain(count: $0["count"]!.digits)
        },
        "wrongLetter.replacedPlain": Sentence(types: [:]) { _ in P.wrongLetter.replacedPlain },
        "wrongLetter.erasedPlain": Sentence(types: [:]) { _ in P.wrongLetter.erasedPlain },
        "wrongLetter.finished": Sentence(types: ["count": .count, "window": .duration]) {
            P.wrongLetter.finished(count: $0["count"]!.digits, window: $0["window"]!.words)
        },
        "writtenOver.squares": Sentence(types: ["user": .user, "count": .count]) {
            P.writtenOver.squares(user: $0["user"]!.words, count: $0["count"]!.digits)
        },
        "writtenOver.squaresOf": Sentence(
            types: ["user": .user, "count": .count, "owner": .user]
        ) {
            P.writtenOver.squaresOf(
                user: $0["user"]!.words, count: $0["count"]!.digits, owner: $0["owner"]!.words)
        },
        "writtenOver.rightAgain": Sentence(types: ["count": .count, "span": .duration]) {
            P.writtenOver.rightAgain(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "writtenOver.wrongFor": Sentence(types: ["count": .count, "span": .duration]) {
            P.writtenOver.wrongFor(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "traded": Sentence(
            types: ["first": .user, "second": .user, "count": .count, "clue": .clue]
        ) {
            P.traded(
                first: $0["first"]!.words, second: $0["second"]!.words,
                count: $0["count"]!.digits, clue: $0["clue"]!.words)
        },
        "run.placed": Sentence(types: ["user": .user, "count": .count, "span": .duration]) {
            P.run.placed(
                user: $0["user"]!.words, count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "run.finished": Sentence(types: ["count": .count]) {
            P.run.finished(count: $0["count"]!.digits)
        },
        "check.called": Sentence(types: ["user": .user, "time": .time]) {
            P.check.called(user: $0["user"]!.words, time: $0["time"]!.words)
        },
        "check.tally": Sentence(types: ["approvals": .number, "electorate": .number]) {
            P.check.tally(approvals: $0["approvals"]!.digits, electorate: $0["electorate"]!.digits)
        },
        "check.plain": Sentence(types: ["time": .time]) {
            P.check.plain(time: $0["time"]!.words)
        },
        "check.marked": Sentence(types: ["count": .count, "span": .duration]) {
            P.check.marked(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "vote.failed": Sentence(types: [:]) { _ in P.vote.failed },
        "vote.cancelled": Sentence(types: [:]) { _ in P.vote.cancelled },
        "sittingBreak.stopped": Sentence(types: ["span": .duration]) {
            P.sittingBreak.stopped(span: $0["span"]!.words)
        },
        "sittingBreak.first": Sentence(types: ["user": .user, "sitting": .number]) {
            P.sittingBreak.first(user: $0["user"]!.words, sitting: $0["sitting"]!.digits)
        },
        "sittingBreak.firstFollowed": Sentence(
            types: ["user": .user, "sitting": .number, "count": .count, "window": .duration]
        ) {
            P.sittingBreak.firstFollowed(
                user: $0["user"]!.words, sitting: $0["sitting"]!.digits,
                count: $0["count"]!.digits, window: $0["window"]!.words)
        },
        "finish.two": Sentence(
            types: ["user": .user, "time": .time, "first": .clue, "second": .clue]
        ) {
            P.finish.two(
                user: $0["user"]!.words, time: $0["time"]!.words, first: $0["first"]!.words,
                second: $0["second"]!.words)
        },
        "finish.one": Sentence(types: ["user": .user, "time": .time, "clue": .clue]) {
            P.finish.one(user: $0["user"]!.words, time: $0["time"]!.words, clue: $0["clue"]!.words)
        },
        "finish.plain": Sentence(types: ["user": .user, "clue": .clue, "time": .time]) {
            P.finish.plain(
                user: $0["user"]!.words, clue: $0["clue"]!.words, time: $0["time"]!.words)
        },        "quiet.gap": Sentence(types: ["span": .duration]) {
            P.quiet.gap(span: $0["span"]!.words)
        },
        "quiet.typed": Sentence(types: ["count": .count, "span": .duration]) {
            P.quiet.typed(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "quiet.next": Sentence(types: ["user": .user, "clue": .clue]) {
            P.quiet.next(user: $0["user"]!.words, clue: $0["clue"]!.words)
        },
        "quiet.nextFollowed": Sentence(types: ["user": .user, "count": .count, "window": .duration]) {
            P.quiet.nextFollowed(user: $0["user"]!.words, count: $0["count"]!.digits, window: $0["window"]!.words)
        },
        "quiet.beatTyped": Sentence(types: ["span": .duration]) {
            P.quiet.beatTyped(span: $0["span"]!.words)
        },
        "surge.squares": Sentence(types: ["count": .count, "span": .duration]) {
            P.surge.squares(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "surge.everyone": Sentence(types: ["count": .count]) {
            P.surge.everyone(count: $0["count"]!.digits)
        },
        "surge.pair": Sentence(types: ["first": .user, "second": .user]) {
            P.surge.pair(first: $0["first"]!.words, second: $0["second"]!.words)
        },
        "surge.more": Sentence(types: ["first": .user, "second": .user, "count": .count]) {
            P.surge.more(first: $0["first"]!.words, second: $0["second"]!.words, count: $0["count"]!.digits)
        },
        "manyHands.all": Sentence(types: ["clue": .clue, "count": .count, "span": .duration]) {
            P.manyHands.all(clue: $0["clue"]!.words, count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "manyHands.both": Sentence(types: ["clue": .clue, "span": .duration]) {
            P.manyHands.both(clue: $0["clue"]!.words, span: $0["span"]!.words)
        },
        "wiped.squares": Sentence(types: ["user": .user, "count": .count]) {
            P.wiped.squares(user: $0["user"]!.words, count: $0["count"]!.digits)
        },
        "wiped.squaresOf": Sentence(types: ["user": .user, "count": .count, "owner": .user]) {
            P.wiped.squaresOf(user: $0["user"]!.words, count: $0["count"]!.digits, owner: $0["owner"]!.words)
        },
        "wiped.back": Sentence(types: ["span": .duration]) {
            P.wiped.back(span: $0["span"]!.words)
        },
        "wiped.beat": Sentence(types: ["user": .user, "count": .count, "span": .duration]) {
            P.wiped.beat(user: $0["user"]!.words, count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "check.markedSquares": Sentence(types: ["count": .count]) {
            P.check.markedSquares(count: $0["count"]!.digits)
        },
        "check.rightLater": Sentence(types: ["count": .count, "span": .duration]) {
            P.check.rightLater(count: $0["count"]!.digits, span: $0["span"]!.words)
        },
        "check.calledIt": Sentence(types: ["user": .user]) {
            P.check.calledIt(user: $0["user"]!.words)
        },
        "vote.down": Sentence(types: [:]) { _ in P.vote.down },
        "vote.off": Sentence(types: [:]) { _ in P.vote.off },
        "sittingBreak.back": Sentence(types: ["span": .duration]) {
            P.sittingBreak.back(span: $0["span"]!.words)
        },
        "sittingBreak.typedFirst": Sentence(types: ["user": .user]) {
            P.sittingBreak.typedFirst(user: $0["user"]!.words)
        },
        "finish.beat": Sentence(types: ["user": .user]) {
            P.finish.beat(user: $0["user"]!.words)
        },
        "finish.fullWrong": Sentence(types: ["time": .time, "count": .count]) {
            P.finish.fullWrong(time: $0["time"]!.words, count: $0["count"]!.digits)
        },
        "finish.lastAfter": Sentence(types: ["user": .user, "span": .duration]) {
            P.finish.lastAfter(user: $0["user"]!.words, span: $0["span"]!.words)
        },
        "finish.twoHands": Sentence(types: ["first": .user, "second": .user, "time": .time]) {
            P.finish.twoHands(first: $0["first"]!.words, second: $0["second"]!.words, time: $0["time"]!.words)
        },
        "everyoneIn.all": Sentence(types: ["count": .count]) {
            P.everyoneIn.all(count: $0["count"]!.digits)
        },
        "everyoneIn.late": Sentence(types: ["user": .user, "time": .time]) {
            P.everyoneIn.late(user: $0["user"]!.words, time: $0["time"]!.words)
        },
        "halfway.time": Sentence(types: ["time": .time]) {
            P.halfway.time(time: $0["time"]!.words)
        },
        "longOne.squares": Sentence(types: ["clue": .clue, "count": .count]) {
            P.longOne.squares(clue: $0["clue"]!.words, count: $0["count"]!.digits)
        },
        "twoAtOnce.words": Sentence(types: ["first": .clue, "second": .clue]) {
            P.twoAtOnce.words(first: $0["first"]!.words, second: $0["second"]!.words)
        },
        "toGo.squares": Sentence(types: ["count": .count]) {
            P.toGo.squares(count: $0["count"]!.digits)
        },
    ]

    /// Every key this build can say, with each argument's value type: the iOS copy of
    /// vectors/endgame/sentence-keys.json, for the test that holds the two equal.
    public static var keys: [String: [String: EndgameValueType]] { table.mapValues(\.types) }

    /// A moment on the solve clock as clock digits: `M:SS` under an hour, `H:MM:SS` from an
    /// hour, floored to a second (ENDGAME.md section 6.2).
    public static func clockDigits(_ seconds: Double) -> String { formatMSS(seconds) }

    /// A span as clock digits, floored to a second and never under `0:01`.
    public static func spanDigits(_ seconds: Double) -> String {
        formatMSS(max(1, seconds.rounded(.down)))
    }

    /// A clue's spoken and printed name ("17 Across").
    public static func clueName(_ clue: EndgameClue) -> String {
        Copy.solve.clueName(number: clue.number, direction: clue.direction.rawValue)
    }

    private enum Formatted {
        case words(String)
        case digits(Int)
        case person(String)
        case clue(String, EndgameClue)
    }

    /// One typed value, formatted by its own type, or nil when the type is unknown or the value
    /// is not what the type says.
    private static func format(_ json: EndgameJSON?) -> Formatted? {
        guard case .object(let members)? = json, members.count == 1,
            let (type, value) = members.first
        else { return nil }
        switch type {
        case "user":
            guard case .string(let id) = value else { return nil }
            return .person(id)
        case "clue":
            guard let clue = EndgameWire.clue(value) else { return nil }
            return .clue(clueName(clue), clue)
        case "duration":
            guard case .number(let s) = value, s.isFinite, s >= 0 else { return nil }
            return .words(spanDigits(s))
        case "time":
            guard case .number(let s) = value, s.isFinite, s >= 0 else { return nil }
            return .words(clockDigits(s))
        case "count", "number":
            guard case .number(let n) = value, n.isFinite, n >= 0, n == n.rounded(),
                n < 1e9
            else { return nil }
            return .digits(Int(n))
        default:
            return nil
        }
    }

    /// Markers stand in for a person while a message is formatted, so the translator owns the
    /// word order and a name never passes through the format. NUL never appears in a catalog
    /// message.
    private static func marker(_ index: Int) -> String { "\u{0}\(index)\u{0}" }

    /// Split a formatted message at its markers.
    private static func split(_ message: String, people: [String]) -> [SentencePart] {
        var parts: [SentencePart] = []
        var rest = Substring(message)
        while let open = rest.firstIndex(of: "\u{0}") {
            let afterOpen = rest.index(after: open)
            guard let close = rest[afterOpen...].firstIndex(of: "\u{0}"),
                let index = Int(rest[afterOpen..<close]), people.indices.contains(index)
            else { break }
            if open > rest.startIndex { parts.append(.text(String(rest[..<open]))) }
            parts.append(.person(userId: people[index], name: ""))
            rest = rest[rest.index(after: close)...]
        }
        if !rest.isEmpty { parts.append(.text(String(rest))) }
        return parts
    }

    /// Adjacent text pieces as one.
    private static func merged(_ parts: [SentencePart]) -> [SentencePart] {
        var out: [SentencePart] = []
        for part in parts {
            if case .text(let next) = part, case .text(let last)? = out.last {
                out[out.count - 1] = .text(last + next)
            } else {
                out.append(part)
            }
        }
        return out
    }

    /// The pick's paragraph, or nil when this build cannot say it: no sentence, a key it does not
    /// know, a value type it does not know, a value that is not what its type says, or an argument
    /// the message declares and the sentence lacks. Such a pick has no dot and no place in the list
    /// or a word's view; in the play it keeps a silent row (`tellAll`). `kind` and `slot` are never
    /// read.
    ///
    /// `nameOf` resolves a person to their display name, or nil for someone the roster no longer
    /// holds, who is named with `analysis.unknownSolver`. The viewer is named like everyone else.
    public static func render(_ pick: EndgamePick, nameOf: (String) -> String?) -> RenderedPick? {
        guard !pick.sentences.isEmpty else { return nil }
        var clues: [EndgameClue] = []
        var paragraph: [SentencePart] = []
        var lead = ""
        for (index, wire) in pick.sentences.enumerated() {
            guard let known = table[wire.key] else { return nil }
            var args: [String: Arg] = [:]
            var people: [String] = []
            for (name, type) in known.types.sorted(by: { $0.key < $1.key }) {
                guard let value = format(wire.args[name]) else { return nil }
                // A message that prints or selects on a number cannot take words, nor the other
                // way round.
                switch value {
                case .digits(let n):
                    guard type.isDigits else { return nil }
                    args[name] = .digits(n)
                case .words(let w):
                    guard !type.isDigits, type != .user, type != .clue else { return nil }
                    args[name] = .words(w)
                case .person(let id):
                    guard type == .user else { return nil }
                    args[name] = .words(marker(people.count))
                    people.append(id)
                case .clue(let text, let clue):
                    guard type == .clue else { return nil }
                    args[name] = .words(text)
                    clues.append(clue)
                }
            }
            let sentence = split(known.format(args), people: people).map { part -> SentencePart in
                guard case .person(let id, _) = part else { return part }
                return .person(userId: id, name: nameOf(id) ?? Copy.analysis.unknownSolver)
            }
            if index == 0 {
                paragraph = sentence
                lead = plain(sentence)
            } else {
                // Sentences join through a catalog key, so a language that sets no space
                // between sentences can say so.
                let joined = Copy.endgame.sentenceJoin(before: marker(0), after: marker(1))
                paragraph = split(joined, people: ["before", "after"]).flatMap {
                    part -> [SentencePart] in
                    guard case .person(let which, _) = part else { return [part] }
                    return which == "before" ? paragraph : sentence
                }
            }
        }
        let parts = merged(paragraph)
        return RenderedPick(pick: pick, parts: parts, text: plain(parts), clues: clues, lead: lead)
    }

    /// The pieces as plain text, each person by name.
    private static func plain(_ parts: [SentencePart]) -> String {
        parts.map { part in
            switch part {
            case .text(let t): return t
            case .person(_, let name): return name
            }
        }.joined()
    }

    /// The picks this build can say, in the order sent.
    public static func renderAll(_ picks: [EndgamePick], nameOf: (String) -> String?)
        -> [RenderedPick]
    {
        picks.compactMap { render($0, nameOf: nameOf) }
    }

    /// A pick with no words: what this build makes of a pick it cannot say. No placeholder copy.
    public static func silent(_ pick: EndgamePick) -> RenderedPick {
        RenderedPick(pick: pick, parts: [], text: "", clues: [])
    }

    /// Every pick sent, in the order sent: each one this build can say with its words, and each one
    /// it cannot silent. The play's rows take every pick the server sent, so every device builds
    /// the same rows whatever its catalog holds (vectors/endgame/log-rows.json).
    public static func tellAll(_ picks: [EndgamePick], nameOf: (String) -> String?)
        -> [RenderedPick]
    {
        picks.map { render($0, nameOf: nameOf) ?? silent($0) }
    }
}
