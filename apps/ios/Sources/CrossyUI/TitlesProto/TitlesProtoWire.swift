#if DEBUG
// PROTOTYPE, debug builds only. The wire's `titles` body (ENDGAME.md section 7.2) read into
// TitlesProto values, each name and detail as the shipping `EndgameSentence`. A title this build
// cannot read is dropped and the rest stand, as a pick is.

import CrossyDesign
import CrossyProtocol
import Foundation

enum TitlesProtoWire {
    /// The body, or nil when it carries no list of credits.
    static func read(_ data: Data) -> TitlesProto.Titles? {
        guard let any = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
        else { return nil }
        return read(json(any))
    }

    static func read(_ body: EndgameJSON?) -> TitlesProto.Titles? {
        guard case .object(let b)? = body, case .array(let rawCredits)? = b["credits"] else {
            return nil
        }
        let credits = rawCredits.compactMap { raw -> TitlesProto.Credit? in
            guard case .object(let c) = raw, case .string(let user)? = c["userId"],
                case .string(let kind)? = c["kind"], let at = seconds(c["atSeconds"]),
                let cells = cells(c["cells"]), let name = sentence(c["name"]),
                let detail = sentence(c["detail"])
            else { return nil }
            return TitlesProto.Credit(
                userId: user, kind: kind, atSeconds: at, cells: cells, name: name, detail: detail)
        }
        var shared: [TitlesProto.Shared] = []
        if case .array(let raw)? = b["shared"] {
            shared = raw.compactMap { raw in
                guard case .object(let s) = raw, case .string(let kind)? = s["kind"],
                    case .array(let ids)? = s["userIds"], let at = seconds(s["atSeconds"]),
                    let cells = cells(s["cells"]), let name = sentence(s["name"]),
                    let detail = sentence(s["detail"])
                else { return nil }
                let users = ids.compactMap { id -> String? in
                    if case .string(let u) = id { return u } else { return nil }
                }
                guard users.count == ids.count, users.count >= 2 else { return nil }
                return TitlesProto.Shared(
                    kind: kind, userIds: users, atSeconds: at, cells: cells, name: name,
                    detail: detail)
            }
        }
        var bows: [String] = []
        if case .array(let raw)? = b["bows"] {
            bows = raw.compactMap { if case .string(let u) = $0 { return u } else { return nil } }
        }
        var room: TitlesProto.RoomTitle?
        if case .object(let r)? = b["room"], case .string(let kind)? = r["kind"],
            let at = seconds(r["atSeconds"]), let cells = cells(r["cells"]),
            let name = sentence(r["name"]), let detail = sentence(r["detail"])
        {
            room = TitlesProto.RoomTitle(
                kind: kind, atSeconds: at, cells: cells, name: name, detail: detail)
        }
        return TitlesProto.Titles(credits: credits, shared: shared, bows: bows, room: room)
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

/// The realistic rooms of the titles voice sheet (seeded simulations shaped like real group
/// dailies), run through the titles engine as built (packages/endgame `titles` and `titlesBody`),
/// with what a device holds beside them. Generated; see TitlesProtoFixtureData.swift.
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
