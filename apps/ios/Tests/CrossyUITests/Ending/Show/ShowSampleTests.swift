#if DEBUG
    import CrossyProtocol
    import XCTest

    @testable import CrossyUI

    /// The lab's puzzles that end with a show (debug builds only), and every show as this app draws it.
    final class ShowSampleTests: XCTestCase {
        func test_theyAreTheWebsitesOwn() throws {
            let root = (0..<7).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
            let website = try Data(contentsOf: root.appendingPathComponent("apps/web/src/demo/shows.json"))
            XCTAssertEqual(
                SentJSON(Data(ShowFiles.all.utf8)), SentJSON(website), "pnpm --filter @crossy/ios show-samples")
        }

        func test_eachIsARoomWithOneLetterToGo_thatEndsWithItsShow() throws {
            XCTAssertEqual(
                ShowSample.all.map(\.rawValue),
                ["bees", "beesLean", "clocks", "clocks2", "goose", "goose2", "pirates", "pirates2"])
            for sample in ShowSample.all {
                let named = EndingSamples.requested(sample.arguments(solved: false))
                XCTAssertEqual(named?.rawValue, sample.rawValue)
                XCTAssertEqual(named?.lines, sample.lines)
                XCTAssertNotNil(EndingAnswer(sample.ending).show, sample.rawValue)
                XCTAssertFalse(sample.room.words.isEmpty)
                XCTAssertTrue(sample.room.words.allSatisfy { $0.text != nil }, sample.rawValue)
            }
            XCTAssertEqual(EndingSamples.requested(["-demoDressed", "lanterns"])?.rawValue, "lanterns")
            XCTAssertNil(EndingSamples.requested(["-demoDressed", "nobody"]))
        }

        private func part(_ sample: ShowSample) throws -> ShowPart {
            ShowPart(
                try XCTUnwrap(EndingAnswer(sample.ending).show), letters: sample.solution, on: sample.room.puzzle)
        }

        func test_eachIsTheBoardAtItsFirstMomentAndItsLast_PROTOCOL12() throws {
            for sample in ShowSample.all {
                let part = try part(sample)
                let painter = part.painter(on: .studio)
                XCTAssertTrue(painter.moment(at: 0).isRest, sample.rawValue)
                XCTAssertTrue(painter.moment(at: part.length).isRest, sample.rawValue)
            }
        }

        #if canImport(AppKit)
            /// At the moments that the website's own pictures were taken. Written when `DRESSED_STILLS` names a folder.
            @MainActor
            func test_stills() throws {
                guard Pixels.stills != nil else { throw XCTSkip("DRESSED_STILLS names no folder") }
                for sample in ShowSample.all {
                    let part = try part(sample)
                    for ground in [GridGround.studio, .observatory] {
                        let painter = part.painter(on: ground)
                        for (i, ms) in [0.0, 2400, 4900, 7900, 10200, 12200].enumerated() {
                            try ShowRig.pixels(painter, ms, side: 378, air: 6, scale: 3).write(
                                "\(sample.rawValue)-\(ground.isDark ? "night" : "day")-\(i)")
                        }
                    }
                }
            }
        #endif
    }
#endif
