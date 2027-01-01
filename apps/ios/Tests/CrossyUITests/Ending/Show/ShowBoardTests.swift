#if canImport(AppKit)
    import CoreText
    import CrossyDesign
    import CrossyProtocol
    import CrossyStage
    import XCTest

    @testable import CrossyUI

    /// A show as it is drawn over the solved board, to pixels (PROTOCOL.md section 12, "Playing one").
    @MainActor
    final class ShowBoardTests: XCTestCase {
        private let rows = ["CAT", "O#A", "WEB"]
        private let unit: CGFloat = 120
        private func rig(_ events: String, props: String = "[]", rebus: [Int: String] = [:]) -> ShowRig {
            ShowRig(rows, #"{"props":\#(props),"events":[\#(events)],"home":5}"#, rebus: rebus)
        }
        private func apart(_ one: CrossyDesign.RGBColor, _ other: CrossyDesign.RGBColor) -> Double {
            DrawnNeed.apart(one, other)
        }

        /// With everything on the three sheets, and with nothing but the board.
        func test_theSquaresItDrawsAreTheBoardsOwn_soNothingJumps_PROTOCOL12() {
            // The second has black squares that touch, and some at its edge.
            for (ground, rows) in [
                (GridGround.studio, rows), (.observatory, rows), (.studio, ["CAT", "##A", "WE#"]), (.observatory, ["CAT", "##A", "WE#"]),
            ] {
                // Every letter and its square is drawn, a hair from its own size, and the black square over them.
                let painter = ShowRig(
                    rows, #"{"props":[],"events":[{"at":1,"for":0,"who":["letters"],"size":1.001}],"home":5}"#
                ).painter(ground)
                let (rest, drawn) = (ShowRig.pixels(painter, 0), ShowRig.pixels(painter, 2000))
                XCTAssertEqual(painter.moment(at: 2000).floor.count, 9)
                var most = 0.0
                for x in stride(from: CGFloat(2), to: 358, by: 3) {
                    for y in stride(from: CGFloat(2), to: 358, by: 3) {
                        most = max(most, apart(rest.at(x, y), drawn.at(x, y)))
                    }
                }
                XCTAssertLessThan(most, 0.12, "\(ground)")
            }
        }

        /// The board that people solved on, and the show's first moment over it.
        func test_itsFirstMomentIsTheRoomsOwnBoard_PROTOCOL12() {
            let room = DressedRoom(.moonrise, completed: true)
            let part = ShowPart(
                StageShow(props: [], events: [], home: 2, still: 1), letters: room.sample.solution, on: room.puzzle)
            for ground in [GridGround.studio, .observatory] {
                let side: CGFloat = 390
                let scale = side / (15 * GridModule.unit)
                let own = Pixels(
                    room.board(nil, ground, camera: GridCamera(scale: scale, offset: .zero)),
                    CGSize(width: side, height: side), scale: 2, dark: ground.isDark)
                let first = ShowRig.pixels(part.painter(on: ground), 0, side: side)
                // Bee stands in this word, and her color with her.
                let bees = room.puzzle.wordCells(through: 94, isAcross: true)
                var all: [Double] = []
                for x in stride(from: CGFloat(1), to: side - 1, by: 1.5) {
                    for y in stride(from: CGFloat(1), to: side - 1, by: 1.5) where !bees.contains(Int(y / 26) * 15 + Int(x / 26)) {
                        all.append(apart(own.at(x, y), first.at(x, y)))
                    }
                }
                XCTAssertLessThan(all.reduce(0, +) / Double(all.count), 0.02, "\(ground)")
                // A Mac draws the room's letters a little heavier, and their edges are all that may differ.
                XCTAssertLessThan(Double(all.filter { $0 > 0.15 }.count) / Double(all.count), 0.035, "\(ground)")
                // The line between two black squares, and the board's frame.
                for (x, y) in [(130, 13), (143, 26), (1, 100), (200, 1)] as [(CGFloat, CGFloat)] {
                    XCTAssertLessThan(apart(own.at(x, y), first.at(x, y)), 0.05, "\(ground), \(x) \(y)")
                }
            }
        }

        func test_aBlackSquareOpensItsEyes() {
            let now = rig(#"{"at":1,"for":0.2,"who":["square 1 1"],"eyes":1,"look":[2,1]}"#).pixels(2000)
            let middle = CGPoint(x: 1.5 * unit, y: 1.45 * unit)
            XCTAssertGreaterThan(now.at(middle.x - 0.34 * unit, middle.y).relativeLuminance, 0.7)
            XCTAssertLessThan(now.at(middle.x - 0.22 * unit + 0.1 * unit, middle.y).relativeLuminance, 0.1)
        }

        func test_theDarkLiesOnTheBoardAlone_andATorchShinesThroughIt() {
            let now = rig(#"{"at":1,"for":0.2,"dark":1,"torch":[2,2,1]}"#).pixels(3000, air: 60)
            XCTAssertLessThan(now.at(60 + 0.1 * unit, 60 + 0.5 * unit).relativeLuminance, 0.1)
            XCTAssertGreaterThan(now.at(60 + 2.15 * unit, 60 + 2.15 * unit).relativeLuminance, 0.8)
            XCTAssertLessThan(apart(now.at(20, 60 + 0.5 * unit), GridGround.studio.tokens.canvas), 0.01)
        }

        func test_whatPassesTheGridIsSeenWhereThereIsRoom_PROTOCOL12() {
            let red = ##"[{"id":"a","at":[-1,0],"shapes":[{"path":"M0 0 L1 0 L1 1 L0 1 Z","color":"#ff0000"}]}]"##
            let now = rig(#"{"at":1,"for":0.2,"who":["a"],"see":1}"#, props: red).pixels(2000, air: 60)
            XCTAssertLessThan(apart(now.at(30, 90), CrossyDesign.RGBColor(red: 255, green: 0, blue: 0)), 0.02)
        }

        func test_aRebusSquareShowsAllOfItsLetters() throws {
            let painter = rig(
                #"{"at":1,"for":0.2,"who":["letter 0 0"],"to":[1,1],"paper":1}"#, rebus: [0: "HEART"]
            ).painter()
            guard case .letter(_, _, let paper?) = painter.moment(at: 2000).over[0].what else { return XCTFail() }
            let (one, all) = (ShowFaces.outline("H", paper.face), ShowFaces.outline("HEART", paper.face))
            XCTAssertGreaterThan(all.boundingBox.height, 0)
            XCTAssertGreaterThan(all.boundingBox.width, one.boundingBox.width, "two lines of them")
            XCTAssertLessThan(all.boundingBox.width, GridModule.unit * 0.92, "inside the scrap")
        }

        /// The website's, and each is there.
        func test_theFacesAreTheWebsitesOwn() throws {
            let root = (0..<7).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
            let folder = root.appendingPathComponent("apps/ios/Sources/CrossyUI/Resources/Show")
            for name in try FileManager.default.contentsOfDirectory(atPath: folder.path) where !name.hasPrefix(".") {
                XCTAssertEqual(
                    try Data(contentsOf: folder.appendingPathComponent(name)),
                    try Data(contentsOf: root.appendingPathComponent("packages/slop/src/node/faces/\(name)")), name)
            }
            XCTAssertEqual(
                StageFace.allCases.map { CTFontCopyPostScriptName(ShowFaces.font($0, 24)!) as String }.map {
                    String($0.prefix { $0 != "-" })
                }, ["Newsreader", "Anton", "GeistMono", "BowlbyOne", "Newsreader", "SchibstedGrotesk"])
        }
    }
#endif
