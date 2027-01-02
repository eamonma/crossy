// What a person has written on the page outside the board: rings round clues, and notes in the white. Each is kept beside
// the clue it was drawn by, so that it goes with the clue when the iPad turns. Pure; PageShelf keeps them.

import CoreGraphics
import CrossyPen
import Foundation

struct PageMark: Equatable, Identifiable, Sendable {
    /// What of its clue a note stands by: the end of the last line, the right of all of them, or the corner.
    enum Side: String, Codable, Sendable { case end, side, corner }

    enum Place: Equatable, Sendable {
        /// Round a clue as it was printed then, from that print's corner. `isLarge` is the clue set large.
        case ring(clue: String, isLarge: Bool, around: CGSize)
        case note(clue: String, isLarge: Bool, at: Side)
        /// Under the board, from its lower corner.
        case board
    }

    let id: UUID
    var place: Place
    /// In points, from where its place has it.
    var strokes: [PenStroke]
    /// The page a note was last written on (PageNow.setting). There it is exactly where its writer put it, whatever is under
    /// it, and on any other it is kept off the print.
    var home: String?

    init(id: UUID = UUID(), _ place: Place, _ strokes: [PenStroke], home: String? = nil) {
        (self.id, self.place, self.strokes, self.home) = (id, place, strokes, home)
    }

    var ringed: String? { if case .ring(let clue, _, _) = place { clue } else { nil } }
    var isNote: Bool { ringed == nil }
}

struct PageMarks: Equatable, Sendable {
    enum Event: Equatable {
        case ring(PageMark.ID, clue: String)
        case note
        /// These went, as they were drawn, or nothing was under it.
        case rubbedOut([PageMark.ID: [PenStroke]])
    }

    /// A mark as it is drawn on a page.
    struct Placed: Equatable {
        /// In the window's points.
        let strokes: [PenStroke]
        /// A note's own points to the window's: so much smaller, and from here.
        var scale: CGFloat = 1
        var corner = CGPoint.zero
        /// The name of its clue, printed before a note that had to go somewhere else.
        var tag: Tag?

        struct Tag: Equatable {
            let text: String
            let place: CGRect
        }
        var frame: CGRect { tag.map { strokes.frame.union($0.place) } ?? strokes.frame }
    }

    private(set) var all: [PageMark]
    /// The last line of a note, which the next may belong to, or make a ring with.
    private var last: (note: PageMark.ID, stroke: PenStroke)?

    init(_ all: [PageMark] = []) { self.all = all }

    static func == (a: Self, b: Self) -> Bool { a.all == b.all }

    /// A square of the board, in points, as far as the size of a hand goes: what is measured in squares there is measured
    /// in these here.
    static let unit: Double = 36
    /// A line begun this soon after another may be more of the same.
    private static let soon = 1.6
    private static let near: CGFloat = 30
    /// From a letter to the next of its word.
    private static let nextLetter: CGFloat = 18
    /// A note this near a clue is about the clue.
    private static let beside: CGFloat = 24

    mutating func add(_ kept: [PageMark]) {
        let have = Set(all.map(\.id))
        all = kept.filter { !have.contains($0.id) } + all
    }

    // MARK: - Writing

    /// A whole line, in the window's points.
    mutating func take(_ stroke: PenStroke, on page: PageNow) -> Event {
        if PenGrid.isScribble(stroke.moved(by: 0, 0, scale: 1 / Self.unit)) {
            last = nil
            return .rubbedOut(rubOut([stroke].frame, on: page))
        }
        if let ring = ring([stroke], on: page) { return ring }
        if let last, stroke.began - last.stroke.ended < Self.soon,
            let ring = ring([last.stroke, stroke], on: page, halfIn: last.note)
        {
            return ring
        }
        keep(stroke, on: page)
        return .note
    }

    private mutating func ring(_ strokes: [PenStroke], on page: PageNow, halfIn note: PageMark.ID? = nil) -> Event? {
        var prints = Dictionary(
            page.items.compactMap { item in item.clue.map { ($0.id, item) } }, uniquingKeysWith: { first, _ in first })
        var isLarge = false
        if let head = page.head, head.frame.insetBy(dx: -24, dy: -14).intersects(strokes.frame) {
            (prints, isLarge) = ([head.id: head], true)
        }
        // An ask is about one clue, and a ring round two is about the first.
        guard let clue = PageRing.around(strokes, prints.mapValues(\.print)).first, let item = prints[clue] else {
            return nil
        }
        if let note, let at = all.firstIndex(where: { $0.id == note }) {
            all[at].strokes.removeLast()
            if all[at].strokes.isEmpty { all.remove(at: at) }
        }
        last = nil
        all.removeAll { $0.ringed == clue }
        let around = item.print.all
        let mark = PageMark(
            .ring(clue: clue, isLarge: isLarge, around: around.size), strokes.moved(by: -around.minX, -around.minY))
        all.append(mark)
        return .ring(mark.id, clue: clue)
    }

    private mutating func keep(_ stroke: PenStroke, on page: PageNow) {
        let box = [stroke].frame
        let places = places(on: page)
        if let at = word(with: box, began: stroke.began, places), let now = places[all[at].id] {
            if all[at].home != page.setting { settle(at, now, on: page) }
            let corner = Self.origin(all[at].place, on: page) ?? .zero
            all[at].strokes.append(stroke.moved(by: -corner.x, -corner.y))
            last = (all[at].id, stroke)
            return
        }
        let place = Self.place(of: box, on: page)
        let corner = Self.origin(place, on: page) ?? .zero
        let mark = PageMark(place, [stroke.moved(by: -corner.x, -corner.y)], home: page.setting)
        all.append(mark)
        last = (mark.id, stroke)
    }

    /// A note that is written on again is at home where it is now.
    private mutating func settle(_ at: Int, _ now: Placed, on page: PageNow) {
        if case .note(let clue, let isLarge, _) = all[at].place { all[at].place = .note(clue: clue, isLarge: isLarge, at: .corner) }
        let corner = Self.origin(all[at].place, on: page) ?? .zero
        all[at].strokes = now.strokes.moved(by: -corner.x, -corner.y)
        all[at].home = page.setting
    }

    /// The note a line is more of: the one just written, or a word the line goes on with, however long after.
    private func word(with box: CGRect, began: Double, _ places: [PageMark.ID: Placed]) -> Int? {
        let box = box.insetBy(dx: -1, dy: -1)
        if let last, began - last.stroke.ended < Self.soon,
            [last.stroke].frame.insetBy(dx: -Self.near, dy: -Self.near).intersects(box)
        {
            return all.firstIndex { $0.id == last.note }
        }
        return all.lastIndex { mark in
            guard mark.isNote, let word = places[mark.id]?.strokes.frame.insetBy(dx: -1, dy: -1) else { return false }
            let level = min(word.maxY, box.maxY) - max(word.minY, box.minY)
            let across = max(word.minX, box.minX) - min(word.maxX, box.maxX)
            return level > 0.5 * min(word.height, box.height) && across < Self.nextLetter
        }
    }

    private static func place(of box: CGRect, on page: PageNow) -> PageMark.Place {
        let middle = CGPoint(x: box.midX, y: box.midY)
        func far(_ rect: CGRect) -> CGFloat {
            // What is written by a clue is written after it: print that is ahead of a line is another clue's.
            let (before, after) = (rect.minX - box.maxX, box.minX - rect.maxX)
            return hypot(max(before * 3, 0, after), max(rect.minY - middle.y, 0, middle.y - rect.maxY))
        }
        func far(_ item: PageType.Item) -> CGFloat {
            let print = ([item.print.number] + item.words).map(far).min() ?? .infinity
            return item.frame.contains(middle) ? min(print, beside) / 2 : print
        }
        let clues = page.items.filter { $0.clue != nil } + (page.head.map { [$0] } ?? [])
        guard let item = clues.min(by: { far($0) < far($1) }), far(item) < beside,
            let clue = item.clue, let end = item.words.last
        else { return .board }
        let words = item.print.words
        let side: PageMark.Side =
            box.minX > words.maxX - 4 ? .side : box.minX > end.maxX - 4 && middle.y > end.minY ? .end : .corner
        return .note(clue: clue.id, isLarge: item == page.head, at: side)
    }

    // MARK: - Rubbing out

    private mutating func rubOut(_ box: CGRect, on page: PageNow) -> [PageMark.ID: [PenStroke]] {
        let gone = places(on: page).filter { place in
            let own = place.value.frame.insetBy(dx: -4, dy: -4)
            let both = own.intersection(box)
            return !both.isNull
                && both.width * both.height > 0.25 * min(own.width * own.height, box.width * box.height)
        }
        all.removeAll { gone[$0.id] != nil }
        return gone.mapValues(\.strokes)
    }

    // MARK: - Where a mark is now

    /// Every mark that is in sight, where it is drawn. A ring is round its clue. A note is where it was written, and on a
    /// page it was not written on it never covers a clue: it is beside its own where there is white enough, and if not in
    /// the nearest white, smaller where that is nearer, with the name of its clue printed before it.
    func places(on page: PageNow) -> [PageMark.ID: Placed] {
        var found: [PageMark.ID: Placed] = [:]
        var notes: [CGRect] = []
        for mark in all {
            if case .ring(let clue, let isLarge, let size) = mark.place {
                guard let around = Self.item(clue, isLarge: isLarge, on: page)?.print.all else { continue }
                found[mark.id] = Placed(strokes: Self.fitted(mark.strokes, around: size, to: around))
            } else if mark.home == page.setting, let corner = Self.origin(mark.place, on: page) {
                let note = Self.named(Placed(strokes: mark.strokes.moved(by: corner.x, corner.y), corner: corner), mark, on: page)
                found[mark.id] = note
                notes.append(note.frame)
            }
        }
        let away = all.filter { $0.isNote && found[$0.id] == nil && Self.origin($0.place, on: page) != nil }
        guard !away.isEmpty else { return found }
        let whites = [PageWhite(page, withSaid: true), PageWhite(page, withSaid: false)]
        let print = page.print
        for mark in away {
            guard let note = Self.away(mark, on: page, whites, print, notes) else { continue }
            found[mark.id] = note
            notes.append(note.frame)
        }
        return found
    }

    private static let sizes: [CGFloat] = [1, 0.85, 0.7, 0.6]
    /// Where the page is as good as full.
    private static let last: CGFloat = 0.45
    /// The name of a clue before a note, and the air after it.
    static let tagType: CGFloat = 11
    private static func tagWidth(_ text: String) -> CGFloat { CGFloat(text.count) * 7.5 + 4 }

    private static func away(
        _ mark: PageMark, on page: PageNow, _ whites: [PageWhite], _ print: [CGRect], _ notes: [CGRect]
    ) -> Placed? {
        guard let corner = origin(mark.place, on: page) else { return nil }
        let (box, item) = (mark.strokes.frame, owner(mark, on: page))
        let natural = box.offsetBy(dx: corner.x, dy: corner.y)
        func at(_ place: CGRect, _ scale: CGFloat, tag: String?) -> Placed {
            let from = place.minX + (tag.map(tagWidth) ?? 0)
            let to = CGPoint(x: from - box.minX * scale, y: place.minY - box.minY * scale)
            return Placed(
                strokes: mark.strokes.moved(by: to.x, to.y, scale: scale), scale: scale, corner: to,
                tag: tag.map {
                    Placed.Tag(
                        text: $0,
                        place: CGRect(x: place.minX, y: place.minY, width: tagWidth($0), height: place.height))
                })
        }
        if page.paper.contains(natural), !(print + notes).contains(where: { $0.insetBy(dx: 1, dy: 1).intersects(natural) }) {
            return at(natural, 1, tag: nil)
        }
        func size(_ scale: CGFloat) -> CGSize { CGSize(width: max(4, box.width * scale), height: max(4, box.height * scale)) }
        // At the end of one of its own clue's lines.
        if let item {
            let own = item.frame.insetBy(dx: -4, dy: -6)
            for scale in sizes.dropLast() {
                let beside = whites[0].best(size(scale), avoiding: notes) { place in
                    own.contains(place) ? abs(place.midX - natural.midX) + abs(place.midY - natural.midY) : nil
                }
                if let beside { return at(beside.place, scale, tag: nil) }
            }
        }
        // In the nearest white. After the end of somebody else's line it would be taken for theirs.
        let clues = (page.items + (page.head.map { [$0] } ?? [])).filter { $0.clue != nil && $0.id != item?.id }.map(\.frame)
        let tag = item?.clue?.tag
        for (white, sizes) in [(whites[0], sizes), (whites[1], sizes), (whites[1], [last])] {
            let found = sizes.compactMap { scale -> (note: Placed, cost: CGFloat)? in
                var wanted = size(scale)
                wanted.width += tag.map(tagWidth) ?? 0
                wanted.height = max(wanted.height, tag == nil ? 0 : tagType + 3)
                let best = white.best(wanted, avoiding: notes) { place in
                    let far = hypot(place.midX - natural.midX, place.midY - natural.midY)
                    return far + (clues.contains { $0.intersects(place) } ? 240 : 0) + (1 - scale) * 300
                }
                return best.map { (at($0.place, scale, tag: tag), $0.cost) }
            }
            if let best = found.min(by: { $0.cost < $1.cost }) { return best.note }
        }
        return nil
    }

    /// A note at home away from its clue, where it was written on again, keeps the name.
    private static func named(_ note: Placed, _ mark: PageMark, on page: PageNow) -> Placed {
        guard let item = owner(mark, on: page), let clue = item.clue else { return note }
        let box = note.strokes.frame
        guard !item.frame.insetBy(dx: -beside * 2, dy: -beside * 2).intersects(box) else { return note }
        var note = note
        let width = tagWidth(clue.tag)
        note.tag = Placed.Tag(text: clue.tag, place: CGRect(x: box.minX - width, y: box.minY, width: width, height: box.height))
        return note
    }

    private static func owner(_ mark: PageMark, on page: PageNow) -> PageType.Item? {
        guard case .note(let clue, let isLarge, _) = mark.place else { return nil }
        return item(clue, isLarge: isLarge, on: page)
    }

    private static func item(_ clue: String, isLarge: Bool, on page: PageNow) -> PageType.Item? {
        isLarge && page.head?.id == clue ? page.head : page.item(clue)
    }

    /// The line somebody drew, as far from the words on every side as it was, however the clue is set now.
    private static func fitted(_ strokes: [PenStroke], around was: CGSize, to now: CGRect) -> [PenStroke] {
        let box = strokes.frame
        guard !box.isNull, box.width > 0, box.height > 0 else { return strokes.moved(by: now.minX, now.minY) }
        let wide = max(8, now.width + box.width - was.width) / box.width
        let high = max(8, now.height + box.height - was.height) / box.height
        return strokes.map { stroke in
            var stroke = stroke
            for at in stroke.points.indices {
                let point = stroke.points[at]
                stroke.points[at].x = Double(now.minX + box.minX + (CGFloat(point.x) - box.minX) * wide)
                stroke.points[at].y = Double(now.minY + box.minY + (CGFloat(point.y) - box.minY) * high)
            }
            return stroke
        }
    }

    private static func origin(_ place: PageMark.Place, on page: PageNow) -> CGPoint? {
        switch place {
        case .ring(let clue, let isLarge, _): return item(clue, isLarge: isLarge, on: page)?.print.all.origin
        case .board: return CGPoint(x: page.board.minX, y: page.board.maxY)
        case .note(let clue, let isLarge, let side):
            guard let item = item(clue, isLarge: isLarge, on: page), let end = item.words.last else { return nil }
            switch side {
            case .end: return CGPoint(x: end.maxX, y: end.minY)
            case .side: return CGPoint(x: item.print.words.maxX, y: item.frame.minY)
            case .corner: return item.frame.origin
            }
        }
    }
}
