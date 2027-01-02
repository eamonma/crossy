// The page's clues set in type: every clue and heading in its place, on as many leaves as they take. It is made from the
// layout's places and the clues, and nothing that happens in the room changes it.

import CoreGraphics

struct PageSet: Equatable {
    typealias Item = PageType.Item

    /// Clues and headings, on every leaf. Folded, they are one direction's.
    let every: [Item]
    let leaves: Int
    /// The line that turns them, at the foot of the columns. Nil where they are all in sight.
    let turner: CGRect?

    private static let gap: CGFloat = 15
    /// The narrowest a clue is read in, beside the board and over it, at the system's own size.
    private static let least: (beside: CGFloat, over: CGFloat) = (118, 225)
    private static let turnerHeight: CGFloat = 30

    init(clues: ClueBook, in place: CGRect, sheet: PaperSheet, isAcross: Bool, isLarge: Bool) {
        let scale = sheet.scale
        let isFolded = sheet.fold != nil
        let (across, down) = (clues.across.map(PageType.Entry.init), clues.down.map(PageType.Entry.init))
        let entries =
            isFolded
            ? (isAcross ? across : down)
            : [PageType.Entry(heading: ClueSpeech.directionName(isAcross: true))] + across
                + [PageType.Entry(heading: ClueSpeech.directionName(isAcross: false))] + down
        let least = isFolded ? Self.least.over * min(1.5, scale) : Self.least.beside * scale
        let room = max(1, Int((place.width + Self.gap) / (least + Self.gap)))
        let most = PageType.Sizes(most: (isFolded ? 17 : 15) * scale, least: 11.5 * scale, turned: 0)
        // As few columns as hold them all at the largest size. Otherwise as many as there is room for, and fewer again
        // where a word would be cut in two.
        let few = (1...(isFolded ? min(3, room) : room)).first {
            PageType.fits(entries, in: PageType.columns($0, in: place, gap: Self.gap), at: most.most)
        }
        func set(_ place: CGRect, _ sizes: PageType.Sizes) -> [Item] {
            var count = few ?? (isFolded ? min(3, room) : room)
            var items = PageType.set(entries, in: PageType.columns(count, in: place, gap: Self.gap), sizes: sizes)
            while count > 1, items.contains(where: { $0.lines.contains(where: \.isCut) }) {
                count -= 1
                items = PageType.set(entries, in: PageType.columns(count, in: place, gap: Self.gap), sizes: sizes)
            }
            return items
        }
        // A large puzzle has enough leaves without large type.
        let turned = (isLarge ? 12.25 : 13.5) * scale
        let whole = set(
            place, PageType.Sizes(most: most.most, least: most.least, turned: turned))
        if whole.contains(where: { $0.leaf > 0 }) || whole.isEmpty && !entries.isEmpty {
            let high = Self.turnerHeight * min(1.4, scale)
            let (columns, foot) = place.divided(atDistance: place.height - high, from: .minYEdge)
            every = set(columns, PageType.Sizes(most: turned, least: turned, turned: turned))
            turner = foot
        } else {
            every = whole
            turner = nil
        }
        leaves = (every.map(\.leaf).max() ?? 0) + 1
    }

    func items(on leaf: Int) -> [Item] { every.filter { $0.leaf == leaf } }

    func leaf(with clue: String?) -> Int? { every.first { $0.clue?.id == clue }?.leaf }

    /// A hairline before every column but the first.
    static func rules(_ items: [Item]) -> [CGRect] {
        let columns = Dictionary(grouping: items) { ($0.frame.minX * 2).rounded() / 2 }.mapValues { column in
            (top: column.map(\.frame.minY).min() ?? 0, foot: column.map(\.frame.maxY).max() ?? 0)
        }.sorted { $0.key < $1.key }
        return zip(columns, columns.dropFirst()).map { before, own in
            let (top, foot) = (min(own.value.top, before.value.top), max(own.value.foot, before.value.foot))
            return CGRect(x: own.key - gap / 2, y: top, width: 0.5, height: foot - top)
        }
    }
}

/// What is on the page now: the leaf that is up, and your clue where it is set large.
struct PageNow: Equatable {
    let items: [PageType.Item]
    let head: PageType.Item?
    let board: CGRect
    /// The whole of the paper that can be written on.
    let paper: CGRect
    /// What is printed on it besides the clues and the board, and is pressed: the tools, Across and Down.
    var others: [CGRect] = []
    /// Where things are said, which is white until one is.
    var said: CGRect?
    /// The window and the type this page was set for. A note is where it was written on the page it was written on.
    var setting = ""

    static let empty = PageNow(items: [], head: nil, board: .zero, paper: .zero)

    /// Everything a note may not cover.
    var print: [CGRect] {
        let clues = (items + (head.map { [$0] } ?? [])).flatMap { item in
            item.clue == nil ? [item.frame] : [item.print.number] + item.words
        }
        return clues + others + [board]
    }

    func item(_ clue: String) -> PageType.Item? { items.first { $0.clue?.id == clue } }

    /// The clue whose place a point is in.
    func clue(at point: CGPoint) -> PageType.Item? {
        if let head, head.frame.contains(point) { return head }
        return items.first { $0.clue != nil && $0.frame.insetBy(dx: 0, dy: -2).contains(point) }
    }
}

extension PageNow {
    init(
        sheet: PaperSheet, places: WidePlaces, window: WideWindow, board: CGRect, items: [PageType.Item], turner: CGRect?,
        head: PageType.Item?
    ) {
        self.init(
            items: items, head: head, board: board,
            paper: CGRect(
                x: 8, y: sheet.head.maxY + 4, width: window.screen.width - 16,
                height: window.screen.height - window.safeArea.bottom - sheet.head.maxY - 4),
            others: [sheet.fold, turner, places.verbs, places.keysButton, sheet.setsClue ? places.clue : nil].compactMap { $0 }
                + (places.letters.map { [$0.row(0).union($0.row(2))] } ?? []),
            said: places.says ?? places.clue,
            setting: "\(window.screen.width)x\(window.screen.height) \(window.textSize.rawValue)"
                + (places.letters == nil ? "" : " keys"))
    }
}
