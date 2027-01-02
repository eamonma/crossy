// A note on a page it was not written on (PageMarks.places): it is somewhere, it never covers a clue, the board or anything
// to press, and turned back it is where its writer put it. Held to at each window and text size.

import CoreGraphics
import CrossyPen
import XCTest

@testable import CrossyUI

final class PageNotesTests: XCTestCase {
    private static let windows = [
        CGSize(width: 1210, height: 834), CGSize(width: 834, height: 1210), CGSize(width: 1376, height: 1032),
        CGSize(width: 1032, height: 1376), CGSize(width: 951, height: 669), CGSize(width: 605, height: 834),
        CGSize(width: 744, height: 1133),
    ]
    private static let words = "It waits with the engine running, its driver drumming on the wheel, while the others are still down in the cellar with the Gouda"

    private func book(_ size: Int) -> ClueBook {
        let count = size == 5 ? 5 : size == 15 ? 38 : 70
        func clues(_ isAcross: Bool) -> [ClueEntry] {
            (0..<count).map { at in
                ClueEntry(
                    number: at * 2 + (isAcross ? 1 : 2),
                    text: String(Self.words.prefix(at % 19 == 7 ? Self.words.count : 9 + at * 7 % 28)), cells: [at],
                    isAcross: isAcross)
            }
        }
        return ClueBook(across: clues(true), down: clues(false))
    }

    /// Setting a page is most of the work, and each is asked for many times.
    private var pages: [String: PageNow] = [:]

    /// A page as the room draws it, at the leaf a clue is on.
    private func page(
        _ screen: CGSize, _ size: Int, _ text: SlotTextSize, _ holds: WideWindow.Holds, showing clue: ClueEntry
    ) -> PageNow? {
        let key = "\(screen) \(size) \(text) \(holds) \(clue.id)"
        if pages[key] == nil { pages[key] = setPage(screen, size, text, holds, showing: clue) }
        return pages[key]
    }

    private func setPage(
        _ screen: CGSize, _ size: Int, _ text: SlotTextSize, _ holds: WideWindow.Holds, showing clue: ClueEntry
    ) -> PageNow? {
        let window = WideWindow(
            screen: screen, safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: text, rows: size, cols: size, holds: holds)
        guard let places = PaperPlaces.places(in: window), let sheet = places.paper else { return nil }
        let layout = SolveLayout(places, in: window)
        let set = places.lists.map {
            PageSet(clues: book(size), in: $0, sheet: sheet, isAcross: clue.isAcross, isLarge: size > 17)
        }
        return PageNow(
            sheet: sheet, places: places, window: window, board: layout.restingBoard(rows: size, cols: size),
            items: set.map { $0.items(on: $0.leaf(with: clue.id) ?? 0) } ?? [], turner: set?.turner,
            head: sheet.setsClue ? PageType.headline(clue, in: places.clue, most: 21) : nil)
    }

    /// A word of this many letters, from a point.
    private func write(_ word: String, at from: CGPoint, on page: PageNow, in marks: inout PageMarks, began: Double) {
        var time = began
        for (at, letter) in word.enumerated() {
            for stroke in MadeUpLetters.letter(letter, seed: UInt64(at + 40)).moved(
                by: Double(from.x) + Double(at) * 14, Double(from.y), scale: 20)
            {
                _ = marks.take(PenStroke(began: time, points: stroke.points), on: page)
                time += 0.3
            }
        }
    }

    func test_aNoteNeverCoversAClue_atAnyWindowAndTextSize() throws {
        for size in [5, 15, 21] {
            for from in [Self.windows[0], Self.windows[1]] {
                for to in Self.windows where to != from {
                    for text in [SlotTextSize.large, .xxxLarge, .accessibility5] {
                        for holds in [WideWindow.Holds.noKeys, .keys] {
                            try check(size, from, to, text, holds)
                        }
                    }
                }
            }
        }
    }

    private func check(_ size: Int, _ from: CGSize, _ to: CGSize, _ text: SlotTextSize, _ holds: WideWindow.Holds) throws {
        let what = "\(size) \(from) to \(to) \(text) \(holds)"
        let book = book(size)
        let clue = book.across[min(8, size == 5 ? 2 : 8)]
        guard let old = page(from, size, .large, .noKeys, showing: clue), let new = page(to, size, text, holds, showing: clue) else {
            return XCTFail(what)
        }
        // After the end of four clues that are on both pages, where there is white to begin in.
        let clues = old.items.filter { one in
            one.clue != nil && new.item(one.id) != nil && (one.words.last?.maxX ?? 0) < one.frame.maxX - 20
        }.prefix(4)
        var marks = PageMarks()
        for (at, item) in clues.enumerated() {
            let end = try XCTUnwrap(item.words.last)
            write("NYET", at: CGPoint(x: end.maxX + 6, y: end.minY - 2), on: old, in: &marks, began: Double(at) * 60)
        }
        let wrote = marks.all.count
        XCTAssertGreaterThanOrEqual(wrote, clues.isEmpty ? 0 : 1, what)
        let (before, after) = (marks.places(on: old), marks.places(on: new))
        XCTAssertEqual(after.count, wrote, "a note is nowhere: \(what)")
        let all = Array(after.values)
        for (at, note) in all.enumerated() {
            let box = note.frame
            XCTAssertTrue(new.paper.insetBy(dx: -0.5, dy: -0.5).contains(box), what)
            for print in new.print {
                let both = print.intersection(box)
                XCTAssertFalse(!both.isNull && both.width > 1.5 && both.height > 1.5, "over \(print): \(what)")
            }
            for other in all[(at + 1)...] { XCTAssertFalse(other.frame.insetBy(dx: 1, dy: 1).intersects(box), what) }
            XCTAssertGreaterThanOrEqual(note.scale, 0.45, what)
            if to.width > 700, text == .large { XCTAssertGreaterThanOrEqual(note.scale, 0.6, "too small to read: \(what)") }
        }
        // Turned back, each is where it was written.
        XCTAssertEqual(marks.places(on: old), before)
    }

    func test_aNoteThatHadToGoSomewhereElseHasTheNameOfItsClue() throws {
        let clue = book(15).across[8]
        let (up, side) = (
            try XCTUnwrap(page(Self.windows[1], 15, .large, .noKeys, showing: clue)),
            try XCTUnwrap(page(Self.windows[0], 15, .large, .noKeys, showing: clue))
        )
        var marks = PageMarks()
        let end = try XCTUnwrap(up.item(clue.id)?.words.last)
        write("CRANBERRYMUFFINS", at: CGPoint(x: end.maxX + 6, y: end.minY - 2), on: up, in: &marks, began: 0)
        XCTAssertNil(marks.places(on: up).values.first?.tag)
        let note = try XCTUnwrap(marks.places(on: side).values.first)
        XCTAssertEqual(note.tag?.text, clue.tag)
        XCTAssertLessThanOrEqual(try XCTUnwrap(note.tag?.place.maxX), note.strokes.frame.minX + 1)
    }

    /// Written on again where it stands now, it is at home there, in one piece and with its name.
    func test_aNoteWrittenOnAgainStaysWhereItIs() throws {
        let clue = book(15).across[8]
        let (up, side) = (
            try XCTUnwrap(page(Self.windows[1], 15, .large, .noKeys, showing: clue)),
            try XCTUnwrap(page(Self.windows[0], 15, .large, .noKeys, showing: clue))
        )
        var marks = PageMarks()
        let end = try XCTUnwrap(up.item(clue.id)?.words.last)
        write("CRANBERRYMUFFINS", at: CGPoint(x: end.maxX + 6, y: end.minY - 2), on: up, in: &marks, began: 0)
        let was = try XCTUnwrap(marks.places(on: side).values.first)
        write("S", at: CGPoint(x: was.strokes.frame.maxX + 2, y: was.strokes.frame.minY - 4), on: side, in: &marks, began: 99)
        XCTAssertEqual(marks.all.count, 1)
        let now = try XCTUnwrap(marks.places(on: side).values.first)
        XCTAssertEqual(now.strokes.frame.minX, was.strokes.frame.minX, accuracy: 0.1)
        XCTAssertEqual(now.tag?.text, clue.tag)
        XCTAssertEqual(marks.places(on: up).count, 1)
    }
}
