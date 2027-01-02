// Rings and notes on the page (PageMarks): what a line is taken for, and where it goes when the iPad turns.

import CoreGraphics
import CrossyPen
import XCTest

@testable import CrossyUI

final class PageMarksTests: XCTestCase {
    private let clues = ClueBook(
        across: [
            ClueEntry(number: 1, text: "Fail to mention", cells: [0, 1], isAcross: true),
            ClueEntry(number: 5, text: "Device baited with cheddar, in a cellar full of Gouda", cells: [2, 3], isAcross: true),
            ClueEntry(number: 8, text: "Wizards", cells: [4, 5], isAcross: true),
        ],
        down: [ClueEntry(number: 1, text: "Russian no", cells: [0, 2], isAcross: false)])

    /// A page with its clues in columns of this width, and the board beside them or under them.
    private func page(column: CGFloat, board: CGRect, size: CGSize, head: String? = nil) -> PageNow {
        let place = CGRect(x: 32, y: 84, width: column, height: 300)
        let items = PageType.set(
            (clues.across + clues.down).map(PageType.Entry.init), in: PageType.columns(1, in: place, gap: 0),
            sizes: .init(most: 14, least: 14, turned: 14))
        let large = head.flatMap { id in (clues.across + clues.down).first { $0.id == id } }.map {
            PageType.headline($0, in: CGRect(x: 32, y: 440, width: 500, height: 50), most: 20)
        }
        return PageNow(items: items, head: large, board: board, paper: CGRect(x: 6, y: 76, width: size.width - 12, height: size.height - 90),
            setting: "\(size) \(head ?? "")")
    }
    private var side: PageNow {
        page(column: 150, board: CGRect(x: 518, y: 84, width: 660, height: 660), size: CGSize(width: 1210, height: 834))
    }
    private var up: PageNow {
        page(column: 400, board: CGRect(x: 42, y: 436, width: 750, height: 750), size: CGSize(width: 834, height: 1210))
    }

    private func ring(_ box: CGRect, began: Double = 0) -> PenStroke {
        var hand = PageHand("ring")
        var stroke = hand.ring(box)
        stroke.began = began
        return stroke
    }
    private func line(from a: CGPoint, to b: CGPoint, began: Double = 0) -> PenStroke {
        PenStroke(
            began: began,
            points: (0...10).map {
                let part = Double($0) / 10
                return PenPoint(x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, time: part * 0.2)
            })
    }
    private func scribble(_ box: CGRect, began: Double = 9) -> PenStroke {
        PenStroke(
            began: began,
            points: (0...120).map {
                let way = abs(Double($0 % 20) - 10) / 10
                return PenPoint(
                    x: box.minX + box.width * way, y: box.minY + box.height * Double($0) / 120, time: Double($0) / 120)
            })
    }
    private func frame(_ marks: PageMarks, _ at: Int = 0, on page: PageNow) -> CGRect? {
        marks.places(on: page)[marks.all[at].id]?.frame
    }

    // MARK: - Rings

    func test_aRingStaysJustAsItWasDrawn() throws {
        var marks = PageMarks()
        let print = try XCTUnwrap(side.item("5A")?.print.all)
        let drawn = ring(print)
        guard case .ring(let id, clue: "5A") = marks.take(drawn, on: side) else { return XCTFail("no ring") }
        XCTAssertEqual(marks.all.map(\.id), [id])
        let now = try XCTUnwrap(frame(marks, on: side))
        for (a, b) in [(now.minX, [drawn].frame.minX), (now.maxY, [drawn].frame.maxY)] { XCTAssertEqual(a, b, accuracy: 0.01) }
    }

    /// Its clue has two long lines there, and had many short ones here: the line that was drawn still goes round it.
    func test_aRingStillGoesRoundItsClueWhenTheIPadTurns() throws {
        var marks = PageMarks()
        let print = try XCTUnwrap(side.item("5A")?.print.all)
        _ = marks.take(ring(print), on: side)
        let turned = try XCTUnwrap(up.item("5A")?.print.all)
        XCTAssertNotEqual(turned.height, print.height)
        let now = try XCTUnwrap(marks.places(on: up)[marks.all[0].id]?.strokes)
        XCTAssertTrue(now.frame.contains(turned.insetBy(dx: 3, dy: 3)))
        XCTAssertLessThan(now.frame.width, turned.width + 40)
        let prints = Dictionary(uniqueKeysWithValues: up.items.map { ($0.id, $0.print) })
        XCTAssertEqual(PageRing.around(now, prints), ["5A"])
    }

    func test_aSecondRingRoundTheSameClueTakesThePlaceOfTheFirst() throws {
        var marks = PageMarks()
        let print = try XCTUnwrap(side.item("8A")?.print.all)
        _ = marks.take(ring(print), on: side)
        _ = marks.take(ring(print.insetBy(dx: -4, dy: -2), began: 5), on: side)
        XCTAssertEqual(marks.all.count, 1)
    }

    func test_twoHalvesAreARing_andLeaveNoNoteBehind() throws {
        var marks = PageMarks()
        let whole = ring(try XCTUnwrap(side.item("8A")?.print.all))
        let middle = whole.points.count / 2
        let halves = [
            PenStroke(began: 0, points: Array(whole.points[...middle])),
            PenStroke(began: 1, points: Array(whole.points[middle...])),
        ]
        XCTAssertEqual(marks.take(halves[0], on: side), .note)
        guard case .ring(_, clue: "8A") = marks.take(halves[1], on: side) else { return XCTFail("no ring") }
        XCTAssertEqual(marks.all.count, 1)
    }

    /// The clue set large may be the one in the columns as well, and the ring is round the one it was drawn round.
    func test_aRingRoundTheLargeClue_goesToTheColumnsWhereItIsNotLarge() throws {
        let page = page(column: 400, board: up.board, size: CGSize(width: 834, height: 1210), head: "5A")
        var marks = PageMarks()
        let print = try XCTUnwrap(page.head?.print.all)
        guard case .ring(_, clue: "5A") = marks.take(ring(print), on: page) else { return XCTFail("no ring") }
        XCTAssertTrue(try XCTUnwrap(frame(marks, on: page)).contains(print.insetBy(dx: 3, dy: 3)))
        let small = try XCTUnwrap(up.item("5A")?.print.all)
        XCTAssertTrue(try XCTUnwrap(frame(marks, on: up)).contains(small.insetBy(dx: 3, dy: 3)))
    }

    // MARK: - Notes

    func test_aNoteAtTheEndOfAClueIsAtItsEndWhenTheIPadTurns() throws {
        var marks = PageMarks()
        let end = try XCTUnwrap(side.item("8A")?.words.last)
        let from = CGPoint(x: end.maxX + 9, y: end.minY + 2)
        XCTAssertEqual(marks.take(line(from: from, to: CGPoint(x: from.x, y: from.y + 11)), on: side), .note)
        let turned = try XCTUnwrap(up.item("8A")?.words.last)
        let now = try XCTUnwrap(frame(marks, on: up))
        XCTAssertEqual(now.minX, turned.maxX + 9, accuracy: 0.1)
        XCTAssertEqual(now.minY, turned.minY + 2, accuracy: 0.1)
    }

    /// The letters of a word go together, though the last of them is far from the clue.
    func test_aWordIsOneNote() throws {
        var marks = PageMarks()
        let end = try XCTUnwrap(side.item("8A")?.words.last)
        for at in 0..<6 {
            let x = end.maxX + 9 + CGFloat(at) * 16
            _ = marks.take(
                line(from: CGPoint(x: x, y: end.minY), to: CGPoint(x: x + 8, y: end.maxY), began: Double(at) * 0.6), on: side)
        }
        XCTAssertEqual(marks.all.count, 1)
        XCTAssertEqual(marks.all[0].strokes.count, 6)
        _ = marks.take(line(from: CGPoint(x: 300, y: 100), to: CGPoint(x: 310, y: 120), began: 20), on: side)
        XCTAssertEqual(marks.all.count, 2, "long after is another")
    }

    /// As it is written in the demo: letter by letter, from one column into the next.
    func test_aWordThatRunsIntoTheNextColumnIsStillOneNote() throws {
        let place = CGRect(x: 32, y: 84, width: 450, height: 120)
        let items = PageType.set(
            (clues.across + clues.down).map(PageType.Entry.init), in: PageType.columns(3, in: place, gap: 15),
            sizes: .init(most: 12, least: 12, turned: 12))
        let page = PageNow(items: items, head: nil, board: side.board, paper: side.paper, setting: side.setting)
        for clue in ["1A", "8A"] {
            for seed in 30..<60 {
                var marks = PageMarks()
                let end = try XCTUnwrap(page.item(clue)?.words.last)
                var began = 0.0
                for (at, letter) in "COTS".enumerated() {
                    for stroke in MadeUpLetters.letter(letter, seed: UInt64(seed + at), untidy: 1.1)
                        .moved(by: Double(end.maxX) + 8 + Double(at) * 14, Double(end.minY) - 2, scale: 20)
                    {
                        began += 0.4
                        _ = marks.take(PenStroke(began: began, points: stroke.points), on: page)
                    }
                }
                XCTAssertEqual(marks.all.map(\.strokes.count), [5], "\(clue) \(seed) \(marks.all.map(\.place))")
            }
        }
    }

    /// Somebody may think between two letters, and the second is not about the clue in the next column.
    func test_aLetterAfterAWaitStillGoesOnWithItsWord_andOneOnTheNextLineDoesNot() throws {
        var marks = PageMarks()
        let end = try XCTUnwrap(side.item("8A")?.words.last)
        func stem(_ x: CGFloat, _ y: CGFloat, _ began: Double) -> PenStroke {
            line(from: CGPoint(x: end.maxX + x, y: end.minY + y), to: CGPoint(x: end.maxX + x, y: end.maxY + y), began: began)
        }
        _ = marks.take(stem(9, 0, 0), on: side)
        _ = marks.take(stem(22, 1, 30), on: side)
        XCTAssertEqual(marks.all.count, 1)
        _ = marks.take(stem(22, 22, 60), on: side)
        XCTAssertEqual(marks.all.count, 2)
    }

    func test_aNoteNeverRunsOffThePaper() throws {
        let narrow = page(
            column: 150, board: CGRect(x: 300, y: 84, width: 200, height: 200), size: CGSize(width: 520, height: 500))
        var marks = PageMarks()
        let end = try XCTUnwrap(up.item("8A")?.words.last)
        _ = marks.take(line(from: CGPoint(x: end.maxX + 300, y: end.minY), to: CGPoint(x: end.maxX + 480, y: end.maxY)), on: up)
        XCTAssertTrue(narrow.paper.insetBy(dx: -0.1, dy: -0.1).contains(try XCTUnwrap(frame(marks, on: narrow))))
    }

    /// Upright there is no white under the board, and a note from there is put in the nearest there is.
    func test_aNoteUnderTheBoardIsNeverOverTheSquares() throws {
        var marks = PageMarks()
        _ = marks.take(line(from: CGPoint(x: 600, y: 760), to: CGPoint(x: 660, y: 780)), on: side)
        XCTAssertEqual(marks.all[0].place, .board)
        XCTAssertFalse(try XCTUnwrap(frame(marks, on: up)).intersects(up.board))
        XCTAssertEqual(try XCTUnwrap(frame(marks, on: side)).minX, 600, accuracy: 0.1)
    }

    func test_aNoteGoesOutOfSightWithItsClue() throws {
        var marks = PageMarks()
        let end = try XCTUnwrap(side.item("8A")?.words.last)
        _ = marks.take(line(from: CGPoint(x: end.maxX + 9, y: end.minY), to: CGPoint(x: end.maxX + 20, y: end.maxY)), on: side)
        let other = PageNow(items: side.items.filter { $0.id != "8A" }, head: nil, board: side.board, paper: side.paper, setting: side.setting)
        XCTAssertNil(frame(marks, on: other))
    }

    // MARK: - Rubbing out

    func test_aScribbleRubsOutWhatIsUnderIt_andNothingElse() throws {
        var marks = PageMarks()
        let (one, two) = (try XCTUnwrap(side.item("1A")?.words.last), try XCTUnwrap(side.item("8A")?.words.last))
        let note = CGRect(x: one.maxX + 8, y: one.minY, width: 40, height: 16)
        _ = marks.take(line(from: note.origin, to: CGPoint(x: note.maxX, y: note.maxY)), on: side)
        _ = marks.take(ring(try XCTUnwrap(side.item("8A")?.print.all), began: 5), on: side)
        guard case .rubbedOut(let gone) = marks.take(scribble(note.insetBy(dx: -4, dy: -2)), on: side) else {
            return XCTFail("not rubbed out")
        }
        XCTAssertEqual(gone.count, 1)
        XCTAssertEqual(marks.all.compactMap(\.ringed), ["8A"])
        guard case .rubbedOut(let ring) = marks.take(scribble(two.insetBy(dx: -24, dy: -6), began: 12), on: side) else {
            return XCTFail("not rubbed out")
        }
        XCTAssertEqual(ring.count, 1)
        XCTAssertTrue(marks.all.isEmpty)
    }

    /// A flat line has no height of its own.
    func test_aLineUnderAClueCanBeRubbedOut() throws {
        var marks = PageMarks()
        let line = self.line(from: CGPoint(x: 60, y: 300), to: CGPoint(x: 140, y: 300))
        _ = marks.take(line, on: side)
        _ = marks.take(scribble(CGRect(x: 55, y: 288, width: 90, height: 24)), on: side)
        XCTAssertTrue(marks.all.isEmpty)
    }

    func test_aScribbleOnWhitePaperLeavesNothing() {
        var marks = PageMarks()
        XCTAssertEqual(marks.take(scribble(CGRect(x: 600, y: 750, width: 60, height: 40)), on: side), .rubbedOut([:]))
        XCTAssertTrue(marks.all.isEmpty)
    }

    func test_whatWasKeptGoesUnderWhatHasBeenWrittenSince() {
        var marks = PageMarks()
        _ = marks.take(line(from: CGPoint(x: 600, y: 760), to: CGPoint(x: 660, y: 780)), on: side)
        let kept = PageMark(.board, [line(from: .zero, to: CGPoint(x: 9, y: 9))])
        marks.add([kept])
        marks.add([kept])
        XCTAssertEqual(marks.all.count, 2)
        XCTAssertEqual(marks.all.first, kept)
    }
}
