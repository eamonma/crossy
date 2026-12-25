// What the screens say of a plan (copy/plan.yaml): what is in it, how many are left and when the count resets, by
// the person's own clock. The twin of apps/web/src/plan/say.ts. Pure.

import CrossyCopy
import CrossyProtocol
import Foundation

/// A moment something will be true from, by the person's own clock: today and tomorrow with a time of day, or a
/// day after them with its date.
enum ComingMoment: Equatable {
    case today(time: String)
    case tomorrow(time: String)
    case later(date: String)

    /// To the minute after, so at that minute it is true. Nil for a time that has passed, or is none.
    init?(_ iso: String, now: Date, calendar: Calendar) {
        guard let ms = WireTime.milliseconds(iso), Double(ms) / 1000 > now.timeIntervalSince1970 else { return nil }
        let at = Date(timeIntervalSince1970: (Double(ms) / 60_000).rounded(.up) * 60)
        var clock = Date.FormatStyle(date: .omitted, time: .shortened)
        clock.timeZone = calendar.timeZone
        if calendar.isDate(at, inSameDayAs: now) {
            self = .today(time: at.formatted(clock))
        } else if let next = calendar.date(byAdding: .day, value: 1, to: now), calendar.isDate(at, inSameDayAs: next) {
            self = .tomorrow(time: at.formatted(clock))
        } else {
            var day = Date.FormatStyle.dateTime.month(.wide).day()
            day.timeZone = calendar.timeZone
            self = .later(date: at.formatted(day))
        }
    }
}

enum PlanWords {
    static func name(_ plan: Plan) -> String {
        switch plan {
        case .free: return Copy.plan.name.free
        case .deluxe: return Copy.plan.name.deluxe
        }
    }

    /// What is counted.
    static func thing(_ limit: LimitName) -> String {
        switch limit {
        case .slopPuzzles: return Copy.plan.slopPuzzles.name
        }
    }

    static func left(_ limit: LimitUsage) -> String {
        limit.left == 0 ? Copy.plan.noneLeft : Copy.plan.left(count: limit.left)
    }

    /// "5 a day"
    static func every(_ limit: LimitUsage) -> String { per(limit.count.formatted(), limit.hours) }
    /// "5 Slop puzzles a day"
    static func has(_ limit: LimitUsage) -> String {
        switch limit.name {
        case .slopPuzzles: return per(Copy.plan.slopPuzzles.count(count: limit.count), limit.hours)
        }
    }
    private static func per(_ what: String, _ hours: Int) -> String {
        switch hours {
        case 24: return Copy.plan.per.day(what: what)
        case 30 * 24: return Copy.plan.per.month(what: what)
        default: return Copy.plan.per.hours(what: what, hours: hours)
        }
    }

    /// "Resets tomorrow at 10:10 AM", or nil with nothing used.
    static func reset(_ resetsAt: String?, now: Date = Date(), calendar: Calendar = .current) -> String? {
        switch resetsAt.flatMap({ ComingMoment($0, now: now, calendar: calendar) }) {
        case .today(let time): return Copy.plan.resets.at(time: time)
        case .tomorrow(let time): return Copy.plan.resets.tomorrow(time: time)
        case .later(let date): return Copy.plan.resets.on(date: date)
        case nil: return nil
        }
    }

    /// Under how many are left: what the plan has, and when the count resets.
    static func line(_ limit: LimitUsage, now: Date = Date(), calendar: Calendar = .current) -> String {
        guard let reset = reset(limit.resetsAt, now: now, calendar: calendar) else { return every(limit) }
        return "\(sentence(every(limit))) \(sentence(reset))"
    }

    /// A time can end in a full stop of its own: 10:10 a.m.
    static func sentence(_ words: String) -> String { words.hasSuffix(".") ? words : words + "." }

    /// A puzzle with no title is called by its size, as in the library.
    static func title(_ puzzle: UsedPuzzle) -> String {
        puzzle.title ?? Copy.puzzles.untitled(cols: puzzle.mask.first?.count ?? 0, rows: puzzle.mask.count)
    }
}

/// One of a plan's places for a puzzle.
enum PlanSquare: Equatable {
    case made(UsedPuzzle)
    /// Used, and there is no puzzle: one that was stopped, or is being made.
    case used
    case open

    var puzzle: UsedPuzzle? {
        if case .made(let puzzle) = self { return puzzle }
        return nil
    }

    /// With more than this in a window squares are too many to take in, and a bar says as much.
    private static let most = 10

    /// A square for each, or nil for a bar.
    static func of(_ limit: LimitUsage) -> [PlanSquare]? {
        guard let puzzles = limit.puzzles, limit.count <= most else { return nil }
        // An account that nobody counted for a while can have more puzzles than places.
        let made = puzzles.suffix(limit.count).map(PlanSquare.made)
        let used = max(0, limit.count - limit.left - made.count)
        let open = max(0, limit.count - made.count - used)
        return made + Array(repeating: .used, count: used) + Array(repeating: .open, count: open)
    }
}
