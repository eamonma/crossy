#if DEBUG
// PROTOTYPE, debug builds only. The wire's `titles` body (ENDGAME.md section 7.2, version 2)
// read into TitlesProto values: `{ reveal: [{ kind, userIds, atSeconds, cells, name, line }] }`,
// each name and line as the shipping `EndgameSentence`. A device reads titles as it reads picks: a
// title this build cannot read, or whose key, value type or argument it does not know, is dropped
// and the rest stand, in the order sent.

import CrossyDesign
import CrossyProtocol
import Foundation

enum TitlesProtoWire {
    /// The body, or nil when it carries no reveal.
    static func read(_ data: Data) -> TitlesProto.Titles? {
        guard let any = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
        else { return nil }
        return read(json(any))
    }

    /// `says` is whether this build can say a name or a line; the catalog's, by default.
    static func read(
        _ body: EndgameJSON?, says: (EndgameSentence) -> Bool = { TitlesProtoWords.say($0) != nil }
    ) -> TitlesProto.Titles? {
        guard case .object(let b)? = body, case .array(let raw)? = b["reveal"] else { return nil }
        let reveal = raw.compactMap { raw -> TitlesProto.Title? in
            guard case .object(let t) = raw, case .string(let kind)? = t["kind"],
                case .array(let ids)? = t["userIds"], let at = seconds(t["atSeconds"]),
                let cells = cells(t["cells"]), let name = sentence(t["name"]),
                let line = sentence(t["line"]), says(name), says(line)
            else { return nil }
            let users = ids.compactMap { id -> String? in
                if case .string(let u) = id { return u } else { return nil }
            }
            guard users.count == ids.count else { return nil }
            return TitlesProto.Title(
                kind: kind, userIds: users, atSeconds: at, cells: cells, name: name, line: line)
        }
        return TitlesProto.Titles(reveal: reveal)
    }

    // MARK: - Reading

    private static func sentence(_ json: EndgameJSON?) -> EndgameSentence? {
        guard case .object(let s)? = json, case .string(let key)? = s["key"],
            case .object(let args)? = s["args"]
        else { return nil }
        return EndgameSentence(key: key, args: args)
    }

    private static func seconds(_ json: EndgameJSON?) -> Double? {
        guard case .number(let n)? = json, n.isFinite, n >= 0 else { return nil }
        return n
    }

    private static func cells(_ json: EndgameJSON?) -> [Int]? {
        guard case .array(let raw)? = json else { return nil }
        var out: [Int] = []
        for v in raw {
            guard case .number(let n) = v, n >= 0, n == n.rounded(), n < 1e7 else { return nil }
            out.append(Int(n))
        }
        return out
    }

    /// A JSONSerialization value as EndgameJSON. A boolean is never a number.
    static func json(_ any: Any) -> EndgameJSON {
        switch any {
        case let s as String: return .string(s)
        case let n as NSNumber:
            if CFGetTypeID(n) == CFBooleanGetTypeID() { return .bool(n.boolValue) }
            return .number(n.doubleValue)
        case let a as [Any]: return .array(a.map(json))
        case let o as [String: Any]: return .object(o.mapValues(json))
        default: return .null
        }
    }
}

// MARK: - The rooms

/// The web prototype's sample rooms (apps/web/src/demo/titles/rooms.json): the titles voice
/// sheet's seeded simulations, each with the same hand-written version 2 reveal, beside what a
/// device holds. See TitlesProtoFixtureData.swift.
enum TitlesProtoFixtures {
    static let rooms: [TitlesProto.Room] = {
        guard
            let any = try? JSONSerialization.jsonObject(with: Data(TitlesProtoFixtureData.json.utf8)),
            let list = any as? [[String: Any]]
        else { return [] }
        return list.compactMap(room)
    }()

    static func room(_ key: String) -> TitlesProto.Room? { rooms.first { $0.key == key } }

    private static let roster: [String: IdentityColor] = [
        "violet": IdentityRoster.violet, "poppy": IdentityRoster.poppy, "teal": IdentityRoster.teal,
        "magenta": IdentityRoster.magenta, "ochre": IdentityRoster.ochre,
        "cobalt": IdentityRoster.cobalt, "moss": IdentityRoster.moss, "rust": IdentityRoster.rust,
        "plum": IdentityRoster.plum,
    ]

    private static func room(_ d: [String: Any]) -> TitlesProto.Room? {
        guard let key = d["key"] as? String, let label = d["label"] as? String,
            let rows = d["rows"] as? Int, let cols = d["cols"] as? Int,
            let letters = d["letters"] as? String, let rawWords = d["words"] as? [[String: Any]],
            let rawPeople = d["people"] as? [[String: Any]], let owners = d["owners"] as? [Int],
            let filled = d["filled"] as? [Double],
            let finish = (d["finishSeconds"] as? NSNumber)?.doubleValue, let body = d["titles"],
            let titles = TitlesProtoWire.read(TitlesProtoWire.json(body))
        else { return nil }
        let words = rawWords.compactMap { w -> TitlesProto.Word? in
            guard let n = w["number"] as? Int, let raw = w["direction"] as? String,
                let dir = Direction(rawValue: raw), let cells = w["cells"] as? [Int]
            else { return nil }
            return TitlesProto.Word(clue: EndgameClue(number: n, direction: dir), cells: cells)
        }
        let people = rawPeople.compactMap { p -> TitlesProto.Person? in
            guard let id = p["userId"] as? String, let name = p["name"] as? String,
                let color = (p["color"] as? String).flatMap({ roster[$0] })
            else { return nil }
            return TitlesProto.Person(userId: id, name: name, color: color)
        }
        return TitlesProto.Room(
            key: key, label: label, rows: rows, cols: cols,
            letters: letters.map { $0 == "#" ? nil : $0 }, words: words, people: people,
            owners: owners, filled: filled, finishSeconds: finish, titles: titles)
    }
}
#endif
