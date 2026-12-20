// Fixture titles for the synthetic rooms (EndgameFixtures.swift): what the picks route's `titles`
// would carry for a room, so the reveal is judgeable in the demo room and the lab with no backend.
//
// Everything here is fixture, never product. The server picks titles (packages/endgame, ENDGAME.md
// section 5.9) and this file is not that picker: it hand-rolls a plausible reveal from the simulated
// log, counted the way each title's line counts, in the wire's own shape. A device reads it through
// the real reader (EndgameWire.readPicksBody), exactly as a server's body.

import CrossyProtocol
import Foundation

enum EndgameTitleFixtures {
    /// The titles for a fixture room, in the wire's shape: `{ reveal: [...] }`; nil for none.
    static func body(for fixture: EndgameFixture) -> [String: Any]? {
        switch fixture.key {
        case "five", "long": return ["reveal": five(fixture)]
        case "solo": return ["reveal": solo(fixture)]
        default: return nil
        }
    }

    /// The titles read back through the real reader.
    static func titles(for fixture: EndgameFixture) -> [EndgameTitle] {
        guard let body = body(for: fixture),
            let data = try? JSONSerialization.data(withJSONObject: ["picks": [], "titles": body])
        else { return [] }
        return EndgameWire.readPicksBody(data)?.titles ?? []
    }

    // MARK: - The rooms

    /// A five-person daily: a sprint by the first person (the demo phone's owner), a potluck of
    /// three, the room's rush hour, and the closer, rarest last. The six with long names take the
    /// same reveal, so no name fits a row.
    private static func five(_ room: EndgameFixture) -> [[String: Any]] {
        let log = Log(room)
        var out: [[String: Any]] = []
        if let me = room.members.first?.userId, let run = log.burst(of: me, length: 9) {
            out.append(
                title(
                    "sprinter", [me], run.at, run.cells, name: "sprinter.name", line: "sprinter.line",
                    args: counted(run.cells.count).merging(["span": ["duration": run.span]]) { a, _ in a }))
        }
        if let pot = log.potluck(room.words) {
            out.append(
                title(
                    "potluck", pot.people, pot.at, pot.word.cells, name: "potluck.name",
                    line: "potluck.line",
                    args: counted(pot.people.count).merging(["clue": clue(pot.word.clue)]) { a, _ in a }))
        }
        if let rush = log.rushHour() {
            out.append(
                title(
                    "rush-hour", [], rush.at, rush.cells, name: "rushHour.name", line: "rushHour.line",
                    args: counted(rush.people).merging(["squares": ["number": rush.cells.count]]) { a, _ in a }))
        }
        if let last = log.places.last, let word = room.words.first(where: { $0.cells.contains(last.cell) }) {
            let before = log.places.dropLast().last?.at ?? 0
            out.append(
                title(
                    "closer", [last.userId], last.at, [last.cell], name: "closer.name",
                    line: "closer.line",
                    args: ["clue": clue(word.clue), "span": ["duration": max(20, last.at - before)]]))
        }
        return out
    }

    /// One solver: a sprint, then the slow burn, the room's own line said to you.
    private static func solo(_ room: EndgameFixture) -> [[String: Any]] {
        let log = Log(room)
        var out: [[String: Any]] = []
        if let me = room.members.first?.userId, let run = log.burst(of: me, length: 6) {
            out.append(
                title(
                    "sprinter", [me], run.at, run.cells, name: "sprinter.name", line: "sprinter.line",
                    args: counted(run.cells.count).merging(["span": ["duration": run.span]]) { a, _ in a }))
        }
        // The slow burn is the whole sitting: it has no squares, so it brings its own spare tile.
        let last = log.places.last
        out.append(
            title(
                "slow-burn", [], last?.at ?? 0, [], name: "slowBurn.name",
                line: "slowBurn.line", args: ["span": ["duration": max(2700, room.keystrokes.durationSeconds)]]))
        return out
    }

    // MARK: - The log, counted

    private struct Place {
        let cell: Int
        let userId: String
        let at: Double
    }

    private struct Log {
        /// Every square's placement, in order.
        let places: [Place]

        init(_ room: EndgameFixture) {
            places = room.keystrokes.events.filter(\.first).map {
                Place(cell: $0.cell, userId: $0.userId, at: $0.atSeconds)
            }
        }

        func owner(_ cell: Int) -> String? { places.first { $0.cell == cell }?.userId }

        /// One person's quickest run of `length` placements in a row.
        func burst(of userId: String, length: Int) -> (cells: [Int], at: Double, span: Double)? {
            let mine = places.filter { $0.userId == userId }
            guard mine.count >= length else { return nil }
            var best: (cells: [Int], at: Double, span: Double)?
            for i in 0...(mine.count - length) {
                let run = Array(mine[i..<(i + length)])
                let span = run.last!.at - run.first!.at
                if best == nil || span < best!.span {
                    best = (run.map(\.cell), run.last!.at, max(1, span))
                }
            }
            return best
        }

        /// An answer with letters from three people or more, not everyone: the most people, then
        /// the earliest.
        func potluck(_ words: [EndgameWord]) -> (word: EndgameWord, people: [String], at: Double)? {
            let everyone = Set(places.map(\.userId))
            var best: (word: EndgameWord, people: [String], at: Double)?
            for word in words where word.cells.count >= 4 {
                var people: [String] = []
                for cell in word.cells {
                    if let who = owner(cell), !people.contains(who) { people.append(who) }
                }
                guard people.count >= 3, people.count < everyone.count else { continue }
                let at = word.cells.compactMap { c in places.first { $0.cell == c }?.at }.max() ?? 0
                if best == nil || people.count > best!.people.count { best = (word, people, at) }
            }
            return best
        }

        /// The minute with the most placements, three people or more in it.
        func rushHour() -> (cells: [Int], at: Double, people: Int)? {
            var best: (cells: [Int], at: Double, people: Int)?
            for (i, start) in places.enumerated() {
                let window = places[i...].prefix { $0.at - start.at < 60 }
                let people = Set(window.map(\.userId)).count
                guard people >= 3 else { continue }
                if best == nil || window.count > best!.cells.count {
                    best = (window.map(\.cell), window.last!.at, people)
                }
            }
            return best
        }
    }

    // MARK: - The wire's shape

    private static func title(
        _ kind: String, _ userIds: [String], _ at: Double, _ cells: [Int], name: String,
        line: String, args: [String: Any]
    ) -> [String: Any] {
        [
            "kind": kind, "userIds": userIds, "atSeconds": at, "cells": cells,
            "name": ["key": name, "args": [String: Any]()], "line": ["key": line, "args": args],
        ]
    }

    /// A count a line prints travels twice: as `count`, which picks the plural, and as `amount`.
    private static func counted(_ n: Int) -> [String: Any] {
        ["count": ["count": n], "amount": ["numeral": n]]
    }

    private static func clue(_ c: EndgameClue) -> [String: Any] {
        ["clue": ["number": c.number, "direction": c.direction.rawValue]]
    }
}
