import CoreGraphics
import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

// The gates around Crosstopher on iOS: when he wakes on the board (once per game, at a finish seen
// live, never under Reduce Motion), his moments on Welcome, the header lamp's grace on a real clock,
// and the plate sets the app bundles (the web's own files, byte for byte).

@MainActor
final class CrosstopherGateTests: XCTestCase {
    // MARK: - The finish wake (INV-3)

    /// A 5 by 3 board, one block at the end of the first row.
    private let cols = 5
    private let blocks: Set<Int> = [4]

    func test_aLiveFinishWakesTheBlockBesideTheFinishingSquareOnce_INV3() {
        let model = FinishWakeModel()
        model.observeEdge(finalCell: 3, reduceMotion: false, cols: cols, blocks: blocks, now: 100)
        XCTAssertEqual(model.wake?.block, 4)
        XCTAssertEqual(model.wake?.cell, 3)
        XCTAssertEqual(model.startedAt, 100)
        XCTAssertEqual(model.plays, 1)
        // The square is on his left, level with him.
        XCTAssertLessThan(model.wake!.gaze.x, -0.5)
        // A second edge in the same room never wakes him again.
        model.finish()
        model.observeEdge(finalCell: 3, reduceMotion: false, cols: cols, blocks: blocks, now: 200)
        XCTAssertNil(model.wake)
        XCTAssertEqual(model.plays, 1)
    }

    func test_aFinishLearnedFromASnapshotNamesNoSquareAndHeSleeps_INV3() {
        let model = FinishWakeModel()
        model.observeEdge(finalCell: nil, reduceMotion: false, cols: cols, blocks: blocks)
        XCTAssertNil(model.wake)
        XCTAssertEqual(model.plays, 0)
    }

    func test_neverUnderReduceMotion() {
        let model = FinishWakeModel()
        model.observeEdge(finalCell: 3, reduceMotion: true, cols: cols, blocks: blocks)
        XCTAssertNil(model.wake)
        XCTAssertEqual(model.plays, 0)
    }

    func test_neverOnABoardWithNoBlock() {
        let model = FinishWakeModel()
        model.observeEdge(finalCell: 3, reduceMotion: false, cols: cols, blocks: [])
        XCTAssertNil(model.wake)
    }

    /// INV-3 end to end: the celebration gate's one firing is the only edge the wake sees, so a
    /// reconnect into the completed room, or a room opened finished, never wakes him.
    func test_theWakeRidesTheCelebrationGatesOneFiring_INV3() {
        func run(_ observations: [(RoomStatus, Bool)]) -> Int {
            var gate = CelebrationGate()
            let model = FinishWakeModel()
            for (status, live) in observations where gate.observe(status: status, live: live) {
                model.observeEdge(finalCell: 3, reduceMotion: false, cols: cols, blocks: blocks)
            }
            return model.plays
        }
        XCTAssertEqual(run([(.ongoing, true), (.completed, true)]), 1, "a finish seen live")
        XCTAssertEqual(
            run([(.ongoing, true), (.completed, true), (.completed, false), (.completed, true)]), 1,
            "a reconnect after the finish")
        XCTAssertEqual(run([(.completed, true)]), 0, "a room opened finished")
    }

    func test_theWakesBeatsMatchTheWeb() {
        XCTAssertEqual(FinishWakeBeats.phase(elapsed: 0), .enter)
        XCTAssertEqual(FinishWakeBeats.phase(elapsed: 0.3), .waking)
        XCTAssertEqual(FinishWakeBeats.phase(elapsed: 0.72), .look)
        XCTAssertEqual(FinishWakeBeats.phase(elapsed: 2.7), .close)
        XCTAssertEqual(FinishWakeBeats.phase(elapsed: 3.05), .leave)
        XCTAssertEqual(FinishWakeBeats.expression(.look), .watching)
        XCTAssertEqual(FinishWakeBeats.expression(.close), .asleep)
        XCTAssertFalse(FinishWakeBeats.lifted(elapsed: 0))
        XCTAssertTrue(FinishWakeBeats.lifted(elapsed: 1))
        XCTAssertFalse(FinishWakeBeats.lifted(elapsed: 3.1))
    }

    // MARK: - Welcome's moments

    func test_welcomeOpensAsleep_wakesOnce_thenWatchesTheGold() {
        XCTAssertEqual(WelcomeWake.moment(elapsed: 0, reduceMotion: false), .asleep)
        XCTAssertEqual(WelcomeWake.moment(elapsed: 0.89, reduceMotion: false), .asleep)
        XCTAssertEqual(WelcomeWake.moment(elapsed: 0.9, reduceMotion: false), .waking)
        XCTAssertEqual(WelcomeWake.moment(elapsed: 1.32, reduceMotion: false), .watching)
        XCTAssertEqual(WelcomeWake.moment(elapsed: 600, reduceMotion: false), .watching)
        XCTAssertNil(WelcomeWake.lookAt(.asleep))
        XCTAssertEqual(WelcomeWake.lookAt(.watching), WelcomeWake.gold)
        XCTAssertTrue(WelcomeWake.blinks(.watching))
        XCTAssertFalse(WelcomeWake.blinks(.waking))
        // The wake is a short beat: he is watching the gold within a second and a half.
        XCTAssertLessThan(WelcomeWake.beats.last!.1, 1.5)
    }

    func test_welcomeUnderReduceMotionIsAwakeAndStillFromTheFirstFrame() {
        XCTAssertEqual(WelcomeWake.moment(elapsed: 0, reduceMotion: true), .watching)
        // Still: the rig under Reduce Motion never blinks or drifts.
        let rig = EyeRig(expression: .watching, reduce: true, random: { 0.5 })
        rig.look(SIMD2(0.7, 0.1))
        rig.step(1 / 60)
        let first = rig.shapes()
        for _ in 0..<600 { rig.step(1 / 60) }
        XCTAssertEqual(rig.blinkAmount, 0)
        XCTAssertEqual(rig.shapes(), first)
    }

    func test_welcomeLooksTowardTheGold_onHisLeft_rightOnScreen() throws {
        let set = try XCTUnwrap(CrosstopherPlates.set(WelcomeWake.plateSet))
        let f = set.frames
        // The gold sits right of and a little below the point between his eyes.
        XCTAssertGreaterThan(WelcomeWake.gold.x, f.centre.x + 0.2)
        XCTAssertGreaterThan(WelcomeWake.gold.y, f.centre.y)
    }

    // MARK: - Welcome's plate: the Scene's phone crop

    /// The web stacks the Scene on a phone (`STACK_QUERY`) and wears `scene-wide` there
    /// (`liveSetFor` in apps/web/src/ui/scene/plate.ts); Welcome opens on the same crop.
    func test_welcomeOpensOnTheScenesPhoneCrop() throws {
        XCTAssertEqual(WelcomeWake.plateSet, "scene-wide")
        let set = try XCTUnwrap(CrosstopherPlates.set(WelcomeWake.plateSet))
        XCTAssertEqual(set.manifest.name, "scene-wide")
        // The hero's shape is the manifest's, never a number typed here.
        XCTAssertEqual(Double(WelcomeWake.plateAspect), set.manifest.size[0] / set.manifest.size[1])
        for theme in [CrosstopherTheme.light, .dark] {
            // Him baked into the room: a plate, no layer of his own, and still a body to draw on.
            XCTAssertNotNil(set.plate[theme], "\(theme) plate")
            XCTAssertNil(set.him[theme], "\(theme) him")
            XCTAssertTrue(set.hasBody(theme), "\(theme) body")
        }
    }

    /// frames.json's stub case is the web camera's answer for the Scene's wide crop: the same
    /// camera, pose and default eyes at the same 1.28:1 shape (its frames are fractions, so the
    /// shape is all the size says). Welcome's eyes land where the web's do, within 1e-9.
    func test_welcomesEyesLandWhereTheWebsCameraPutsThem() throws {
        let set = try XCTUnwrap(CrosstopherPlates.set(WelcomeWake.plateSet))
        let data = try Data(
            contentsOf: CrosstopherVectorTests.dir.appendingPathComponent("frames.json"))
        let cases = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        let stub = try XCTUnwrap(cases.first { ($0["name"] as? String)?.hasPrefix("stub: ") == true })
        let given = try XCTUnwrap((stub["given"] as? [String: Any])?["plate"] as? [String: Any])
        let size = try XCTUnwrap(given["size"] as? [Double])
        XCTAssertEqual(size[0] / size[1], set.aspect, accuracy: 1e-12)
        let then = try XCTUnwrap(stub["then"] as? [String: Any])
        func near(_ got: SIMD2<Double>, _ want: Any?, _ what: String) throws {
            let w = try XCTUnwrap(want as? [Double], what)
            XCTAssertEqual(got.x, w[0], accuracy: 1e-9, what)
            XCTAssertEqual(got.y, w[1], accuracy: 1e-9, what)
        }
        for side in CrosstopherSide.allCases {
            let want = try XCTUnwrap(then[side.rawValue] as? [String: Any])
            try near(set.frames[side].o, want["o"], "\(side).o")
            try near(set.frames[side].ex, want["ex"], "\(side).ex")
            try near(set.frames[side].ez, want["ez"], "\(side).ez")
        }
        try near(set.frames.centre, then["centre"], "centre")
        XCTAssertEqual(set.frames.span, try XCTUnwrap(then["span"] as? Double), accuracy: 1e-9)
    }

    /// The gold seat is projected through the manifest's camera, not measured off the picture;
    /// the picture is how we know it is right: the plate is gold there, in both themes.
    func test_welcomesGoldSeatIsWhereThePlateIsGold() throws {
        let set = try XCTUnwrap(CrosstopherPlates.set(WelcomeWake.plateSet))
        XCTAssertEqual(
            WelcomeWake.gold,
            CrosstopherCamera.cell(WelcomeWake.goldCell.i, WelcomeWake.goldCell.j,
                on: set.manifest.geometry))
        for theme in [CrosstopherTheme.light, .dark] {
            let plate = try XCTUnwrap(set.plate[theme])
            let gold = Self.pixel(plate, at: WelcomeWake.gold)
            XCTAssertGreaterThan(gold.r - gold.b, 0.2, "\(theme): gold at the seat, \(gold)")
            XCTAssertGreaterThan(gold.g - gold.b, 0.05, "\(theme): gold at the seat, \(gold)")
            // Between his eyes is ink and bone, never gold.
            let him = Self.pixel(plate, at: set.frames.centre)
            XCTAssertLessThan(abs(him.r - him.b), 0.1, "\(theme): no gold on him, \(him)")
        }
    }

    /// A set that names his layer and could not decode it has no body: the view draws no eyes.
    func test_noBodyNoEyes() throws {
        let tile = try XCTUnwrap(CrosstopherPlates.set("tile"))
        XCTAssertTrue(tile.hasBody(.light))
        let broken = PlateSet(
            manifest: tile.manifest, frames: tile.frames, plate: [:], him: [:])
        XCTAssertFalse(broken.hasBody(.light))
        XCTAssertFalse(broken.hasBody(.dark))
    }

    /// One pixel of a picture at a point in plate fractions (y down), as 0...1 channels.
    static func pixel(_ image: CGImage, at p: SIMD2<Double>) -> (r: Double, g: Double, b: Double) {
        var px = [UInt8](repeating: 0, count: 4)
        let ctx = CGContext(
            data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let w = Double(image.width)
        let h = Double(image.height)
        // Core Graphics counts y up: the point's row from the top lands on the one pixel.
        ctx.draw(
            image,
            in: CGRect(x: 0.5 - p.x * w, y: 0.5 - (1 - p.y) * h, width: w, height: h))
        return (Double(px[0]) / 255, Double(px[1]) / 255, Double(px[2]) / 255)
    }

    func test_withMotionHeBlinksOnHisOwnClock() {
        let rig = EyeRig(expression: .watching, reduce: false, random: { 0.5 })
        var peak = 0.0
        for _ in 0..<600 {
            rig.step(1 / 60)
            peak = max(peak, rig.blinkAmount)
        }
        XCTAssertEqual(peak, 1)
    }

    // MARK: - The header lamp's grace, on the model's own clock

    func test_lampStaysLitThroughTheFirstConnectAndAShortDrop() {
        let start = Date(timeIntervalSinceReferenceDate: 0)
        let model = RoomLampModel()
        model.feed(.connecting, now: start)
        model.feed(.reconnecting, now: start)
        XCTAssertEqual(model.state, .lit, "never on the first connect")
        model.feed(.live, now: start)
        model.feed(.reconnecting, now: start.addingTimeInterval(1))
        model.feed(.live, now: start.addingTimeInterval(1.5))
        XCTAssertEqual(model.state, .lit, "a drop shorter than the grace never reaches the lamp")
    }

    func test_lampGoesOutWhenTheGraceRunsOut() async throws {
        let model = RoomLampModel()
        model.feed(.live)
        model.feed(.reconnecting)
        XCTAssertEqual(model.state, .lit)
        try await Task.sleep(for: .seconds(RoomLamp.graceSeconds + 0.3))
        XCTAssertEqual(model.state, .out)
        model.feed(.live)
        XCTAssertEqual(model.state, .lit, "lit the moment the room is back")
    }

    // MARK: - The bundled plate sets

    static let webPlates: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .appendingPathComponent("web/src/crosstopher/plates")

    func test_everyBundledPlateFileIsTheWebsOwn_byteForByte() throws {
        let root = try XCTUnwrap(CrosstopherPlates.root)
        let fm = FileManager.default
        var count = 0
        for set in try fm.contentsOfDirectory(atPath: root.path) {
            for file in try fm.contentsOfDirectory(
                atPath: root.appendingPathComponent(set).path)
            {
                let ours = try Data(contentsOf: root.appendingPathComponent("\(set)/\(file)"))
                let web = try Data(
                    contentsOf: Self.webPlates.appendingPathComponent("\(set)/\(file)"))
                XCTAssertEqual(ours, web, "\(set)/\(file) drifted from the web's")
                count += 1
            }
        }
        XCTAssertGreaterThan(count, 0)
    }

    func test_theSetsLoad_decodeInBothThemes_andPlaceHisEyesAsTheVectorsDo() throws {
        // Only the sets iOS draws: Welcome's Scene crop and the board's black square.
        let root = try XCTUnwrap(CrosstopherPlates.root)
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: root.path).sorted(),
            ["scene-wide", "tile"])
        for name in ["scene-wide", "tile"] {
            let set = try XCTUnwrap(CrosstopherPlates.set(name), name)
            XCTAssertEqual(set.manifest.name, name)
            for theme in [CrosstopherTheme.light, .dark] {
                XCTAssertTrue(set.hasBody(theme), "\(name) \(theme) body")
            }
        }
        let tile = try XCTUnwrap(CrosstopherPlates.set("tile"))
        XCTAssertNotNil(tile.him[.light])
        XCTAssertNotNil(tile.him[.dark])
        // frames.json's tile case: the bundled manifest lands his eyes there.
        XCTAssertEqual(tile.frames.L.o.x, 0.309036445332, accuracy: 1e-9)
        XCTAssertEqual(tile.frames.L.o.y, 0.42927275753, accuracy: 1e-9)
    }

    /// Only the pictures iOS draws: each set's lit room or his layer, never the web's other rooms.
    func test_theBundleCarriesOnlyThePicturesIOSDraws() throws {
        let root = try XCTUnwrap(CrosstopherPlates.root)
        let wide = try FileManager.default.contentsOfDirectory(
            atPath: root.appendingPathComponent("scene-wide").path
        ).sorted()
        XCTAssertEqual(wide, ["D_plate.webp", "L_plate.webp", "manifest.json"])
    }
}
