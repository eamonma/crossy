// What everyone was like in the synthetic rooms (EndgameFixtures.swift), as the picks route would
// carry it, so the sentence can be looked at in the demo room and the lab with no backend.
//
// Everything here is fixture, never product. The server's rules (packages/endgame,
// design/post-game/PERSONALITIES.md) are not these: this gives the kinds out in turn, with counts read
// off the simulated log where a line has one.

import CrossyProtocol

enum PersonalityFixtures {
    static func people(for room: EndgameFixture) -> [EndgamePersonality] {
        var placed: [(userId: String, count: Int)] = []
        for e in room.keystrokes.events where e.first {
            if let i = placed.firstIndex(where: { $0.userId == e.userId }) {
                placed[i].count += 1
            } else {
                placed.append((e.userId, 1))
            }
        }
        guard placed.count > 1 else { return [] }
        return placed.enumerated().map { i, person in
            let n = person.count
            let answers = max(3, n / 2)
            switch i % 5 {
            case 0: return said(person.userId, "meddler", "meddler", counted(answers))
            case 1: return said(person.userId, "metronome", "metronome", counted(max(1, n / 12)))
            case 2:
                return said(
                    person.userId, "homebody", "homebody",
                    ["part": .object(["number": .number(Double(n - n / 3))]), "count": tagged("count", n)])
            case 3:
                return said(
                    person.userId, "late-bloomer", "lateBloomer",
                    ["part": .object(["number": .number(Double(n - n / 4))]), "count": tagged("count", n)])
            default: return said(person.userId, "all-rounder", "allRounder", counted(answers))
            }
        }
    }

    private static func said(
        _ userId: String, _ kind: String, _ key: String, _ args: [String: EndgameJSON]
    ) -> EndgamePersonality {
        EndgamePersonality(
            userId: userId, kind: kind, name: EndgameSentence(key: "\(key).name", args: [:]),
            line: EndgameSentence(key: "\(key).line", args: args))
    }

    private static func tagged(_ tag: String, _ n: Int) -> EndgameJSON { .object([tag: .number(Double(n))]) }

    private static func counted(_ n: Int) -> [String: EndgameJSON] {
        ["count": tagged("count", n), "amount": tagged("numeral", n)]
    }
}
