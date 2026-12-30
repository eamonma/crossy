// The months a crew's puzzles were solved in, by the phone's own calendar and time zone, and what each is called. A month
// is told by the second it began, so that later ones are larger, whatever months that calendar has. Pure.

import CrossyProtocol
import Foundation

enum FloorMonths {
    /// The month a puzzle was solved in. Nil for a day that cannot be read.
    static func month(of iso: String, _ calendar: Calendar = .current) -> Int? {
        guard let ms = WireTime.milliseconds(iso) else { return nil }
        return calendar.dateInterval(of: .month, for: Date(timeIntervalSince1970: Double(ms) / 1000))
            .map { Int($0.start.timeIntervalSince1970) }
    }

    /// "October", and with its year once that is over.
    static func name(_ month: Int, now: Date = .now, calendar: Calendar = .current, locale: Locale = .current) -> String {
        let date = Date(timeIntervalSince1970: Double(month))
        let plain = Date.FormatStyle(locale: locale, calendar: calendar, timeZone: calendar.timeZone).month(.wide)
        return date.formatted(calendar.isDate(date, equalTo: now, toGranularity: .year) ? plain : plain.year())
    }

    /// The month one step later than this one, or earlier; from none the last there is, and past either end none.
    static func next(to month: Int?, by step: Int, in all: [Int?]) -> Int? {
        let months = Set(all.compactMap { $0 }).sorted()
        guard let month, let at = months.firstIndex(of: month) else { return step < 0 ? months.last : months.first }
        return months.indices.contains(at + step) ? months[at + step] : nil
    }
}
