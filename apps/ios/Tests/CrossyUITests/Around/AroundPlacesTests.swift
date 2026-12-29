import CoreGraphics
import XCTest

@testable import CrossyUI

// Where everyone stands when the board steps back: apps/web/src/around/places.test.ts, over every iPhone
// the app supports.

final class AroundPlacesTests: XCTestCase {
    private typealias P = AroundPlaces

    private func ids(_ n: Int) -> [String] { (0..<n).map { "p\($0)" } }

    /// The board's band and a 15 by 15 board in it, on an SE, a 12 mini, a 15, a 17 Pro and a 17 Pro Max.
    private static let phones: [(name: String, board: CGRect, room: CGRect)] = [
        ("SE", 375.0, 667.0, 64.0, 0.0), ("mini", 375, 812, 94, 34), ("15", 393, 852, 103, 34),
        ("Pro", 402, 874, 106, 34), ("Pro Max", 440, 956, 106, 34),
    ].map { phone in
        let layout = SolveLayout.make(
            screen: CGSize(width: phone.1, height: phone.2),
            safeArea: SolveSafeArea(top: phone.3, bottom: phone.4))
        return (phone.0, layout.boardFrame(rows: 15, cols: 15), layout.boardBand)
    }

    func test_everybodyStandsSomewhere_theReaderInTheMiddleOfTheNearEdgeUpToSeven() throws {
        for n in 1...P.most {
            XCTAssertEqual(P.edges(n).reduce(0, +), n, "\(n)")
            let at = P.places(ids(n))
            XCTAssertEqual(at.count, n)
            XCTAssertEqual(Set(at.values).count, n)
            let mine = try XCTUnwrap(at["p0"])
            if n <= 7 {
                XCTAssertEqual(P.spot(mine, CGSize(width: 100, height: 100), out: 10).x, 0, accuracy: 0.001)
            }
            XCTAssertEqual(P.edge(mine), 0)
        }
    }

    func test_twoStandAcrossFromEachOther_andEachFacesTheBoard() throws {
        let at = P.places(["you", "them"])
        let size = CGSize(width: 200, height: 200)
        let you = P.spot(try XCTUnwrap(at["you"]), size, out: 30)
        let them = P.spot(try XCTUnwrap(at["them"]), size, out: 30)
        XCTAssertEqual(you.x, 0, accuracy: 0.001)
        XCTAssertEqual(you.y, 130, accuracy: 0.001)
        XCTAssertEqual(you.turn.truncatingRemainder(dividingBy: 360), 180, accuracy: 0.001)
        XCTAssertEqual(them.x, 0, accuracy: 0.001)
        XCTAssertEqual(them.y, -130, accuracy: 0.001)
        XCTAssertEqual(them.turn.truncatingRemainder(dividingBy: 360), 0, accuracy: 0.001)
    }

    func test_onEveryPhoneNobodyLeavesTheBoardsBand_andNobodyTouches() throws {
        for (name, board, room) in Self.phones {
            for people in [2, 4, 7, 12] {
                let back = try XCTUnwrap(P.stepBack(board: board, room: room, people: people), "\(name) \(people)")
                XCTAssertLessThan(back.size.width, board.width)
                let all = P.places(ids(people)).values.map { walk -> CGPoint in
                    let s = P.spot(walk, back.size, out: back.place * AroundPicture.Stands.here.out)
                    return CGPoint(x: back.middle.x + s.x, y: back.middle.y + s.y)
                }
                let r = back.place / 2
                for (i, one) in all.enumerated() {
                    XCTAssertTrue(
                        room.insetBy(dx: r - 1, dy: r - 1).contains(one), "\(name) \(people): \(one)")
                    for other in all[(i + 1)...] {
                        XCTAssertGreaterThan(hypot(one.x - other.x, one.y - other.y), back.place * 0.98)
                    }
                }
            }
        }
    }

    func test_itDoesNotStepBackWithTooLittleRoom_orOverTwentyFourPeople() {
        let band = Self.phones[4].room
        XCTAssertNil(
            P.stepBack(
                board: CGRect(x: 0, y: 0, width: 300, height: 300),
                room: CGRect(x: 0, y: 0, width: 600, height: 170), people: 4))
        XCTAssertNotNil(P.stepBack(board: band, room: band, people: 24))
        XCTAssertNil(P.stepBack(board: band, room: band, people: 25))
        XCTAssertNil(P.stepBack(board: .zero, room: band, people: 2))
    }

    func test_theShortWayRound() {
        XCTAssertEqual(P.nearest(3.8, to: 0.2), -0.2, accuracy: 0.0001)
        XCTAssertEqual(P.nearest(0.2, to: 3.8), 4.2, accuracy: 0.0001)
        XCTAssertEqual(P.nearest(1, to: 0.5), 1)
    }

    func test_theReaderIsFirstAndTheRestKeepTheirOrder() {
        XCTAssertEqual(P.starting(["a", "b", "c", "d"]) { $0 == "c" }, ["c", "d", "a", "b"])
        XCTAssertEqual(P.starting(["a", "b"]) { _ in false }, ["a", "b"])
    }

    // MARK: - The free colours

    /// None is over another, over anybody or over a name, and a thumb has each to itself.
    func test_theFreeColoursStandClearOfEverything_onEveryPhone() throws {
        for (name, board, room) in Self.phones {
            for people in 1..<12 {
                let walks = ids(people).compactMap { P.places(ids(people))[$0] }
                let back = try XCTUnwrap(P.stepBack(board: board, room: room, people: people))
                let colours = P.colours(12 - people, between: walks, back)
                XCTAssertEqual(colours.count, 12 - people)
                let free = colours.map {
                    P.spot($0.walk, back.size, out: back.free * AroundPicture.Stands.free(0).out)
                }
                let bodies = walks.map { P.spot($0, back.size, out: back.place * AroundPicture.Stands.here.out) }
                // A seat fills 0.86 of its place.
                let (r, body) = (back.free * 0.43, back.place * 0.43)
                for (i, one) in free.enumerated() {
                    for other in free[(i + 1)...] {
                        XCTAssertGreaterThanOrEqual(
                            hypot(one.x - other.x, one.y - other.y), P.finger, "\(name) \(people)")
                    }
                    for (walk, person) in zip(walks, bodies) {
                        let far = hypot(one.x - person.x, one.y - person.y)
                        XCTAssertGreaterThan(far, r + body + 2, "\(name) \(people)")
                        // The far edge of an SE with two there is the one place under a thumb's own width.
                        XCTAssertGreaterThanOrEqual(far, 42, "\(name) \(people)")
                        guard P.edge(walk) % 2 == 1, P.namedAtSides(people, back) else { continue }
                        // Their name's letters, under them and half a place to either side.
                        let top = person.y + back.place / 2 + 3
                        let dx = max(0, abs(one.x - person.x) - back.place / 2)
                        let dy = max(top - one.y, 0, one.y - top - 12)
                        XCTAssertGreaterThan(hypot(dx, dy), r, "\(name) \(people)")
                    }
                }
            }
        }
    }

    func test_theFreeColoursAreSmaller_andComeOutNearestTheReaderFirst_theSameOnEitherSide() throws {
        let (_, board, room) = Self.phones[2]
        let back = try XCTUnwrap(P.stepBack(board: board, room: room, people: 1))
        XCTAssertLessThan(back.free, back.place * 0.75)
        let eleven = P.colours(11, between: [try XCTUnwrap(P.places(["you"])["you"])], back)
        for i in 0..<5 {
            XCTAssertEqual(eleven[i].after, eleven[10 - i].after, accuracy: 1e-6)
            XCTAssertLessThan(eleven[i].after, eleven[i + 1].after)
        }
        XCTAssertEqual(eleven[0].after, 0, accuracy: 1e-6)
        XCTAssertEqual(eleven[5].after, 1, accuracy: 1e-6)
        XCTAssertEqual([eleven[0].side, eleven[10].side], [1, -1])
        XCTAssertEqual(P.colours(0, between: [0.4], back), [])
    }

    // MARK: - The ones still to come

    func test_anOutlineHasAPlaceOnlyWhereItCostsThePeopleNothing() throws {
        for (name, board, room) in Self.phones {
            XCTAssertEqual(P.outlines(board: board, room: room, people: 3, toCome: 9), 9, "a crew of twelve, \(name)")
            XCTAssertEqual(
                P.stepBack(board: board, room: room, people: 12), P.stepBack(board: board, room: room, people: 3))
        }
        let (_, board, room) = Self.phones[1]
        let some = P.outlines(board: board, room: room, people: 13, toCome: 11)
        XCTAssertTrue(some > 0 && some < 11, "\(some)")
        XCTAssertEqual(P.outlines(board: board, room: room, people: 24, toCome: 5), 0)
        XCTAssertEqual(
            P.outlines(board: board, room: CGRect(x: 0, y: 0, width: 375, height: 170), people: 1, toCome: 5), 0)
    }

    func test_aTakenColourChangesOverWithTheOneGivenUp_andNothingElseMoves() {
        let before = P.standing([], free: [0, 1, 2, 3])
        XCTAssertEqual(before.sorted(), [0, 1, 2, 3])
        let after = P.standing(before, free: [0, 1, 3, 9])
        XCTAssertEqual(after, before.map { $0 == 2 ? 9 : $0 })
        // Somebody came in and took one: they stand afresh.
        XCTAssertEqual(P.standing(after, free: [0, 1, 3]), P.wheel.filter { [0, 1, 3].contains($0) })
    }
}
