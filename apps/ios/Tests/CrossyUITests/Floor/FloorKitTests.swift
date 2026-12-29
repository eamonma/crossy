#if canImport(Metal)
    import CrossyFloor
    import Metal
    import SwiftUI
    import XCTest
    import simd

    @testable import CrossyUI

    /// What the floor is drawn with: compiled once however many ask, made again after it failed, done without where
    /// it is only finish, and never silent about what went wrong.
    @MainActor
    final class FloorKitTests: XCTestCase {
        private func device() throws -> any MTLDevice {
            guard let device = MTLCreateSystemDefaultDevice() else { throw XCTSkip("no Metal device") }
            guard !device.name.contains("Paravirtual") else { throw XCTSkip("not a whole Metal device") }
            return device
        }
        private static let all = [
            "library", "ground", "shade", "slab", "solid", "thrown", "figure", "copy", "gem", "field", "blocks", "edge",
            "caustic", "kept", "soft", "under", "plate", "ice", "lid", "veil",
            "wall",
        ]

        /// The picture on the crew's page and the floor itself both ask, the one while the other waits.
        func test_warmedByTwoAtOnce_itIsCompiledOnce_andBothDraw() async throws {
            let device = try device()
            FloorKit.forget(device)
            let (one, two) = (try XCTUnwrap(FloorRenderer(device: device)), try XCTUnwrap(FloorRenderer(device: device)))
            async let first: Void = one.warm()
            async let second: Void = two.warm()
            _ = try await (first, second)
            XCTAssertTrue(one.isReady && two.isReady)
            XCTAssertTrue(one.kit === two.kit)
            await one.kit.finished()
            XCTAssertEqual(one.kit.steps.steps.map(\.name).sorted(), Self.all.sorted(), "each once")
            XCTAssertTrue(one.kit.steps.steps.allSatisfy { $0.error == nil })
        }

        func test_whoeverAskedAndWentAway_doesNotTakeItFromTheNext() async throws {
            let device = try device()
            FloorKit.forget(device)
            let gone = try XCTUnwrap(FloorRenderer(device: device))
            let asking = Task { try await gone.warm() }
            await Task.yield()
            asking.cancel()
            let next = try XCTUnwrap(FloorRenderer(device: device))
            try await next.warm()
            XCTAssertTrue(next.isReady)
        }

        func test_shadersThatDoNotCompile_throw_andSayWhy_andTheNextKitIsWhole() async throws {
            let device = try device()
            let broken = FloorKit(device, source: "not a shader")
            let renderer = try XCTUnwrap(FloorRenderer(device: device, kit: broken))
            do {
                try await renderer.warm()
                XCTFail("it cannot be ready")
            } catch {}
            XCTAssertFalse(renderer.isReady)
            let steps = broken.steps.steps
            XCTAssertEqual(steps.map(\.name), ["library", "library, 3.1"], "both ways of reading them were tried")
            XCTAssertTrue(steps.allSatisfy { $0.error?.isEmpty == false })
            try await XCTUnwrap(FloorRenderer(device: device)).warm()
        }

        /// The oldest rules this app can be compiled by read them too.
        func test_theShadersCompileByTheOldestRulesToo() async throws {
            let options = MTLCompileOptions()
            options.languageVersion = .version3_1
            options.optimizationLevel = .size
            let library = try await device().makeLibrary(source: FloorShaders.source, options: options)
            XCTAssertGreaterThan(library.functionNames.count, 20)
        }

        /// A phone that cannot make the finish still has a floor.
        func test_withoutTheFinish_itDraws_andOneThatIsNeededIsNamed() async throws {
            let device = try device()
            func kit(without names: [String]) -> FloorKit {
                FloorKit(
                    device,
                    source: names.reduce(FloorShaders.source) {
                        $0.replacingOccurrences(of: "fragment float4 \($1)(", with: "fragment float4 \($1)_gone(")
                    })
            }
            let plain = kit(without: ["edge_f", "caustic_f", "kept_f", "soft_f", "under_f", "plate_f"])
            let renderer = try XCTUnwrap(FloorRenderer(device: device, kit: plain))
            try await renderer.warm()
            await plain.finished()
            XCTAssertFalse(plain.gathers)
            XCTAssertEqual(plain.steps.steps.filter { $0.error != nil }.map(\.name), ["edge", "caustic", "kept", "soft", "under", "plate"])
            let laid = FloorFixture.laid(3)
            for isDark in [false, true] {
                let look = FloorLook(isDark ? .observatory : .studio)
                renderer.dress(look)
                renderer.lay(laid.puzzles, chairs: FloorFixture.chairs)
                let world = FloorGlimpse.posed(laid, look: look, size: SIMD2(200, 200))
                let image = await FloorGlimpse.image(of: world, by: renderer, scale: 1)
                XCTAssertNotNil(image)
            }
            let bare = kit(without: ["gem_f"])
            do {
                try await bare.ready()
                XCTFail("there is no floor without a crystal")
            } catch { XCTAssertEqual(error as? FloorKit.Wrong, .noFunction("gem_f")) }
        }

        /// The label that said why had no place on the screen when it was made before the floor had a size.
        func test_whatWentWrongIsSaidOnTheScreen() throws {
            #if DEBUG
                var counts = FloorTimes.Counts()
                counts.error = "the chip was lost"
                let lines = FloorStepsReadout.lines(
                    notes: ["renderer 0.01 s"], steps: [.init(name: "gem", seconds: 1.5, error: "it would not")],
                    missing: [.shaders], link: nil, seats: (2, 0), size: .zero, drawnAt: 1, counts: counts)
                XCTAssertEqual(
                    lines,
                    [
                        "renderer 0.01 s", "gem 1.50 s FAILED: it would not", "missing: shaders", "link: none, 0 by 0 at 1.0",
                        "seats: 2, 0 on the screen",
                        "frames: 0 asked, 0 whole, 0 seen, 0 broken", "last error: the chip was lost",
                    ])
                let renderer = ImageRenderer(content: FloorStepsReadout(steps: lines).frame(width: 400))
                let image = try XCTUnwrap(renderer.cgImage)
                XCTAssertGreaterThan(image.height, 40)
                XCTAssertEqual(image.width, 400)
            #endif
        }

        func test_theListHasEveryPuzzleTheFloorWouldHave_theLastSolvedFirst() {
            let tiles = FloorFixture.answer(10).tiles
            XCTAssertEqual(FloorList.rows(tiles).map(\.number), Array((1...10).reversed()))
            XCTAssertEqual(tiles[3]?.solved.face, tiles[3]?.face)
        }
    }
#endif
