// A show as it came, read as though anybody had written it. What cannot be read was never said, and what has a name
// nobody knows is passed over. So no word, link or markup of a show's own comes through: what is left is words of this
// package, letters of answers, colors, paths and numbers.

import CrossyBoards
import CrossyProtocol

public enum StageReading {
    /// A show to play, or nil where there is none.
    public static func show(_ value: SentJSON?) -> StageShow? {
        guard let value, case .object = value else { return nil }
        let (props, names) = props(value["props"])
        let read = (value["events"]?.list ?? []).prefix(StageLimit.events).compactMap { event($0, names) }
            .inOrder(by: \.at)
        let ends = read.reduce(0) { max($0, $1.at + $1.takes) }
        let said = value["home"].flatMap { $0 == .null ? nil : $0 } ?? .number(ends + 0.5)
        let home = number(said, StageLimit.home) ?? StageLimit.home.lowerBound
        let show = StageShow(
            props: props, events: steady(read.filter { $0.at < home }), home: home,
            still: number(value["still"], 0...home) ?? home)
        return Written.bytes(show.json) <= StageLimit.bytes ? show : nil
    }

    // MARK: - Values

    /// To three places, which is a tenth of a pixel.
    private static func rounded(_ value: Double) -> Double {
        let whole = (value * 1000 + 0.5).rounded(.down) / 1000
        // A zero has no sign.
        return whole == 0 ? 0 : whole
    }
    private static func number(_ value: SentJSON?, _ bounds: ClosedRange<Double>) -> Double? {
        value?.number.map { rounded(clamp($0, bounds.lowerBound, bounds.upperBound)) }
    }

    private static let far = -50.0...50.0
    private static func place(_ x: SentJSON, _ y: SentJSON) -> StagePlace? {
        guard let x = number(x, far), let y = number(y, far) else { return nil }
        return StagePlace(x, y)
    }
    private static func place(_ value: SentJSON?) -> StagePlace? {
        guard let said = value?.list, said.count == 2 else { return nil }
        return place(said[0], said[1])
    }
    private static func torch(_ value: SentJSON?) -> StageEvent.Torch? {
        guard let said = value?.list, said.count >= 3, let at = place(said[0], said[1]),
            let wide = number(said[2], 0...50)
        else { return nil }
        return StageEvent.Torch(at: at, wide: wide)
    }
    private static func color(_ value: SentJSON?) -> String? {
        value?.text.flatMap { BoardReading.isColor($0) ? $0.lowercased() : nil }
    }

    // MARK: - Props

    private static func shape(_ raw: SentJSON) -> StageProp.Shape? {
        guard let words = raw["path"]?.text.flatMap(BoardPath.words), let color = color(raw["color"]) else {
            return nil
        }
        return StageProp.Shape(
            path: BoardPath.text(words, rounding: rounded), color: color, line: number(raw["line"], 0.01...5))
    }

    /// And what each was called by whoever wrote it, with what it is called from here on.
    private static func props(_ value: SentJSON?) -> ([StageProp], [String: String]) {
        var props: [StageProp] = []
        var names: [String: String] = [:]
        for raw in (value?.list ?? []).prefix(StageLimit.props) {
            guard let id = raw["id"]?.text, names[id] == nil, StageName.of(id) == nil else { continue }
            let shapes = (raw["shapes"]?.list ?? []).prefix(StageLimit.shapes).compactMap(shape)
            guard !shapes.isEmpty else { continue }
            let name = StageName.prop(props.count)
            names[id] = name
            props.append(StageProp(id: name, at: place(raw["at"]) ?? StagePlace(0, 0), shapes: shapes))
        }
        return (props, names)
    }

    // MARK: - Events

    /// Lists in a list, four deep.
    private static func flat(_ list: [SentJSON], _ deep: Int = 4) -> [SentJSON] {
        list.flatMap { one in
            guard deep > 0, let inner = one.list else { return [one] }
            return flat(inner, deep - 1)
        }
    }

    private static func event(_ raw: SentJSON, _ names: [String: String]) -> StageEvent? {
        guard let at = number(raw["at"], 0...99) else { return nil }
        func known(_ name: SentJSON?) -> String? { name?.text.flatMap { names[$0] ?? StageName.of($0) } }
        func target(_ value: SentJSON?) -> StageEvent.Target? {
            value?.list == nil ? known(value).map { .actor($0) } : place(value).map { .place($0) }
        }

        var event = StageEvent(at: at, takes: 0)
        event.to = place(raw["to"])
        event.by = place(raw["by"])
        event.hop = number(raw["hop"], 0...20)
        event.turn = number(raw["turn"], -3600...3600)
        event.swing = number(raw["swing"], -3600...3600)
        event.size = number(raw["size"], 0...20)
        event.see = number(raw["see"], 0...1)
        event.shake = number(raw["shake"], 0...2)
        event.glow = number(raw["glow"], 0...1)
        event.color = color(raw["color"])
        event.eyes = number(raw["eyes"], 0...1.5)
        event.look = target(raw["look"])
        event.paper = number(raw["paper"], 0...1)
        let (swings, shakes) = (event.swing != nil, event.shake != nil)
        event.who = flat(raw["who"]?.list ?? [raw["who"] ?? .null]).prefix(StageLimit.names).compactMap(known)
        let isOfSomebody = !event.who.isEmpty && event.says
        if isOfSomebody {
            event.row = event.to == nil ? nil : number(raw["row"], far)
            event.pivot = swings ? target(raw["pivot"]) : nil
            event.each = number(raw["each"], 0...2)
        } else {
            event = StageEvent(at: at, takes: 0)
        }

        event.dark = number(raw["dark"], 0...1)
        event.torch = torch(raw["torch"])
        event.sound = raw["sound"]?.text.flatMap(StageSound.init(rawValue:))
        guard isOfSomebody || event.dark != nil || event.torch != nil || event.sound != nil else { return nil }
        if event.sound != nil { event.note = number(raw["note"], 24...108).map { Int(($0 + 0.5).rounded(.down)) } }
        if isOfSomebody || event.torch != nil { event.ease = raw["ease"]?.text.flatMap(StageEase.init(rawValue:)) }
        let usually = event.dark != nil || event.torch != nil || swings ? 0.5 : shakes ? 0.4 : 0
        event.takes = number(raw["for"], 0...15) ?? usually
        return event
    }

    /// The lights never flash, whoever asked for it.
    private static func steady(_ events: [StageEvent]) -> [StageEvent] {
        var last = -Double.infinity
        return events.compactMap { event in
            guard event.dark != nil else { return event }
            var event = event
            if event.at - last > StageLimit.lightsApart - 1e-6 {
                last = event.at
                event.takes = max(event.takes, StageLimit.lightsLeast)
                return event
            }
            event.dark = nil
            return !event.who.isEmpty || event.torch != nil || event.sound != nil ? event : nil
        }
    }
}

extension StageEvent {
    /// Whether it says anything of somebody. Without that nobody is meant.
    fileprivate var says: Bool {
        to != nil || by != nil || hop != nil || turn != nil || swing != nil || size != nil || see != nil
            || shake != nil || glow != nil || color != nil || eyes != nil || look != nil || paper != nil
    }
}

extension Sequence {
    /// The first of two that are equal stays the first.
    func inOrder(by key: (Element) -> Double) -> [Element] {
        enumerated().sorted { a, b in
            let (x, y) = (key(a.element), key(b.element))
            return x == y ? a.offset < b.offset : x < y
        }.map(\.element)
    }
}

// MARK: - As JSON again, for how large it is, and for tests

extension StagePlace {
    var json: SentJSON { Written.list([x, y]) }
}
extension StageEvent.Target {
    fileprivate var json: SentJSON {
        switch self {
        case .place(let place): place.json
        case .actor(let name): .string(name)
        }
    }
}
extension StageEvent {
    fileprivate var json: SentJSON {
        func number(_ value: Double?) -> SentJSON? { value.map { .number($0) } }
        return Written.object([
            ("at", .number(at)), ("for", .number(takes)),
            ("who", who.isEmpty ? nil : .array(who.map { .string($0) })), ("to", to?.json), ("row", number(row)),
            ("by", by?.json), ("hop", number(hop)), ("turn", number(turn)), ("swing", number(swing)),
            ("pivot", pivot?.json), ("size", number(size)), ("see", number(see)), ("shake", number(shake)),
            ("glow", number(glow)), ("color", color.map { .string($0) }), ("eyes", number(eyes)),
            ("look", look?.json), ("paper", number(paper)), ("each", number(each)),
            ("ease", ease.map { .string($0.rawValue) }), ("dark", number(dark)),
            ("torch", torch.map { Written.list([$0.at.x, $0.at.y, $0.wide]) }),
            ("sound", sound.map { .string($0.rawValue) }), ("note", note.map { .number(Double($0)) }),
        ])
    }
}
extension StageShow {
    var json: SentJSON {
        let props = props.map { prop in
            Written.object([
                ("id", .string(prop.id)), ("at", prop.at.json),
                (
                    "shapes",
                    .array(
                        prop.shapes.map {
                            Written.object([
                                ("path", .string($0.path)), ("color", .string($0.color)),
                                ("line", $0.line.map { .number($0) }),
                            ])
                        })
                ),
            ])
        }
        return Written.object([
            ("props", .array(props)), ("events", .array(events.map(\.json))), ("home", .number(home)),
            ("still", .number(still)),
        ])
    }
}
