import XCTest

@testable import CrossySlop

// The snake's rules, case for case with apps/web/src/slop/snake/snake.test.ts.

final class SnakeTests: XCTestCase {
    /// Patterns the builder has settled on: black squares alone.
    private static let patterns: [[String]] = [
        ["....#...#", ".........", ".........", "...#.....", "#...#...#", ".....#...", ".........", ".........", "#...#...."],
        ["###......", ".........", ".........", ".........", "#.......#", ".........", ".........", ".........", "......###"],
        ["....#....", "....#....", "....#....", ".....#...", "#.......#", "...#.....", "....#....", "....#....", "....#...."],
        [
            "...#.....#.....", "...#.....#.....", "...#.....#.....", "...#...#...#...", ".....#.....#...", "###..........##",
            "......#...#....", "....#.....#....", "....#...#......", "##..........###", "...#.....#.....", "...#...#...#...",
            ".....#.....#...", ".....#.....#...", ".....#.....#...",
        ],
    ]
    private final class Dice {
        var dice: SlopDice
        init(_ seed: UInt32) { dice = SlopDice(seed) }
        func roll() -> Double { dice.roll() }
    }

    private func snake(_ cells: [Int], _ way: SnakeWay, walls: Set<Int> = [], food: [Snake.Food] = []) -> Snake {
        var snake = Snake(size: 5, walls: walls, roll: Dice(1).roll)
        snake.cells = cells
        snake.way = way
        snake.food = food
        return snake
    }

    func test_itWrapsRoundAtEveryEdge() {
        let open = snake([12], .up)
        XCTAssertEqual(open.ahead(2, .up), 22)
        XCTAssertEqual(open.ahead(22, .down), 2)
        XCTAssertEqual(open.ahead(5, .left), 9)
        XCTAssertEqual(open.ahead(9, .right), 5)
    }

    func test_itBeginsWhereNoFirstSwipeMeetsAWallSoon() {
        for mask in Self.patterns {
            let snake = Snake(size: mask.count, walls: SlopPattern.blocks(mask), roll: Dice(1).roll)
            XCTAssertFalse(snake.walls.contains(snake.cells[0]))
            for way in SnakeWay.allCases { XCTAssertGreaterThanOrEqual(snake.run(snake.cells[0], way), 2) }
        }
    }

    func test_itDoesNotMoveUntilTheFirstSwipe() {
        var still = Snake(size: 5, walls: [], roll: Dice(1).roll)
        let before = still
        still.step(roll: Dice(1).roll)
        XCTAssertEqual(still, before)
    }

    func test_itGrowsByOneForATreat_andRemembersItsBest() {
        var snake = snake([12, 11, 10], .right, food: [.init(cell: 13, treat: .ham)])
        snake.step(roll: Dice(1).roll)
        snake.food = [.init(cell: 0, treat: .can)]
        snake.step(roll: Dice(1).roll)
        XCTAssertEqual(snake.cells.count, 4)
        XCTAssertEqual(snake.best, 4)
        XCTAssertEqual(snake.eaten, 1)
    }

    func test_itCannotTurnBackOnItself() {
        var snake = snake([12, 11, 10], .right)
        XCTAssertFalse(snake.turn(.left))
        XCTAssertEqual(snake.turns, [])
    }

    func test_itWaitsOneStepAtAWall_thenLosesItsLengthAndGoesOn() {
        var snake = snake([12, 11, 10, 5], .right, walls: [13])
        snake.step(roll: Dice(1).roll)
        XCTAssertTrue(snake.isStalled)
        XCTAssertEqual(snake.cells.count, 4)
        snake.step(roll: Dice(1).roll)
        XCTAssertEqual(snake.crashes, 1)
        XCTAssertEqual(snake.cells, [12])
        snake.step(roll: Dice(1).roll)
        XCTAssertNotEqual(snake.cells[0], 12)
    }

    func test_itShrinksToItsHeadWhenItMeetsItself_andGoesOnTheSameWay() {
        var snake = snake([12, 7, 8, 13, 18, 17, 16], .right)
        snake.step(roll: Dice(1).roll)
        XCTAssertEqual(snake.crashes, 1)
        XCTAssertEqual(snake.cells, [12])
        XCTAssertEqual(snake.way, .right)
    }

    func test_itKeepsATurnMadeTooEarlyUntilThereIsRoomForIt() {
        var snake = snake([12], .right, walls: [7])
        snake.turn(.up)
        snake.step(roll: Dice(1).roll)
        XCTAssertEqual(snake.cells[0], 13)
        snake.step(roll: Dice(1).roll)
        XCTAssertEqual(snake.cells[0], 8)
    }

    func test_itIsNeverPutOnAWall_andNoTreatIsEither() {
        for mask in Self.patterns {
            let dice = Dice(UInt32(mask.count))
            var snake = Snake(size: mask.count, walls: SlopPattern.blocks(mask), roll: dice.roll)
            for _ in 0..<400 {
                snake.turn(SnakeWay.allCases[Int(dice.roll() * 4)])
                snake.step(roll: dice.roll)
                XCTAssertFalse(snake.walls.contains(snake.cells[0]))
                for food in snake.food { XCTAssertFalse(snake.walls.contains(food.cell)) }
            }
        }
    }
}
