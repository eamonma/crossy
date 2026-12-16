import CrossyParty
import CrossyProtocol
import Foundation

// follow.json's shapes to CrossyParty's types and back, for the vector reader. Reading is strict:
// every object must carry exactly the keys its shape names, so an unknown field in a vector is a
// read error, never ignored. Writing produces the JSON the vectors spell, `null` for nil, so a
// state or effect compares against the vector as plain JSON.

struct FollowRead {
    struct Failure: Error, CustomStringConvertible {
        let description: String
    }

    static func error(_ message: String) -> Failure { Failure(description: message) }

    /// The object, holding exactly `keys`, plus any of `optional`.
    static func object(
        _ value: Any, _ keys: Set<String>, _ context: String, optional: Set<String> = []
    ) throws -> [String: Any] {
        guard let object = value as? [String: Any] else {
            throw error("\(context): expected an object, found \(value)")
        }
        guard Set(object.keys).subtracting(optional) == keys else {
            throw error("\(context): expected keys \(keys.sorted()), found \(object.keys.sorted())")
        }
        return object
    }

    static func int(_ object: [String: Any], _ key: String, _ context: String) throws -> Int {
        guard let number = object[key] as? NSNumber, !isBool(number),
            let int = Int(exactly: number.doubleValue)
        else { throw error("\(context): \(key) must be an integer") }
        return int
    }

    static func intOrNull(_ object: [String: Any], _ key: String, _ context: String) throws -> Int? {
        object[key] is NSNull ? nil : try int(object, key, context)
    }

    static func bool(_ object: [String: Any], _ key: String, _ context: String) throws -> Bool {
        guard let number = object[key] as? NSNumber, isBool(number) else {
            throw error("\(context): \(key) must be a boolean")
        }
        return number.boolValue
    }

    static func string(_ object: [String: Any], _ key: String, _ context: String) throws -> String {
        guard let string = object[key] as? String else { throw error("\(context): \(key) must be a string") }
        return string
    }

    static func raw<T: RawRepresentable>(
        _ object: [String: Any], _ key: String, _ context: String
    ) throws -> T where T.RawValue == String {
        guard let value = T(rawValue: try string(object, key, context)) else {
            throw error("\(context): \(key) is not a \(T.self)")
        }
        return value
    }

    private static func isBool(_ number: NSNumber) -> Bool {
        CFGetTypeID(number) == CFBooleanGetTypeID()
    }

    static func config(_ value: Any, _ name: String) throws -> FollowConfig {
        let context = "\(name): config"
        let c = try object(value, ["self", "log", "reduceMotion"], context)
        let me: FollowSelf
        if let who = c["self"] as? [String: Any], who["kind"] as? String == "screen" {
            _ = try object(who, ["kind"], "\(context).self")
            me = .screen
        } else {
            let who = try object(c["self"] as Any, ["kind", "userId"], "\(context).self")
            guard who["kind"] as? String == "member" else { throw error("\(context).self: unknown kind") }
            me = .member(userId: try string(who, "userId", "\(context).self"))
        }
        var log: FollowLog?
        if !(c["log"] is NSNull) {
            let l = try object(c["log"] as Any, ["fp", "rows"], "\(context).log")
            guard let rows = l["rows"] as? [String] else { throw error("\(context).log.rows") }
            log = FollowLog(
                fp: try string(l, "fp", "\(context).log"),
                rows: try rows.map {
                    guard let kind = LogRowKind(rawValue: $0) else { throw error("\(context).log.rows: \($0)") }
                    return kind
                })
        }
        return FollowConfig(me: me, log: log, reduceMotion: try bool(c, "reduceMotion", context))
    }

    /// A shown word, when the object carries one: absent is none, never `null`.
    static func word(_ object: [String: Any], _ context: String) throws -> PlaybackWord? {
        guard let value = object["word"] else { return nil }
        let w = try self.object(value, ["dir", "num"], "\(context).word")
        return PlaybackWord(dir: try raw(w, "dir", "\(context).word"), num: try int(w, "num", "\(context).word"))
    }

    static func room(_ value: Any, _ context: String) throws -> RoomPlayback? {
        if value is NSNull { return nil }
        let r = try object(
            value, ["rev", "touchRev", "fp", "row", "state", "by"], context, optional: ["word"])
        return RoomPlayback(
            rev: try int(r, "rev", context), touchRev: try int(r, "touchRev", context),
            fp: try string(r, "fp", context), row: try int(r, "row", context),
            state: try raw(r, "state", context), by: try string(r, "by", context),
            word: try word(r, context))
    }

    static func state(_ value: Any, _ name: String) throws -> FollowState {
        let context = "\(name): state"
        let s = try object(
            value,
            [
                "mode", "screens", "lastRev", "room", "pending", "myTouchRev", "at", "holding",
                "paceLost", "dragging", "peek",
            ], context)
        guard let pending = s["pending"] as? [String] else { throw error("\(context).pending") }
        var peek: FollowPeek?
        if !(s["peek"] is NSNull) {
            let p = try object(s["peek"] as Any, ["moved"], "\(context).peek")
            peek = FollowPeek(moved: try bool(p, "moved", "\(context).peek"))
        }
        return FollowState(
            mode: try raw(s, "mode", context), screens: try int(s, "screens", context),
            lastRev: try int(s, "lastRev", context),
            room: try room(s["room"] as Any, "\(context).room"), pending: pending,
            myTouchRev: try intOrNull(s, "myTouchRev", context), at: try int(s, "at", context),
            holding: try intOrNull(s, "holding", context), paceLost: try bool(s, "paceLost", context),
            dragging: try bool(s, "dragging", context), peek: peek)
    }

    static func touch(_ value: Any, _ context: String) throws -> FollowTouch {
        guard let kind = (value as? [String: Any])?["kind"] as? String else {
            throw error("\(context): a touch needs a kind")
        }
        switch kind {
        case "press", "release":
            let t = try object(value, ["kind", "row", "state"], context)
            let row = try int(t, "row", context)
            let state: PlaybackState = try raw(t, "state", context)
            return kind == "press" ? .press(row: row, state: state) : .release(row: row, state: state)
        case "scrub":
            return .scrub(row: try int(try object(value, ["kind", "row"], context), "row", context))
        case "browse":
            return .browse(row: try int(try object(value, ["kind", "row"], context), "row", context))
        case "peekOpen":
            _ = try object(value, ["kind"], context)
            return .peekOpen
        case "peekClose":
            _ = try object(value, ["kind"], context)
            return .peekClose
        case "showWord":
            let t = try object(value, ["kind", "word"], context)
            guard let shown = try word(t, context) else { throw error("\(context): showWord needs a word") }
            return .showWord(shown)
        case "closeWord":
            _ = try object(value, ["kind"], context)
            return .closeWord
        default:
            throw error("\(context): unknown touch \(kind)")
        }
    }

    static func input(_ value: Any, _ name: String) throws -> FollowInput {
        guard let type = (value as? [String: Any])?["type"] as? String else {
            throw error("\(name): an input needs a type")
        }
        let context = "\(name): \(type) input"
        switch type {
        case "touch":
            let i = try object(value, ["type", "touch", "nonce"], context)
            return .touch(try touch(i["touch"] as Any, context), nonce: try string(i, "nonce", context))
        case "notice":
            let i = try object(value, ["type", "notice"], context)
            let n = try object(
                i["notice"] as Any,
                ["type", "rev", "touchRev", "fp", "row", "state", "by", "via", "nonce"], context,
                optional: ["word"])
            guard n["type"] as? String == "playback" else { throw error("\(context): not a playback") }
            return .notice(
                PlaybackNotice(
                    rev: try int(n, "rev", context), touchRev: try int(n, "touchRev", context),
                    fp: try string(n, "fp", context), row: try int(n, "row", context),
                    state: try raw(n, "state", context), by: try string(n, "by", context),
                    via: try raw(n, "via", context), nonce: try string(n, "nonce", context),
                    word: try word(n, context)))
        case "snapshot":
            let i = try object(value, ["type", "playback"], context)
            return .snapshot(try room(i["playback"] as Any, "\(context).playback"))
        case "reached":
            let i = try object(value, ["type", "row", "nonce"], context)
            return .reached(row: try int(i, "row", context), nonce: try string(i, "nonce", context))
        case "watching":
            return .watching(on: try bool(try object(value, ["type", "on"], context), "on", context))
        case "pill":
            if (value as? [String: Any])?["choice"] as? String == "back" {
                _ = try object(value, ["type", "choice"], context)
                return .pill(.back)
            }
            let i = try object(value, ["type", "choice", "row", "nonce"], context)
            guard i["choice"] as? String == "playFromHere" else { throw error("\(context): unknown choice") }
            return .pill(
                .playFromHere(row: try int(i, "row", context), nonce: try string(i, "nonce", context)))
        case "screens":
            return .screens(
                count: try int(try object(value, ["type", "count"], context), "count", context))
        case "echoLate":
            return .echoLate(
                nonce: try string(try object(value, ["type", "nonce"], context), "nonce", context))
        case "holdLapsed":
            return .holdLapsed(
                row: try int(try object(value, ["type", "row"], context), "row", context))
        default:
            throw error("\(name): unknown input type \(type)")
        }
    }
}

enum FollowWrite {
    static func word(_ word: PlaybackWord) -> Any {
        ["dir": word.dir.rawValue, "num": word.num] as [String: Any]
    }

    static func room(_ room: RoomPlayback?) -> Any {
        guard let room else { return NSNull() }
        var out: [String: Any] = [
            "rev": room.rev, "touchRev": room.touchRev, "fp": room.fp, "row": room.row,
            "state": room.state.rawValue, "by": room.by,
        ]
        if let shown = room.word { out["word"] = word(shown) }
        return out
    }

    static func state(_ s: FollowState) -> Any {
        [
            "mode": s.mode.rawValue, "screens": s.screens, "lastRev": s.lastRev,
            "room": room(s.room), "pending": s.pending,
            "myTouchRev": s.myTouchRev.map { $0 as Any } ?? NSNull(), "at": s.at,
            "holding": s.holding.map { $0 as Any } ?? NSNull(), "paceLost": s.paceLost,
            "dragging": s.dragging,
            "peek": s.peek.map { ["moved": $0.moved] as Any } ?? NSNull(),
        ] as [String: Any]
    }

    static func message(_ m: MovePlaybackMessage) -> Any {
        var out: [String: Any] = [
            "type": "movePlayback", "fp": m.fp, "row": m.row, "state": m.state.rawValue,
            "via": m.via.rawValue, "nonce": m.nonce,
        ]
        if case .cue(let cue) = m { out["since"] = cue.since }
        if case .touch(let touch) = m, let shown = touch.word { out["word"] = word(shown) }
        return out
    }

    static func effect(_ e: FollowEffect) -> Any {
        switch e {
        case .glideTo(let row, let then): ["glideTo": row, "then": then.rawValue] as [String: Any]
        case .stepTo(let row, let then): ["stepTo": row, "then": then.rawValue] as [String: Any]
        case .holdAtPick(let row): ["holdAtPick": row]
        case .releaseHold(let row): ["releaseHold": row]
        case .catchUpAfterFloor(let row): ["catchUpAfterFloor": row]
        case .showPill: ["showPill": true]
        case .hidePill: ["hidePill": true]
        case .nameMover(let userId): ["nameMover": userId]
        case .send(let m): ["send": message(m)]
        case .outOfDate(let value): ["outOfDate": value]
        case .showWord(let shown, let by): ["showWord": word(shown), "by": by] as [String: Any]
        case .hideWord: ["hideWord": true]
        case .wordShown(let shown, let by): ["wordShown": word(shown), "by": by] as [String: Any]
        case .wordCleared: ["wordCleared": true]
        }
    }
}
