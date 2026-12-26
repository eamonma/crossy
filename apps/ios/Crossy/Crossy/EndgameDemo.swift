//
//  EndgameDemo.swift
//  Crossy
//
//  The endgame inside the real room, offline (ROADMAP 18.5): DemoRoom opens one of the endgame
//  lab's synthetic rooms as a finished room, and its two reads answer from the fixture as the
//  server's JSON would, so the whole composition (the room's bar, the solve board, the swap to
//  the stage, the bay in the keyboard's space) is judgeable with no backend.
//
//    -demoEndgame seven        open the room finished (an old room: no bloom)
//    -demoEndgame seven -i2dComplete
//                              one square left; the room finishes live, the bloom plays on
//                              the uncovered board, then the endgame takes it
//    -endgame.optOut YES       the escape hatch, as endgame=0 would store it: the finished
//                              board with the clue list, no endgame
//    -demoEndgameAnswer later  the keystrokes answer 403 (a later joiner: the list)
//    -demoEndgameAnswer none   neither route answers (the finished board at rest)
//    -demoEndgame five         the titles reveal's five-person daily; with -i2dComplete it
//                              plays after the live finish, with -demoParty tv the phone stays
//                              quiet for a TV, with -demoParty none it is the phone's own stage
//    -demoEndgameTitles none   the room as one stored before titles: no reveal
//    -endgameTitlesAt 12.5     hold the reveal's clock at 12.5 s (stills)
//    -demoEndgameScript word:40@8,react:2@9
//                              the endgame's intents on a timer, in the lab's -endgameScript
//                              grammar (EndgameCommand.scripted): open a word, hold the
//                              reaction key in the glass (react, react:<slot>) or over a
//                              square at rest (press:<cell>, press:<cell>:<slot>); and the
//                              room's own: clues (the bar's clue list), share (the Share… row)
//
//  Evidence only: fixture data, never a wire payload from anywhere.
//

import CrossyProtocol
import CrossyStore
import CrossyUI
import Foundation

extension DemoFixture {
    /// The `-demoEndgame` room, when one is named.
    static func requestedEndgameRoom(_ arguments: [String]) -> EndgameFixture? {
        guard let index = arguments.firstIndex(of: "-demoEndgame"),
            arguments.indices.contains(index + 1)
        else { return nil }
        return EndgameFixtures.room(arguments[index + 1])
    }

    /// The room as the welcome holds it: finished, or one square short when `live`.
    static func endgame(_ fixture: EndgameFixture, live: Bool)
        -> (puzzle: GridPuzzle, clues: ClueBook, welcome: WelcomeMessage)
    {
        let lastCell = fixture.keystrokes.events.last?.cell
        let byCell = Dictionary(
            fixture.keystrokes.events.map { ($0.cell, $0.userId) }, uniquingKeysWith: { $1 })
        let cells: [CrossyProtocol.Cell] = (0..<fixture.puzzle.cellCount).map { cell in
            guard let letter = fixture.letters[cell], !(live && cell == lastCell) else {
                return Cell(v: nil, by: nil)
            }
            return Cell(v: letter, by: byCell[cell])
        }
        let across = fixture.words.filter { $0.clue.direction == .across }
        let down = fixture.words.filter { $0.clue.direction == .down }
        func entries(_ words: [EndgameWord], _ isAcross: Bool) -> [ClueEntry] {
            words.map {
                ClueEntry(number: $0.clue.number, text: $0.text ?? "", cells: $0.cells, isAcross: isAcross)
            }
        }
        // The room's wall span, as its timestamps hold it, and the stats the server freezes at
        // completion (PROTOCOL.md section 4): the wall span, and the solve clock's active time
        // with every sitting gap collapsed (D29), rounded as the session rounds them.
        let wall = fixture.wallSeconds
        let stats = Stats(
            solveTimeSeconds: Int(wall.rounded()),
            totalEvents: fixture.keystrokes.events.count,
            participantCount: Set(fixture.keystrokes.events.map(\.userId)).count,
            activeSolveSeconds: Int(fixture.keystrokes.durationSeconds.rounded()),
            sittingCount: fixture.sittingCount)
        let welcome = WelcomeMessage(
            protocolVersion: 1,
            selfIdentity: WelcomeMessage.SelfIdentity(
                userId: fixture.members.first?.userId ?? "you", role: .host),
            board: Board(
                seq: cells.filter { $0.v != nil }.count,
                status: live ? .ongoing : .completed,
                firstFillAt: Date(timeIntervalSinceNow: -wall - 60).ISO8601Format(),
                completedAt: live ? nil : Date(timeIntervalSinceNow: -60).ISO8601Format(),
                abandonedAt: nil,
                cells: cells,
                participants: fixture.members.enumerated().map { i, m in
                    Participant(
                        userId: m.userId, displayName: m.name, avatarUrl: nil, color: m.wireColor,
                        role: i == 0 ? .host : .solver, connected: i < 3)
                },
                cursors: [],
                recentCommandIds: [],
                stats: live ? nil : stats))
        return (fixture.puzzle, ClueBook(across: entries(across, true), down: entries(down, false)), welcome)
    }

    /// The two reads, answering from the fixture as the server's JSON would.
    static func endgameSource(_ fixture: EndgameFixture, answer: String?) -> EndgameSource {
        let keystrokes = keystrokesJSON(fixture.keystrokes)
        // -demoEndgameTitles none: the room as one stored before titles.
        let untitled = ProcessInfo.processInfo.arguments.contains("-demoEndgameTitles")
        let picks = picksJSON(fixture.picks, titles: untitled ? [] : fixture.titles, people: fixture.personalities)
        return EndgameSource(
            keystrokes: {
                try? await Task.sleep(for: .milliseconds(250))
                switch answer {
                case "later": return .forbidden
                case "none": return .failed
                default: return .ok(keystrokes)
                }
            },
            picks: {
                try? await Task.sleep(for: .milliseconds(200))
                return answer == "none" ? .failed : .ok(picks)
            })
    }

    private static func keystrokesJSON(_ k: EndgameKeystrokes) -> Data {
        let body: [String: Any] = [
            "durationSeconds": k.durationSeconds,
            "events": k.events.map { e -> [String: Any] in
                [
                    "cell": e.cell, "userId": e.userId, "value": e.value ?? NSNull(),
                    "atSeconds": e.atSeconds, "correct": e.correct, "first": e.first,
                ]
            },
            "rows": k.rows.map { r -> [String: Any] in
                [
                    "event": r.event,
                    "clues": r.clues.map { ["number": $0.number, "direction": $0.direction.rawValue] },
                ]
            },
        ]
        return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
    }

    private static func picksJSON(
        _ picks: [EndgamePick], titles: [EndgameTitle], people: [EndgamePersonality]
    ) -> Data {
        func value(_ json: EndgameJSON) -> Any {
            switch json {
            case .string(let s): return s
            case .number(let n): return n
            case .bool(let b): return b
            case .null: return NSNull()
            case .array(let a): return a.map(value)
            case .object(let o): return o.mapValues(value)
            }
        }
        func sentence(_ s: EndgameSentence) -> [String: Any] {
            ["key": s.key, "args": s.args.mapValues(value)]
        }
        var body: [String: Any] = [
            "pickerVersion": 0,
            "picks": picks.map { p -> [String: Any] in
                [
                    "slot": p.slot, "kind": p.kind, "atSeconds": p.atSeconds,
                    "playFromSeconds": p.playFromSeconds, "cells": p.cells,
                    "sentences": p.sentences.map(sentence),
                ]
            },
        ]
        body["personalities"] = people.map { p -> [String: Any] in
            ["userId": p.userId, "kind": p.kind, "name": sentence(p.name), "line": sentence(p.line)]
        }
        if !titles.isEmpty {
            body["titles"] = [
                "reveal": titles.map { t -> [String: Any] in
                    [
                        "kind": t.kind, "userIds": t.userIds, "atSeconds": t.atSeconds,
                        "cells": t.cells, "name": sentence(t.name), "line": sentence(t.line),
                    ]
                }
            ]
        }
        return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
    }
}
