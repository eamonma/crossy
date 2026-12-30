// The puzzles a crew solved last, for the row on its page: the page's own list has the first of them at once, and the
// floor's answer has their colours and goes on past that list's end. The twin of apps/web/src/crews/latest/latest.ts
// and nights.ts. Pure.

import CrossyCopy
import CrossyProtocol
import Foundation

struct CrewLatest: Equatable, Identifiable {
    let face: CrewPuzzleFace
    let solve: CrewSolve
    let completedAt: String
    /// The reader has a seat in its room.
    let open: Bool
    /// Its colours. Nil until they have come.
    let tile: CrewTile?
    var id: String { face.gameId }

    static let most = 16

    /// By the day solved, and by id between two at one moment, as the server orders them. What a crew has is as its page
    /// says, which is read again the most often: a puzzle its list would hold and does not was taken out.
    static func of(_ page: CrewGames, _ tiles: [CrewTile]) -> [CrewLatest] {
        let colours = Dictionary(tiles.map { ($0.face.gameId, $0) }, uniquingKeysWith: { $1 })
        let listed = Set(page.games.map(\.face.gameId))
        let ends = page.nextBefore == nil ? Int64.min : page.games.last.map { when($0.completedAt) } ?? .min
        let all =
            page.games.map {
                CrewLatest(
                    face: $0.face, solve: $0.solve, completedAt: $0.completedAt, open: $0.open, tile: colours[$0.face.gameId])
            }
            + tiles.filter { !listed.contains($0.face.gameId) && when($0.completedAt) <= ends }.map {
                CrewLatest(face: $0.face, solve: $0.solve, completedAt: $0.completedAt, open: $0.open, tile: $0)
            }
        return Array(all.sorted { (when($0.completedAt), $0.id) > (when($1.completedAt), $1.id) }.prefix(most))
    }
    private static func when(_ iso: String) -> Int64 { WireTime.milliseconds(iso) ?? .min }
}

extension CrewWords {
    /// An evening is from five, and goes on until four in the morning.
    private static let evening = (from: 17, until: 4)

    /// Which night a puzzle was solved, in as few words as say it. One finished at half past midnight is last night's and
    /// not today's.
    static func night(_ iso: String, now: Date, calendar: Calendar = .current, locale: Locale = .current) -> String {
        typealias C = Copy.crews.page.together.night
        guard let ms = WireTime.milliseconds(iso) else { return "" }
        let solved = Date(timeIntervalSince1970: Double(ms) / 1000)
        let ends = Double(evening.until) * 3600
        let (night, today) = (solved.addingTimeInterval(-ends), now.addingTimeInterval(-ends))
        let hour = calendar.component(.hour, from: solved)
        let isLate = hour >= evening.from || hour < evening.until
        let ago = calendar.dateComponents([.day], from: calendar.startOfDay(for: night), to: calendar.startOfDay(for: today)).day ?? 0
        if ago <= 0 { return isLate ? C.tonight : C.today }
        if ago == 1 { return isLate ? C.last : C.yesterday }
        let plain = Date.FormatStyle(locale: locale, calendar: calendar, timeZone: calendar.timeZone)
        if ago < 7 { return night.formatted(plain.weekday(.wide)) }
        guard calendar.isDate(night, equalTo: today, toGranularity: .year) else {
            return night.formatted(plain.day().month(.abbreviated).year())
        }
        guard calendar.isDate(night, equalTo: today, toGranularity: .month) else { return night.formatted(plain.day().month(.wide)) }
        return C.month(weekday: night.formatted(plain.weekday(.abbreviated)), day: calendar.component(.day, from: night))
    }
}
