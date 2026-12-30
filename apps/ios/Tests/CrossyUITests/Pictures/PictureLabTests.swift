#if DEBUG
    import XCTest

    @testable import CrossyUI

    /// The lab's link and its three pictures (debug builds only).
    final class PictureLabTests: XCTestCase {
        func test_theLinkSetsAndClearsTheSwitch_andOtherLinksPassBy() throws {
            let name = "PictureLabTests.\(UUID().uuidString)"
            let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
            defer { defaults.removePersistentDomain(forName: name) }
            PictureLab.apply(URL(string: "crossy://debug?boardPictures=1")!, to: defaults)
            XCTAssertTrue(defaults.bool(forKey: PictureLab.key))
            PictureLab.apply(URL(string: "crossy://debug?floor=0")!, to: defaults)
            PictureLab.apply(URL(string: "crossy://debug?boardPictures=maybe")!, to: defaults)
            XCTAssertTrue(defaults.bool(forKey: PictureLab.key))
            PictureLab.apply(URL(string: "crossy://debug?boardPictures=0")!, to: defaults)
            XCTAssertNil(defaults.object(forKey: PictureLab.key))
        }

        /// One passes the grid by so little that the board opens fitted to it, and one by so much that it does not.
        @MainActor
        func test_twoOfThemPassTheGrid_oneByALittleAndOneByFourSquaresAndMore() {
            let puzzle = GridPuzzle(rows: 15, cols: 15, blocks: [])
            func reach(_ one: PictureLab) -> BoardReach { one.pictures(on: puzzle).reach }
            XCTAssertEqual(reach(.rings), .none)
            XCTAssertEqual(reach(.leaves), .none)
            let near = reach(.night)
            XCTAssertLessThan(max(near.left, near.right, near.top, near.bottom), GridModule.unit / 2)
            let far = reach(.border)
            XCTAssertGreaterThanOrEqual(min(far.left, far.right, far.top, far.bottom), 4 * GridModule.unit)
            XCTAssertEqual(Set([far.left, far.right, far.top, far.bottom]).count, 4, "unevenly")
        }

        @MainActor
        func test_eachPictureComesToTheBoard_andTheirLaunchLinesNameThem() async throws {
            let puzzle = GridPuzzle(rows: 15, cols: 15, blocks: [0, 1, 112, 223, 224])
            var veils: [PictureLab: Double] = [:]
            for one in PictureLab.allCases {
                XCTAssertEqual(PictureLab.requested(one.arguments), one)
                let pictures = one.pictures(on: puzzle)
                await pictures.prepare(on: .studio, isPlain: false, displayScale: 3)
                let art = try XCTUnwrap(pictures.art(on: .studio), one.rawValue)
                XCTAssertEqual(art.pictures.count, 1)
                veils[one] = art.veil
            }
            // The one on the black squares alone asks for no veil, and the dark one for a strong one.
            XCTAssertEqual(veils[.rings], 0)
            XCTAssertGreaterThan(try XCTUnwrap(veils[.night]), 0.3)
        }
    }
#endif
