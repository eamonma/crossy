// What Slop's screens say. The server sends what is true and never a sentence; `WaitScreen` (CrossySlop) gives
// a line's key, and here each key gets its words from copy/slop.yaml. The twin of apps/web/src/slop/say.ts. Pure.

import CrossyCopy
import CrossyProtocol
import CrossySlop
import Foundation

enum SlopWords {
    /// Curly quotes and apostrophes, as the rest of the screen has. Only for showing what was typed.
    static func typeset(_ words: String) -> String { words.replacingOccurrences(of: "'", with: "’") }

    static func name(_ person: SlopPerson?) -> String {
        PersonName.whole(person?.name) ?? Copy.common.someone
    }

    static func host(_ wait: SlopWait) -> String { name(wait.people.first { $0.userId == wait.host }) }

    /// The line that says what is being done, or how it ended. `tryNumber` is the try on the board.
    static func line(_ line: WaitScreen.Line, _ wait: SlopWait, yours: Bool, tryNumber: Int?) -> String {
        let said = Copy.slop.line.self
        switch line {
        case .ahead: return said.ahead(count: wait.ask.ahead)
        case .finding: return said.finding
        case .placing: return tryNumber.map { said.placingTry(n: $0) } ?? said.placing
        case .writing: return said.writing(count: wait.ask.entries ?? 0)
        case .checking: return said.checking
        case .ready: return said.ready
        case .stopped: return yours ? Copy.slop.over.stoppedYou : Copy.slop.over.stopped(name: host(wait))
        case .unfinished: return Copy.slop.over.unfinished
        case .noCrossword: return Copy.slop.over.noCrossword
        // The server tells a friend of a failure like any other. Nor would this, if it ever did not.
        case .refused: return yours ? Copy.slop.over.refused : Copy.slop.over.unfinished
        }
    }

    /// What to do about there being no puzzle, or nil where the buttons say so.
    static func over(_ line: WaitScreen.Line, _ wait: SlopWait, yours: Bool) -> String? {
        guard line.isOver else { return nil }
        guard yours else { return Copy.slop.over.friendBody(name: host(wait)) }
        switch line {
        case .refused: return Copy.slop.over.refusedBody
        case .noCrossword: return Copy.slop.over.noCrosswordBody
        default: return nil
        }
    }

    /// What puzzles of this size take, measured by the server: to ten seconds, and to the minute from two
    /// minutes up. Nil until the server has said, since no app may say a time of its own.
    static func usual(_ seconds: Double?) -> String? {
        guard let seconds else { return nil }
        let time =
            seconds < 115
            ? Copy.slop.time.seconds(count: max(10, Int((seconds / 10).rounded()) * 10))
            : Copy.slop.time.minutes(count: Int((seconds / 60).rounded()))
        return Copy.slop.wait.usual(time: time)
    }

    static func starting(_ entry: SlopPattern.Entry) -> String {
        Copy.slop.wait.starting(number: entry.number, direction: entry.isAcross ? "across" : "down")
    }

    // MARK: Why not

    /// They have had their puzzles, as an ask would be told, or nil while they have not.
    static func full(_ asking: SlopAsking?, now: Date = Date()) -> SlopFailure? {
        guard let nextAt = asking?.nextAt, asking?.left == 0, let at = WireTime.milliseconds(nextAt),
            Double(at) / 1000 > now.timeIntervalSince1970
        else { return nil }
        return SlopFailure(.code(.slopDayFull), nextAt: nextAt)
    }

    /// What the server says of asking before anyone does. `running` is not a reason to say anything: pressing
    /// the button leads to that puzzle.
    static func hint(_ asking: SlopAsking?, now: Date = Date()) -> SlopFailure? {
        if let full = full(asking, now: now) { return full }
        guard let asking, !asking.can else { return nil }
        switch asking.why {
        case "closed": return SlopFailure(.code(.slopClosed))
        case "busy": return SlopFailure(.code(.slopBusy))
        default: return nil
        }
    }

    static func no(_ no: AskedWords.No) -> String {
        switch no {
        case .short: return Copy.slop.no.short
        case .long: return Copy.slop.no.long
        case .characters: return Copy.slop.no.characters
        }
    }

    /// Why nothing was asked, or why something else came to nothing.
    static func whyNot(_ failure: SlopFailure, now: Date = Date(), calendar: Calendar = .current) -> String {
        let no = Copy.slop.no.self
        switch failure.why {
        case .code(.slopWords): return Self.no(failure.no.flatMap(AskedWords.No.init) ?? .characters)
        case .code(.slopDayFull): return failure.nextAt.flatMap { until($0, now: now, calendar: calendar) } ?? no.often
        case .code(.slopBusy): return no.busy
        case .code(.slopClosed): return no.closed
        case .code(.fullAccountRequired): return no.guest
        case .code(.denied): return Copy.slop.link.denied.body
        case .notOpen: return no.notOpen
        case .often: return no.often
        case .signedOut: return Copy.common.errors.unauthorized
        case .offline: return Copy.common.errors.network
        case .code, .unknown: return Copy.common.errors.unknown
        }
    }

    /// When they can ask again, by their own clock, with nothing said of how many are left: two counts can end
    /// here (PROTOCOL.md section 12e, "How many puzzles") and the server does not say which did. To the minute
    /// after, so at that minute it is true.
    private static func until(_ nextAt: String, now: Date, calendar: Calendar) -> String? {
        guard let ms = WireTime.milliseconds(nextAt) else { return nil }
        let at = Date(timeIntervalSince1970: (Double(ms) / 60_000).rounded(.up) * 60)
        var clock = Date.FormatStyle(date: .omitted, time: .shortened)
        clock.timeZone = calendar.timeZone
        let time = at.formatted(clock)
        let no = Copy.slop.no.until.self
        if calendar.isDate(at, inSameDayAs: now) { return sentence(no.at(time: time)) }
        if let next = calendar.date(byAdding: .day, value: 1, to: now), calendar.isDate(at, inSameDayAs: next) {
            return sentence(no.tomorrow(time: time))
        }
        var day = Date.FormatStyle.dateTime.month(.wide).day()
        day.timeZone = calendar.timeZone
        return sentence(no.on(date: at.formatted(day)))
    }
    /// A time can end in a full stop of its own: 10:10 a.m.
    private static func sentence(_ words: String) -> String { words.hasSuffix(".") ? words : words + "." }

    /// How many more they can ask for, said when it is one and not before.
    static func left(_ asking: SlopAsking?) -> String? {
        asking?.left == 1 ? sentence(Copy.slop.ask.left(count: 1)) : nil
    }

    // MARK: The link

    /// The most names said before the rest are counted.
    private static let namesSaid = 5

    static func names(_ people: [String?]) -> String {
        var names = people.map { $0 ?? Copy.common.someone }
        if names.count > namesSaid {
            names = names.prefix(namesSaid - 1) + [Copy.crews.more(count: names.count - namesSaid + 1)]
        }
        return CopyList.names(names)
    }

    static func asked(_ link: SlopLinkView) -> String {
        let name = link.host ?? Copy.common.someone
        return link.words.map { Copy.slop.link.askedAbout(name: name, words: typeset($0)) }
            ?? Copy.slop.link.asked(name: name)
    }

    /// Who is there, or was. Nil for a link with nobody to name.
    static func company(_ link: SlopLinkView) -> String? {
        guard !link.people.isEmpty else { return nil }
        let (names, count) = (names(link.people), link.people.count)
        switch link.state {
        case .waiting: return Copy.slop.link.waiting(names: names, count: count)
        case .on: return Copy.slop.link.solving(names: names, count: count)
        case .solved: return Copy.slop.link.solved(names: names, count: count)
        case .closed, .neverMade: return nil
        }
    }
}
