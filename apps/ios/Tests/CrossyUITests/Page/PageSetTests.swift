// The page's clues set in type at every size an iPad gives a window (PageSet, over PaperPlaces): every clue is somewhere,
// whole, and nothing is over anything.

import CoreGraphics
import XCTest

@testable import CrossyUI

final class PageSetTests: XCTestCase {
    private static let windows = [
        CGSize(width: 1210, height: 834), CGSize(width: 1376, height: 1032), CGSize(width: 951, height: 669),
        CGSize(width: 834, height: 1210), CGSize(width: 1032, height: 1376), CGSize(width: 605, height: 834),
    ]

    private static let words = "It waits with the engine running, its driver drumming on the wheel, while the others are still down in the cellar with the Gouda"

    /// As many clues as such a grid has, short ones for the most part, as a newspaper's are.
    private func book(_ size: Int) -> ClueBook {
        let count = size == 5 ? 5 : size == 15 ? 38 : 70
        func clues(_ isAcross: Bool) -> [ClueEntry] {
            (0..<count).map { at in
                let length = at % 19 == 7 ? Self.words.count : 9 + at * 7 % 28
                return ClueEntry(
                    number: at * 2 + (isAcross ? 1 : 2), text: String(Self.words.prefix(length)), cells: [at],
                    isAcross: isAcross)
            }
        }
        return ClueBook(across: clues(true), down: clues(false))
    }

    private func each(
        holds: [WideWindow.Holds] = [.keys, .noKeys],
        _ check: (_ set: PageSet, _ places: WidePlaces, _ clues: [ClueEntry], _ what: String) -> Void
    ) {
        for screen in Self.windows {
            for size in [5, 15, 21] {
                let book = book(size)
                for text in [SlotTextSize.large, .xxxLarge, .accessibility5] {
                    for holds in holds {
                        let window = WideWindow(
                            screen: screen, safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: text, rows: size,
                            cols: size, holds: holds)
                        guard let places = PaperPlaces.places(in: window), let sheet = places.paper else {
                            return XCTFail("no page")
                        }
                        guard let lists = places.lists else { continue }
                        for isAcross in [true, false] {
                            let set = PageSet(
                                clues: book, in: lists, sheet: sheet, isAcross: isAcross, isLarge: size > 17)
                            let clues = sheet.fold == nil ? book.across + book.down : isAcross ? book.across : book.down
                            check(set, places, clues, "\(screen) \(size) \(text) \(holds) across \(isAcross)")
                        }
                    }
                }
            }
        }
    }

    func test_everyClueIsOnTheSheetOnce_andWhole() {
        each { set, _, clues, what in
            XCTAssertEqual(set.every.compactMap(\.clue?.id), clues.map(\.id), what)
            for item in set.every {
                guard let clue = item.clue else { continue }
                XCTAssertEqual(
                    item.lines.map(\.text).joined(separator: " "), clue.text.trimmingCharacters(in: .whitespaces),
                    what)
                for line in item.words { XCTAssertLessThanOrEqual(line.maxX, item.frame.maxX + 0.5, what) }
            }
        }
    }

    /// A word wider than its column is set smaller, or the columns are fewer.
    func test_noWordIsCutInTwo() {
        let long = ["Mistreatment", "Violin bow application", "Counterrevolutionaries, for short", "Well-known one", "Antidisestablishmentarians"]
        for screen in Self.windows {
            for count in [5, 38] {
                for text in [SlotTextSize.large, .xxxLarge, .accessibility5] {
                    for holds in [WideWindow.Holds.noKeys, .keys] {
                        func clues(_ isAcross: Bool) -> [ClueEntry] {
                            (0..<count).map { ClueEntry(number: $0 + 1, text: long[$0 % 5], cells: [$0], isAcross: isAcross) }
                        }
                        let window = WideWindow(
                            screen: screen, safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: text,
                            rows: count == 5 ? 5 : 15, cols: count == 5 ? 5 : 15, holds: holds)
                        guard let places = PaperPlaces.places(in: window), let sheet = places.paper,
                            let lists = places.lists
                        else { continue }
                        let set = PageSet(
                            clues: ClueBook(across: clues(true), down: clues(false)), in: lists, sheet: sheet,
                            isAcross: true, isLarge: false)
                        for item in set.every {
                            let words = Set((item.clue?.text ?? "").split(whereSeparator: { " -".contains($0) }))
                            for line in item.lines {
                                let of = line.text.split(whereSeparator: { " -".contains($0) })
                                XCTAssertTrue(of.allSatisfy(words.contains), "\(line.text): \(screen) \(count) \(text) \(holds)")
                            }
                        }
                    }
                }
            }
        }
    }

    /// Few clues are read across the page, and not in slips at the top of it.
    func test_aMiniHasFewColumns() throws {
        let window = WideWindow(
            screen: Self.windows[0], safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: .large, rows: 5, cols: 5,
            holds: .noKeys)
        let places = try XCTUnwrap(PaperPlaces.places(in: window))
        let set = PageSet(
            clues: book(5), in: try XCTUnwrap(places.lists), sheet: try XCTUnwrap(places.paper), isAcross: true, isLarge: false)
        XCTAssertEqual(Set(set.every.map(\.frame.minX)).count, 1)
    }

    func test_nothingOnALeafIsOverAnythingElse() {
        each { set, places, _, what in
            guard let lists = places.lists else { return }
            for leaf in 0..<set.leaves {
                let items = set.items(on: leaf)
                XCTAssertFalse(items.isEmpty, what)
                for (at, item) in items.enumerated() {
                    XCTAssertTrue(lists.insetBy(dx: -0.5, dy: -0.5).contains(item.frame), "\(item.id): \(what)")
                    if let turner = set.turner { XCTAssertLessThanOrEqual(item.frame.maxY, turner.minY + 0.5, what) }
                    for other in items[(at + 1)...] {
                        let both = item.frame.intersection(other.frame)
                        XCTAssertFalse(!both.isNull && both.width > 0.5 && both.height > 0.5, "\(item.id) \(other.id): \(what)")
                    }
                }
            }
            XCTAssertEqual(set.turner != nil, set.leaves > 1, what)
        }
    }

    func test_theTypeIsNeverTooSmallToRead() {
        each { set, _, _, what in
            XCTAssertGreaterThanOrEqual(set.every.map(\.type).min() ?? 0, 11.5, what)
        }
    }

    /// As in the picture it was chosen from.
    func test_anOrdinaryPuzzleHasEveryClueInSight() {
        let book = book(15)
        for screen in [CGSize(width: 1210, height: 834), CGSize(width: 834, height: 1210)] {
            let window = WideWindow(
                screen: screen, safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: .large, rows: 15, cols: 15,
                holds: .noKeys)
            guard let places = PaperPlaces.places(in: window), let sheet = places.paper, let lists = places.lists
            else { return XCTFail("no page") }
            let set = PageSet(clues: book, in: lists, sheet: sheet, isAcross: true, isLarge: false)
            XCTAssertEqual(set.leaves, 1, "\(screen)")
        }
    }

    func test_aLongClueSetLargeIsNeverCut() {
        let clue = ClueEntry(number: 26, text: Self.words + ". " + Self.words, cells: [0], isAcross: true)
        for width in [300, 430, 700] as [CGFloat] {
            let place = CGRect(x: 40, y: 80, width: width, height: 58)
            let item = PageType.headline(clue, in: place, most: 21)
            XCTAssertTrue(place.insetBy(dx: -0.5, dy: -0.5).contains(item.frame), "\(width)")
            XCTAssertEqual(item.lines.map(\.text).joined(separator: " "), clue.text)
        }
    }

    func test_theMakersItalicsKeepTheirPlace() {
        let clue = ClueEntry(
            number: 1, text: "Author of The Waves, a novel of six voices", cells: [0], isAcross: true,
            runs: [.init(text: "Author of "), .init(text: "The Waves", styles: [.italic]), .init(text: ", a novel of six voices")])
        let item = PageType.set(
            [.init(clue)], in: PageType.columns(1, in: CGRect(x: 0, y: 0, width: 110, height: 400), gap: 0),
            sizes: .init(most: 15, least: 15, turned: 15))[0]
        XCTAssertGreaterThan(item.lines.count, 1)
        let runs = item.lines.flatMap { $0.runs ?? [] }
        XCTAssertEqual(runs.filter { $0.styles == [.italic] }.map(\.text).joined(), "The Waves")
        XCTAssertEqual(runs.map(\.text).joined(), clue.text)
    }
}
