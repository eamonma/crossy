// Setting the page's type: a clue broken into lines, and a list of them filled into columns at the largest size that goes
// in. It is broken here and not by SwiftUI, so that what is drawn over a line knows where the line is.

import CoreText
import SwiftUI

enum PageType {
    struct Line: Equatable {
        let text: String
        /// The maker's italics and the rest, where the clue has any.
        let runs: [ClueTextRun]?
        let width: CGFloat
        /// It ends in the middle of a word, which was wider than the line.
        var isCut = false
    }

    /// A clue or a heading, in its place on the page.
    struct Item: Equatable, Identifiable {
        let id: String
        /// Nil for a heading.
        let clue: ClueEntry?
        let title: String
        let frame: CGRect
        let lines: [Line]
        let type: CGFloat
        let lineHeight: CGFloat
        /// From the number to the words.
        let indent: CGFloat
        /// Which turn of the columns it is on.
        var leaf = 0

        /// The words, line by line, without the number.
        var words: [CGRect] {
            lines.enumerated().map { at, line in
                CGRect(
                    x: frame.minX + indent, y: frame.minY + CGFloat(at) * lineHeight, width: line.width,
                    height: lineHeight)
            }
        }
        var print: PageRing.Print {
            let number = CGRect(x: frame.minX + indent * 0.2, y: frame.minY, width: indent * 0.58, height: lineHeight)
            return PageRing.Print(number: number, lines: words)
        }
    }

    struct Entry {
        let id: String
        let clue: ClueEntry?
        let title: String

        init(_ clue: ClueEntry) { (id, self.clue, title) = (clue.id, clue, "") }
        init(heading: String) { (id, clue, title) = (heading, nil, heading) }
    }

    struct Column {
        let x: CGFloat
        let y: CGFloat
        let width: CGFloat
        let foot: CGFloat
    }

    /// The sizes to try, from the largest. What does not go in even at the smallest is set at `turned`, a size to read, in
    /// as many leaves of the same columns as it takes.
    struct Sizes {
        let most: CGFloat
        let least: CGFloat
        let turned: CGFloat
    }

    /// A heading's height, in sizes of the type.
    private static let heading: CGFloat = 1.75
    private static let between: CGFloat = 0.3
    private static let smallest: CGFloat = 8

    private static func isCut(_ lines: [[Line]]) -> Bool { lines.contains { $0.contains(where: \.isCut) } }

    /// All of it goes in at this size, with no word in two.
    static func fits(_ entries: [Entry], in columns: [Column], at type: CGFloat) -> Bool {
        let items = set(entries, in: columns, sizes: Sizes(most: type, least: type, turned: type), isOnlyATry: true)
        return !items.isEmpty
    }

    /// With room to spare the columns end together.
    static func set(
        _ entries: [Entry], in columns: [Column], sizes: Sizes, isOnlyATry: Bool = false
    ) -> [Item] {
        guard let first = columns.first, !entries.isEmpty else { return [] }
        let narrow = columns.map(\.width).min() ?? 0
        let headings = Set(entries.indices.filter { entries[$0].clue == nil })
        // In sizes of the type. A large puzzle has numbers of three figures.
        let indent: CGFloat = entries.contains { ($0.clue?.number ?? 0) > 99 } ? 2.45 : 1.9
        func broken(_ type: CGFloat) -> [[Line]] {
            entries.map { one in one.clue.map { Self.lines(of: $0, type: type, width: narrow - type * indent) } ?? [] }
        }
        func lay(_ type: CGFloat, _ lines: [[Line]], short: CGFloat = 0, leaves: Int = 1) -> [PageColumns.Place]? {
            let high = lineHeight(type)
            return PageColumns.fill(
                zip(entries, lines).map { $0.clue == nil ? type * heading : CGFloat($1.count) * high },
                into: (0..<leaves).flatMap { _ in columns.map { $0.foot - $0.y - short } }, gap: type * between,
                headings: headings)
        }
        var type = sizes.most
        var lines = broken(type)
        var places = lay(type, lines)
        while places == nil || isCut(lines), type > sizes.least {
            type = max(sizes.least, type - 0.5)
            lines = broken(type)
            places = lay(type, lines)
        }
        if places != nil, !isCut(lines) {
            var (low, high) = (CGFloat(0), first.foot - first.y)
            while high - low > 1 {
                let middle = (low + high) / 2
                if lay(type, lines, short: middle) == nil { high = middle } else { low = middle }
            }
            places = lay(type, lines, short: low)
        } else if isOnlyATry {
            return []
        } else {
            // One clue may be longer than a short column: smaller, until it is not.
            (type, places) = (sizes.turned, nil)
            while places == nil, type > smallest {
                lines = broken(type)
                places = lay(type, lines, leaves: 80)
                if places == nil { type -= 1 }
            }
        }
        let line = lineHeight(type)
        return zip(entries, zip(places ?? [], lines)).map { one, place in
            let column = columns[place.0.column % columns.count]
            return Item(
                id: one.id, clue: one.clue, title: one.title,
                frame: CGRect(
                    x: column.x, y: column.y + place.0.y, width: column.width,
                    height: one.clue == nil ? type * heading : CGFloat(place.1.count) * line),
                lines: place.1, type: type, lineHeight: line, indent: type * indent,
                leaf: place.0.column / columns.count)
        }
    }

    /// One clue whole in a place of its own, as large as goes in, at its foot or its top. Nothing is ever cut off it.
    static func headline(_ clue: ClueEntry, in place: CGRect, most: CGFloat, isAtFoot: Bool = true) -> Item {
        let indent: CGFloat = clue.number > 99 ? 2.1 : 1.65
        var type = most
        func whole() -> [Line] { Self.lines(of: clue, type: type, width: place.width - type * indent) }
        var broken = whole()
        while CGFloat(broken.count) * lineHeight(type) > place.height, type > smallest {
            type -= 0.5
            broken = whole()
        }
        let height = CGFloat(broken.count) * lineHeight(type)
        return Item(
            id: clue.id, clue: clue, title: "",
            frame: CGRect(x: place.minX, y: isAtFoot ? place.maxY - height : place.minY, width: place.width, height: height),
            lines: broken,
            type: type, lineHeight: lineHeight(type), indent: type * indent)
    }

    /// So many columns of one width.
    static func columns(_ count: Int, in place: CGRect, gap: CGFloat) -> [Column] {
        let count = max(1, count)
        let width = (place.width - gap * CGFloat(count - 1)) / CGFloat(count)
        return (0..<count).map {
            Column(x: place.minX + CGFloat($0) * (width + gap), y: place.minY, width: width, foot: place.maxY)
        }
    }

    // MARK: - The face

    /// The system's serif, which the page is set in.
    static func font(_ size: CGFloat, styles: [ClueTextStyle] = []) -> CTFont {
        #if canImport(UIKit)
            let plain = UIFont.systemFont(ofSize: size)
            let serif = plain.fontDescriptor.withDesign(.serif)
            var traits = UIFontDescriptor.SymbolicTraits()
            if styles.contains(.italic) { traits.insert(.traitItalic) }
            if styles.contains(.bold) { traits.insert(.traitBold) }
            let styled = traits.isEmpty ? serif : serif?.withSymbolicTraits(traits) ?? serif
            return (styled.map { UIFont(descriptor: $0, size: size) } ?? plain) as CTFont
        #else
            let plain = NSFont.systemFont(ofSize: size)
            let serif = plain.fontDescriptor.withDesign(.serif)
            var traits = NSFontDescriptor.SymbolicTraits()
            if styles.contains(.italic) { traits.insert(.italic) }
            if styles.contains(.bold) { traits.insert(.bold) }
            let styled = traits.isEmpty ? serif : serif?.withSymbolicTraits(traits)
            return (styled.flatMap { NSFont(descriptor: $0, size: size) } ?? plain) as CTFont
        #endif
    }

    private static func lineHeight(_ type: CGFloat) -> CGFloat {
        let font = font(type)
        let height = CTFontGetAscent(font) + CTFontGetDescent(font) + CTFontGetLeading(font)
        return (height * 2).rounded(.up) / 2
    }

    private static func lines(of clue: ClueEntry, type: CGFloat, width: CGFloat) -> [Line] {
        let parts = clue.runs.flatMap { $0.isEmpty ? nil : $0 } ?? [ClueTextRun(text: clue.text)]
        let whole = NSMutableAttributedString()
        for part in parts {
            let isSmall = part.styles.contains(.subscript_) || part.styles.contains(.superscript_)
            let size = isSmall ? type * ClueTextRuns.subSuperScale : type
            whole.append(
                NSAttributedString(
                    string: part.text,
                    attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font(size, styles: part.styles)]))
        }
        let setter = CTTypesetterCreateWithAttributedString(whole)
        var (lines, at) = ([Line](), 0)
        while at < whole.length {
            let count = max(1, CTTypesetterSuggestLineBreak(setter, at, Double(width)))
            let line = CTTypesetterCreateLine(setter, CFRange(location: at, length: count))
            let wide = CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line)
            let range = NSRange(location: at, length: count)
            let words = (whole.string as NSString).substring(with: range).trimmingCharacters(in: .whitespacesAndNewlines)
            at += count
            let isCut = at < whole.length && !endsAWord((whole.string as NSString), at)
            lines.append(
                Line(
                    text: words, runs: clue.runs == nil ? nil : runs(parts, in: range), width: CGFloat(wide), isCut: isCut))
        }
        return lines
    }

    /// Between these two characters a line may end.
    private static func endsAWord(_ text: NSString, _ at: Int) -> Bool {
        func isLetter(_ index: Int) -> Bool {
            UnicodeScalar(text.character(at: index)).map(CharacterSet.alphanumerics.contains) ?? true
        }
        return !isLetter(at - 1) || !isLetter(at)
    }

    /// The part of a clue's runs that is on one line.
    private static func runs(_ all: [ClueTextRun], in range: NSRange) -> [ClueTextRun] {
        var (found, at) = ([ClueTextRun](), 0)
        for run in all {
            let text = run.text as NSString
            let both = NSIntersectionRange(NSRange(location: at, length: text.length), range)
            if both.length > 0 {
                found.append(
                    ClueTextRun(
                        text: text.substring(with: NSRange(location: both.location - at, length: both.length)),
                        styles: run.styles))
            }
            at += text.length
        }
        return found
    }
}
