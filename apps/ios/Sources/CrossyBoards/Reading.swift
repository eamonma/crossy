// What came over the wire, read as though anybody had written it. What cannot be read was never said, and a name
// nobody knows is passed over, so no part of a board can take the board with it.

import CrossyProtocol

public enum BoardReading {
    /// A strip to play, or nil where there is none: the puzzle then finishes as it does without one.
    public static func strip(_ value: SentJSON?) -> BoardStrip? {
        unlimited(value).flatMap { $0.over.isEmpty ? $0 : nil }
    }

    /// However much there is of it, for whoever makes one.
    static func unlimited(_ value: SentJSON?) -> BoardStrip? {
        guard let boards = value?["boards"]?.list, Double(boards.count) <= StripLimit.boards.most else { return nil }
        let things = things(value?["things"])
        return BoardStrip(things: things, boards: boards.enumerated().map { k, one in board(one, k, things) })
    }

    public static func drawing(_ value: SentJSON?) -> BoardDrawing? {
        unmeasured(value).flatMap { $0.fits ? $0 : nil }
    }

    /// The layers of `art`, a maker's pictures and drawings alike. One that nothing known draws is passed over.
    public static func layers(_ value: SentJSON?) -> [DressedLayer] {
        (value?.list ?? []).compactMap { one in
            guard let frame = frame(one["frame"]) else { return nil }
            let alt = words(one["alt"])
            let on = name(one["on"], BoardSquaresKept.self)
            let strength = share(one["strength"])
            if let hash = one["picture"]?.text, ArtLayer.isHash(hash) {
                return .picture(ArtLayer(picture: hash, alt: alt, frame: frame, on: on, strength: strength))
            }
            guard let drawing = drawing(one["drawing"]), let colors = colors(one["colors"]) else { return nil }
            return .drawn(
                DrawnLayer(
                    drawing: still(drawing), colors: colors, alt: alt, frame: frame, on: on, strength: strength))
        }
    }

    /// Only what never moves: a layer that said otherwise would say how the board will end.
    private static func still(_ drawing: BoardDrawing) -> BoardDrawing {
        func first(_ track: BoardTrack?) -> BoardTrack? { track.map { .one($0.first) } }
        func still(_ mark: BoardMark) -> BoardMark {
            var one = BoardMark(mark.ink)
            if case .marks(let marks) = mark.ink { one.ink = .marks(marks.map(still)) }
            (one.cut, one.at, one.inside) = (mark.cut, mark.at, mark.inside)
            (one.color, one.line, one.see) = (first(mark.color), first(mark.line), first(mark.see))
            return one
        }
        return BoardDrawing(box: drawing.box, paths: drawing.paths, marks: drawing.marks.map(still))
    }

    // MARK: - Values

    private static func name<Name: RawRepresentable<String>>(_ value: SentJSON?, _ names: Name.Type) -> Name? {
        value?.text.flatMap(Name.init(rawValue:))
    }
    private static func time(_ value: SentJSON?) -> Double? { value?.number.map { max(0, $0) } }
    private static func share(_ value: SentJSON?) -> Double? { value?.number.map { clamp($0) } }
    /// A whole number from 0.
    private static func count(_ value: SentJSON?) -> Int? {
        value?.number.flatMap { $0 >= 0 && $0 == $0.rounded() ? Int(exactly: $0) ?? .max : nil }
    }
    private static func numbers(_ value: SentJSON?) -> [Double]? {
        guard let list = value?.list else { return nil }
        let numbers = list.compactMap(\.number)
        return numbers.count == list.count ? numbers : nil
    }
    private static func part(_ value: SentJSON?) -> BoardPart? {
        guard let said = numbers(value), said.count == 2, said[0] <= said[1] else { return nil }
        return BoardPart(said[0], said[1])
    }

    private static let mostWords = 500
    private static func words(_ value: SentJSON?) -> String? {
        guard let text = value?.text?.unicodeScalars,
            let first = text.firstIndex(where: { !BoardPath.isSpace($0) }),
            let last = text.lastIndex(where: { !BoardPath.isSpace($0) })
        else { return nil }
        return String(String.UnicodeScalarView(text[first...last].prefix(mostWords)))
    }

    private static func frame(_ value: SentJSON?) -> ArtFrame? {
        guard let x = value?["x"]?.number, let y = value?["y"]?.number, let w = value?["w"]?.number,
            let h = value?["h"]?.number
        else { return nil }
        let frame = ArtFrame(x: x, y: y, w: w, h: h)
        return frame.isSound ? frame : nil
    }

    public static func isColor(_ text: String) -> Bool {
        let digits = text.utf8.dropFirst()
        return text.utf8.first == UInt8(ascii: "#") && digits.count == 6
            && digits.allSatisfy { (48...57).contains($0) || (65...70).contains($0) || (97...102).contains($0) }
    }
    private static func colors(_ value: SentJSON?) -> BoardColors? {
        func light(_ value: SentJSON?) -> [String]? {
            guard let list = value?.list, list.count <= DrawingLimit.colors else { return nil }
            let colors = list.compactMap(\.text).filter(isColor)
            return colors.count == list.count ? colors : nil
        }
        guard let day = light(value?["day"]), let night = light(value?["night"]), day.count == night.count
        else { return nil }
        return BoardColors(day: day, night: night)
    }

    // MARK: - A drawing

    private static func track(_ value: SentJSON?) -> BoardTrack? {
        if let one = value?.number { return .one(one) }
        guard let all = numbers(value), (1...DrawingLimit.values).contains(all.count) else { return nil }
        return .values(all)
    }

    private static func ink(_ raw: SentJSON, _ paths: Int, _ deep: Int) -> BoardMark.Ink? {
        if let path = count(raw["path"]), path < paths { return .path(path) }
        if let far = raw["glow"]?.number, far > 0 { return .glow(far) }
        let marks = deep < DrawingLimit.deep ? marks(raw["marks"], paths, deep + 1) : []
        return marks.isEmpty ? nil : .marks(marks)
    }

    private static func marks(_ value: SentJSON?, _ paths: Int, _ deep: Int) -> [BoardMark] {
        (value?.list ?? []).compactMap { raw in
            guard let ink = ink(raw, paths, deep) else { return nil }
            let at = raw["at"]?.list?.compactMap { one in
                numbers(one).flatMap { (2...5).contains($0.count) ? BoardPlace($0) : nil }
            }
            if at?.isEmpty == true { return nil }
            var mark = BoardMark(ink)
            mark.at = at
            if let color = track(raw["color"]) {
                let all = if case .values(let all) = color { all } else { [color.first] }
                if all.allSatisfy({ $0 >= 0 && $0 == $0.rounded() }) { mark.color = color }
            }
            mark.line = track(raw["line"])
            mark.cut = raw["cut"] == .bool(true)
            mark.see = track(raw["see"])
            mark.inside = count(raw["in"]).flatMap { $0 < paths ? $0 : nil }
            mark.x = track(raw["x"])
            mark.y = track(raw["y"])
            mark.turn = track(raw["turn"])
            mark.size = track(raw["size"])
            mark.when = part(raw["when"])
            mark.ease = name(raw["ease"], BoardEase.self)
            return mark
        }
    }

    private static func unmeasured(_ value: SentJSON?) -> BoardDrawing? {
        guard let box = numbers(value?["box"]), box.count == 4, box[2] > 0, box[3] > 0,
            let said = value?["marks"], said.list != nil
        else { return nil }
        let paths = (value?["paths"]?.list ?? []).map { one in
            one.text.flatMap(BoardPath.words).map(BoardPath.text) ?? ""
        }
        return BoardDrawing(
            box: BoardDrawing.Box(x: box[0], y: box[1], w: box[2], h: box[3]), paths: paths,
            marks: marks(said, paths.count, 1))
    }

    // MARK: - A strip

    private static func things(_ value: SentJSON?) -> [StripThing] {
        var known: Set<String> = []
        return (value?.list ?? []).compactMap { raw in
            guard let id = raw["id"]?.text, !id.isEmpty, !known.contains(id) else { return nil }
            let body: StripThing.Body
            if let hash = raw["picture"]?.text, ArtLayer.isHash(hash) {
                body = .picture(hash)
            } else if let drawing = unmeasured(raw["drawing"]) {
                body = .drawing(drawing)
            } else {
                return nil
            }
            known.insert(id)
            return StripThing(
                id: id, body: body, on: name(raw["on"], BoardSquaresKept.self),
                over: name(raw["over"], StripThing.Over.self), ms: time(raw["ms"]))
        }
    }

    private static func change(_ raw: SentJSON) -> StripThingChange {
        var change = StripThingChange()
        change.shown = share(raw["shown"])
        change.way = name(raw["way"], BoardWay.self)
        change.state = share(raw["state"])
        change.strength = share(raw["strength"])
        change.colors = colors(raw["colors"])
        change.frame = frame(raw["frame"])
        change.alt = words(raw["alt"])
        change.when = part(raw["when"])
        change.moves = part(raw["moves"])
        return change
    }

    private static func squares(_ value: SentJSON?, line: Bool = false) -> StripSquares? {
        guard let value, let list = value["cells"]?.list else { return nil }
        var known: Set<Int> = []
        return StripSquares(
            cells: list.compactMap(count).filter { known.insert($0).inserted }, way: name(value["way"], BoardWay.self),
            when: part(value["when"]), line: line ? words(value["line"]) : nil)
    }

    private static func board(_ raw: SentJSON, _ k: Int, _ things: [StripThing]) -> StripBoard {
        var board = StripBoard()
        if k > 0 { (board.ms, board.hold) = (time(raw["ms"]), time(raw["hold"])) }
        for thing in things {
            guard let said = raw["things"]?[thing.id], case .object = said else { continue }
            board.things[thing.id] = change(said)
        }
        if let to = share(raw["dark"]?["to"]) { board.dark = .init(to: to, when: part(raw["dark"]?["when"])) }
        board.gone = squares(raw["gone"])
        board.lit = squares(raw["lit"], line: true)
        return board
    }
}
