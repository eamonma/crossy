import CrossyBoards
import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

private typealias RGBColor = CrossyDesign.RGBColor

// What each square holds back of a drawing (PROTOCOL.md section 12, "Letters win"), and that it is a tint while people
// solve, in every theme by day and by night.

final class DrawnHoldTests: XCTestCase {
    /// Every color there is, a few steps apart.
    private let colors: [RGBColor] = (0..<216).map { n in
        let (red, green, blue) = (n % 6 * 51, n / 6 % 6 * 51, n / 36 * 51)
        return RGBColor(red: UInt8(red), green: UInt8(green), blue: UInt8(blue))
    }

    func test_onAnyColorALetterHas4_5To1_andWhilePeopleSolveTheColorIsATint_PROTOCOL12() {
        for ground in GridGround.allCases {
            let (solving, letter) = (DrawnNeed(.solving, on: ground), DrawnNeed(.letter, on: ground))
            let square = ground.board.cell
            for color in colors {
                let shown = color.mixed(toward: square, amount: letter.of(color))
                XCTAssertGreaterThanOrEqual(shown.contrast(with: ground.tokens.ink), 4.5, "\(ground), \(color)")
                let tint = color.mixed(toward: square, amount: solving.of(color))
                XCTAssertGreaterThanOrEqual(tint.contrast(with: ground.tokens.ink), 4.5, "\(ground), \(color)")
                XCTAssertLessThanOrEqual(DrawnNeed.apart(tint, square), DrawnNeed.quiet, "\(ground), \(color)")
            }
            XCTAssertEqual(solving.of(square), 0, "\(ground): a color as quiet by itself is drawn as it is")
            // A square a check marked wrong says more than any of it.
            XCTAssertGreaterThan(DrawnNeed.apart(ground.board.check, square), 1.5 * DrawnNeed.quiet, "\(ground)")
        }
    }

    // MARK: - While a strip plays

    /// A row of three squares, and something dark that crosses the first of them in under a third of a second, 2 s in.
    private func crossing(_ color: String) -> (BoardStrip, DrawnPainter) {
        let drawing = BoardDrawing(
            box: .init(x: 0, y: 0, w: 300, h: 100), paths: ["M0 0 L60 0 L60 100 L0 100 Z"],
            marks: [
                {
                    var mark = BoardMark(.path(0))
                    (mark.x, mark.when) = (.values([-60, 100]), BoardPart(2000 / 6000, 2300 / 6000))
                    mark.see = .values([1, 1, 1, 1, 1, 1, 1, 1, 1, 0])
                    return mark
                }()
            ])
        var there = StripThingChange()
        (there.shown, there.frame) = (1, ArtFrame(x: 0, y: 0, w: 3, h: 1))
        there.colors = BoardColors(day: [color], night: [color])
        var moves = StripThingChange()
        moves.state = 1
        var (first, last) = (StripBoard(), StripBoard())
        first.things["a"] = there
        last.things["a"] = moves
        last.ms = 6000
        let puzzle = GridPuzzle(rows: 1, cols: 3, blocks: [2])
        return (
            BoardStrip(things: [StripThing(id: "a", body: .drawing(drawing))], boards: [first, last]),
            DrawnPainter(
                squares: DrawnSquares(puzzle), things: [DrawnThing(id: "a", body: .drawing(ReadDrawing(drawing)))])
        )
    }

    func test_aSquareIsReadyBeforeAnythingCrossesIt_andComesAndGoesOnce_PROTOCOL12() {
        let (strip, painter) = crossing("#101820")
        let hold = StripHold(strip, painter, on: .studio)
        let measure = DrawnMeasure(painter, on: .studio, .letter)
        let grid = BoardGrid(cols: 3, rows: 1)
        var last: Float = 0
        var ways: [Bool] = []
        for frame in 0...360 {
            let ms = Double(frame) * 1000 / 60
            let held = hold.at(ms)
            // Measured at whole tenths of a second, which is as close as it looks.
            if frame % 6 == 0 {
                XCTAssertGreaterThanOrEqual(held[0] + 1e-4, measure.at(strip.moment(at: ms, on: grid))[0], "\(ms) ms")
            }
            XCTAssertEqual(held[2], 0, "a black square holds no letter")
            XCTAssertLessThan(abs(held[0] - last), 0.035, "nothing flickers")
            if abs(held[0] - last) > 1e-4, ways.last != (held[0] > last) { ways.append(held[0] > last) }
            last = held[0]
        }
        XCTAssertEqual(ways, [true, false])
        XCTAssertEqual(hold.at(1000)[0], 0)
        XCTAssertEqual(hold.at(3500)[0], 0)
    }

    func test_whereNothingThatMovesIsHardToReadOn_itIsMeasuredOnce() {
        let (strip, painter) = crossing("#eef6f2")
        XCTAssertEqual(StripHold(strip, painter, on: .studio).at(2050), [0, 0, 0])
    }
}
