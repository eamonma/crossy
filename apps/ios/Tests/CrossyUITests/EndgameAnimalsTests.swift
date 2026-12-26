import CrossyDesign
import CrossyProtocol
import Foundation
import ImageIO
import XCTest

@testable import CrossyUI

// The titles' porcelain animals (owner ruling 2026-12-19, ENDGAME.md 5.9): one for each of the 28
// kinds. Each is thrown from the deed's last tile and glazed clear at the name: white porcelain, in
// no one's colour; the veto stays bisque. A title with no squares brings its own spare tile. At rest each
// stands at four fifths size on the free black square nearest its deed (the nearest the middle
// for a title with no squares), never over a letter; with no black square free, on a shelf under
// the board. The Marquee bills them rarest first.

final class EndgameAnimalsTests: XCTestCase {
    private typealias A = EndgameAnimals

    private func title(_ kind: String, _ ids: [String], _ cells: [Int]) -> EndgameTitle {
        EndgameTitle(
            kind: kind, userIds: ids, atSeconds: 10, cells: cells,
            name: EndgameSentence(key: "\(kind).name", args: [:]),
            line: EndgameSentence(key: "\(kind).line", args: [:]))
    }

    // MARK: - The 28

    func test_everyKindHasItsAnimal_asTheManifestSays() {
        XCTAssertEqual(A.kinds.count, 28)
        XCTAssertEqual(A.kinds["proofreader"]?.animal, "owl")
        XCTAssertEqual(A.kinds["full-house"]?.squares, true, "each person's first square")
        XCTAssertEqual(A.kinds["slow-cooker"]?.squares, true, "each sitting's first square")
        XCTAssertEqual(A.kinds["slow-burn"]?.squares, true, "its longest sitting's first and last")
        XCTAssertEqual(A.kinds["veto"]?.squares, true, "the wrong squares when it was voted down")
        XCTAssertEqual(A.kinds["blitz"]?.squares, true, "the first and last squares")
        XCTAssertEqual(A.kinds.filter { !$0.value.glazes }.map(\.key), ["veto"])
        XCTAssertNil(A.kinds["a-kind-from-the-future"])
    }

    // MARK: - Where each rests

    /// A 5 by 5 with blocks at 4, 10 and 22.
    private let blocks: Set<Int> = [4, 10, 22]

    func test_eachRestsOnTheFreeBlackSquareNearestItsDeed_neverOnALetter() {
        let spots = A.rest(deeds: [[0, 1, 2, 3]], cols: 5, rows: 5, blocks: blocks)
        // The deed's last square is 3 (row 0, col 3): 4 is one away.
        XCTAssertEqual(spots, [.block(4)])
    }

    func test_twoTitlesNeverShareABlackSquare() {
        let spots = A.rest(deeds: [[3], [3]], cols: 5, rows: 5, blocks: blocks)
        XCTAssertEqual(spots[0], .block(4))
        XCTAssertNotEqual(spots[1], .block(4))
        XCTAssertEqual(Set(spots).count, 2)
    }

    func test_aTieGoesToTheEarlierSquare() {
        // From 12 (row 2, col 2): 10 is two away, 22 is two away.
        XCTAssertEqual(A.rest(deeds: [[12]], cols: 5, rows: 5, blocks: [10, 22]), [.block(10)])
    }

    func test_aTitleWithNoSquaresRestsNearestTheMiddle() {
        XCTAssertEqual(A.rest(deeds: [[]], cols: 5, rows: 5, blocks: [0, 11, 24]), [.block(11)])
    }

    func test_aTitleWithNoSquaresWaitsForTheTitlesWithSquares() {
        // Sent first, the squareless title would take the middle's block; it waits, so the deed
        // beside that block keeps it.
        XCTAssertEqual(
            A.rest(deeds: [[], [11]], cols: 5, rows: 5, blocks: [12, 0]), [.block(0), .block(12)])
    }

    func test_aKindWithNoAnimalStandsNowhere_andTakesNothing() {
        XCTAssertEqual(A.rest(deeds: [nil, [3]], cols: 5, rows: 5, blocks: [4]), [nil, .block(4)])
    }

    func test_withNoBlackSquareFree_theyStandOnAShelfUnderTheBoard() {
        XCTAssertEqual(A.rest(deeds: [[0], [1]], cols: 5, rows: 5, blocks: []), [.shelf(0), .shelf(1)])
        XCTAssertEqual(
            A.rest(deeds: [[0], [1], [2]], cols: 5, rows: 5, blocks: [4]), [.block(4), .shelf(0), .shelf(1)])
    }

    // MARK: - The Marquee

    func test_theMarqueeBillsTheRarestFirst_theLeadAndTheRest() {
        // The reveal plays the rarest last, so the Marquee reads it back to front.
        XCTAssertEqual(A.marquee(count: 4), [3, 2, 1, 0])
        XCTAssertEqual(A.marquee(count: 0), [])
        let phone = A.marqueeOnPhone(count: 4)
        XCTAssertEqual(phone.lead, 3)
        XCTAssertEqual(phone.more, [2, 1, 0])
        XCTAssertNil(A.marqueeOnPhone(count: 0).lead)
    }

    // MARK: - The glaze

    /// The colour of a pixel of `image`, as 0 to 255 components, unpremultiplied.
    private func pixel(_ image: CGImage, _ x: Int, _ y: Int) -> (r: Double, g: Double, b: Double, a: Double) {
        var px = [UInt8](repeating: 0, count: 4)
        let ctx = CGContext(
            data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(image, in: CGRect(x: -x, y: -(image.height - 1 - y), width: image.width, height: image.height))
        let a = Double(px[3])
        guard a > 0 else { return (0, 0, 0, 0) }
        return (Double(px[0]) * 255 / a, Double(px[1]) * 255 / a, Double(px[2]) * 255 / a, a)
    }

    /// Every solid pixel of a sprite, eyes and all.
    private func solid(_ image: CGImage) -> [(r: Double, g: Double, b: Double)] {
        var out: [(r: Double, g: Double, b: Double)] = []
        for y in stride(from: 0, to: image.height, by: 4) {
            for x in stride(from: 0, to: image.width, by: 4) {
                let p = pixel(image, x, y)
                if p.a > 250 { out.append((p.r, p.g, p.b)) }
            }
        }
        return out
    }

    func test_atTheNameAnAnimalTurnsWhite_inNoOnesColour() throws {
        for kind in ["sprinter", "seesaw", "hunt"] {
            let bisque = solid(try XCTUnwrap(KilnSprites.shared.animal(kind, pour: 0, px: 128)))
            let white = solid(try XCTUnwrap(KilnSprites.shared.animal(kind, pour: 1, px: 128)))
            func mean(_ ps: [(r: Double, g: Double, b: Double)]) -> Double {
                ps.map { ($0.r + $0.g + $0.b) / 3 }.reduce(0, +) / Double(ps.count)
            }
            XCTAssertGreaterThan(mean(white), mean(bisque) + 10, "\(kind) is lit up by its glaze")
            for p in white {
                XCTAssertLessThan(max(p.r, p.g, p.b) - min(p.r, p.g, p.b), 32, "\(kind) has a colour")
            }
        }
    }

    func test_theVetoStaysBisque_andAnUnknownKindDrawsNothing() throws {
        let before = solid(try XCTUnwrap(KilnSprites.shared.animal("veto", pour: 0, px: 64)))
        let after = solid(try XCTUnwrap(KilnSprites.shared.animal("veto", pour: 1, px: 64)))
        XCTAssertEqual(before.map(\.r), after.map(\.r))
        XCTAssertNil(KilnSprites.shared.animal("a-kind-from-the-future", pour: 0, px: 64))
    }

    func test_theAmberGuardFiresTheOchrePlayerTowardUmber_neverTheHouseGold() {
        let ochre = CrossyDesign.IdentityRoster.ochre.darkGround
        let fired = KilnColor.guarded(ochre)
        XCTAssertNotEqual(fired, ochre)
        XCTAssertLessThan(fired.relativeLuminance, ochre.relativeLuminance, "deeper, toward umber")
        let teal = CrossyDesign.IdentityRoster.teal.darkGround
        XCTAssertEqual(KilnColor.guarded(teal), teal, "only the ochre player is guarded")
    }

    // MARK: - The assets ship in the catalog

    private static let catalog: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("Sources/CrossyUI/Resources/Animals.xcassets")

    func test_theCatalogCarriesNoOtherStill() throws {
        let sets = try FileManager.default.contentsOfDirectory(atPath: Self.catalog.path)
            .filter { $0.hasSuffix(".dataset") }
        XCTAssertEqual(sets.count, A.kinds.count * A.Part.allCases.count)
    }

    func test_theCatalogCarriesEveryKind_256px_andTheThrownSheet() throws {
        for kind in A.kinds.keys {
            for part in A.Part.allCases {
                let url = Self.catalog.appendingPathComponent("\(kind)-\(part.rawValue).dataset")
                    .appendingPathComponent("\(kind)-\(part.rawValue).webp")
                let data = try Data(contentsOf: url)
                let source = try XCTUnwrap(CGImageSourceCreateWithData(data as CFData, nil))
                let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil), "\(kind) \(part)")
                if part == .thrown {
                    XCTAssertEqual(image.width, A.thrown.px * A.thrown.columns)
                    XCTAssertEqual(image.height, A.thrown.px * A.thrown.rows)
                } else {
                    XCTAssertEqual(image.width, 256)
                }
            }
        }
    }
}
