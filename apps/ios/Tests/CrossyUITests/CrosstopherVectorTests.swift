import CrossyStore
import Foundation
import XCTest

@testable import CrossyUI

// The Swift runner for vectors/crosstopher (its README is the format): every case executes against
// CrosstopherRig, CrosstopherCamera, FinishWakeChooser and RoomLamp, and its `then` must match in
// every key, numbers within 1e-9. Discovery is strict: a file this runner does not know fails, so a
// new family cannot land unrun. The web runs the same files (apps/web/src/crosstopher/
// vectors.test.ts), so the two draw him the same way by test.

final class CrosstopherVectorTests: XCTestCase {
    static let dir: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/crosstopher")

    static let tolerance = 1e-9

    static let families = [
        "frames", "eyes", "blink", "ease", "gaze-toward", "finish-wake", "milestone-wake",
        "wake-beats", "lamp-fold", "room-lamp", "touch-follow", "touch-poke", "touch-tilt",
        "touch-tilt-filter",
    ]

    private func cases(_ family: String) throws -> [[String: Any]] {
        let data = try Data(contentsOf: Self.dir.appendingPathComponent("\(family).json"))
        let cases = try XCTUnwrap(
            try JSONSerialization.jsonObject(with: data) as? [[String: Any]], family)
        XCTAssertFalse(cases.isEmpty, family)
        let names = cases.compactMap { $0["name"] as? String }
        XCTAssertEqual(names.count, cases.count, "\(family): every case is named")
        XCTAssertEqual(Set(names).count, names.count, "\(family): names are unique")
        return cases
    }

    // MARK: - The families

    func test_holdsExactlyTheFamiliesThisRunnerKnows() throws {
        let names = try FileManager.default.contentsOfDirectory(atPath: Self.dir.path).sorted()
        XCTAssertEqual(names, (Self.families.map { "\($0).json" } + ["README.md"]).sorted())
    }

    func test_frames() throws {
        try run("frames") { c in
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            return framesJSON(try plate(given["plate"]))
        }
    }

    func test_eyes() throws {
        try run("eyes") { c in
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            let frames = try plate(given["plate"])
            let expression = try expr(given["expression"])
            let gaze = try vec(given["gaze"])
            let blink = try XCTUnwrap(given["blink"] as? Double)
            var out: [String: Any] = [:]
            for side in CrosstopherSide.allCases {
                let state = CrosstopherRig.aimedTarget(expression, side, gaze: gaze)
                out[side.rawValue] = eyeJSON(frames[side], side, state, blink)
            }
            return out
        }
    }

    func test_blink() throws {
        try run("blink") { c in
            let t = try XCTUnwrap((c["when"] as? [String: Any])?["t"] as? Double)
            return ["amount": CrosstopherRig.blinkAt(t)]
        }
    }

    func test_ease() throws {
        try run("ease") { c in
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let side = try XCTUnwrap(CrosstopherSide(rawValue: given["side"] as? String ?? ""))
            let gaze = try vec(given["gaze"])
            let timing = try XCTUnwrap(given["timing"] as? [String: Double])
            var cur = CrosstopherRig.aimedTarget(try expr(given["from"]), side, gaze: gaze)
            let target = CrosstopherRig.aimedTarget(try expr(given["to"]), side, gaze: gaze)
            let frames = try XCTUnwrap(when["frames"] as? Int)
            for _ in 0..<frames {
                cur = CrosstopherRig.stepEye(
                    cur, toward: target, dtMs: try XCTUnwrap(when["dtMs"] as? Double),
                    timing: .init(
                        saccadeMs: try XCTUnwrap(timing["saccadeMs"]),
                        lidsMs: try XCTUnwrap(timing["lidsMs"])),
                    reduce: try XCTUnwrap(when["reduce"] as? Bool))
            }
            return ["state": stateJSON(cur)]
        }
    }

    func test_gazeToward() throws {
        try run("gaze-toward") { c in
            let w = try XCTUnwrap(c["when"] as? [String: Double])
            let g = CrosstopherRig.gazeToward(
                dx: try XCTUnwrap(w["dx"]), dy: try XCTUnwrap(w["dy"]),
                reach: try XCTUnwrap(w["reach"]))
            return ["gaze": [g.x, g.y]]
        }
    }

    /// INV-3: the wake fires only on the live completion edge with a finishing square.
    func test_finishWake_INV3() throws {
        try run("finish-wake") { c in
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let wake = FinishWakeChooser.wake(
                bloom: try XCTUnwrap(when["bloom"] as? Bool),
                finalCell: when["finalCell"] as? Int,
                reduce: try XCTUnwrap(when["reduce"] as? Bool),
                cols: try XCTUnwrap(given["cols"] as? Int),
                blocks: Set(try XCTUnwrap(given["blocks"] as? [Int])))
            guard let wake else { return ["wake": NSNull()] }
            return [
                "wake": [
                    "block": wake.block, "cell": wake.cell, "gaze": [wake.gaze.x, wake.gaze.y],
                ] as [String: Any]
            ]
        }
    }

    /// The glance at half and three quarters of a live fill: once per milestone, never under
    /// Reduce Motion, the finish wake's moment its own.
    func test_milestoneWake() throws {
        try run("milestone-wake") { c in
            let given = try XCTUnwrap(c["given"] as? [String: Any])
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let reduce = try XCTUnwrap(when["reduce"] as? Bool)
            let steps = try XCTUnwrap(when["steps"] as? [[String: Any]])
            var watch = MilestoneWatch(
                cols: try XCTUnwrap(given["cols"] as? Int),
                rows: try XCTUnwrap(given["rows"] as? Int),
                blocks: Set(try XCTUnwrap(given["blocks"] as? [Int])),
                filled: Set(try XCTUnwrap(given["filled"] as? [Int])),
                spent: Set(try XCTUnwrap(given["spent"] as? [Double])))
            var beats: [[String: Any]] = []
            for (i, s) in steps.enumerated() {
                let glance = watch.step(
                    cell: try XCTUnwrap(s["cell"] as? Int),
                    filled: try XCTUnwrap(s["filled"] as? Bool), reduce: reduce)
                guard let glance else { continue }
                beats.append([
                    "step": i, "milestone": glance.milestone, "block": glance.block,
                    "word": [
                        "direction": glance.word.direction.rawValue, "cells": glance.word.cells,
                    ] as [String: Any],
                    "gaze": [glance.gaze.x, glance.gaze.y],
                ])
            }
            return ["beats": beats]
        }
    }

    func test_wakeBeats() throws {
        try run("wake-beats") { c in
            let raw = try XCTUnwrap((c["given"] as? [String: Any])?["kind"] as? String)
            let kind = try XCTUnwrap(WakeKind(rawValue: raw))
            let t = try XCTUnwrap((c["when"] as? [String: Any])?["t"] as? Double) / 1000
            let phase = FinishWakeBeats.phase(elapsed: t, kind: kind)
            return [
                "phase": phase.rawValue,
                "expression": FinishWakeBeats.expression(phase).rawValue,
                "lifted": FinishWakeBeats.lifted(elapsed: t, kind: kind),
                "done": t >= FinishWakeBeats.duration(kind),
            ]
        }
    }

    func test_lampFold() throws {
        try run("lamp-fold") { c in
            let syncs = try XCTUnwrap((c["when"] as? [String: Any])?["syncs"] as? [String])
            var seen = false
            return [
                "lamps": try syncs.map { raw in
                    let s = try XCTUnwrap(SyncState(rawValue: raw))
                    seen = RoomLamp.observe(seenLive: seen, s)
                    return RoomLamp.lamp(seenLive: seen, s).rawValue
                }
            ]
        }
    }

    func test_roomLamp() throws {
        try run("room-lamp") { c in
            let grace = try XCTUnwrap((c["given"] as? [String: Any])?["graceMs"] as? Double)
            let steps = try XCTUnwrap(c["when"] as? [[String: Any]])
            var lamp = RoomLamp(grace: grace / 1000)
            var ms = 0.0
            var last = RoomLampState.lit
            var notified: [String] = []
            var lamps: [String] = []
            for step in steps {
                let now = Date(timeIntervalSinceReferenceDate: ms / 1000)
                if let raw = step["sync"] as? String {
                    lamp.feed(try XCTUnwrap(SyncState(rawValue: raw)), now: now)
                } else if let advance = step["advanceMs"] as? Double {
                    ms += advance
                } else if step["leave"] as? Bool == true {
                    lamp.leave()
                } else {
                    XCTFail("room-lamp: unknown step \(step)")
                }
                let state = lamp.state(at: Date(timeIntervalSinceReferenceDate: ms / 1000))
                if state != last { notified.append(state.rawValue) }
                last = state
                lamps.append(state.rawValue)
            }
            return ["lamps": lamps, "notified": notified]
        }
    }

    // MARK: - Running

    // MARK: - Touch (Welcome: follow, poke, tilt)

    private func num(_ raw: Any?) throws -> Double { try XCTUnwrap((raw as? NSNumber)?.doubleValue) }

    private func pair(_ raw: Any?) throws -> SIMD2<Double> {
        let a = try XCTUnwrap(raw as? [NSNumber])
        XCTAssertEqual(a.count, 2)
        return SIMD2(a[0].doubleValue, a[1].doubleValue)
    }

    private func optionalPair(_ raw: Any?) throws -> SIMD2<Double>? {
        raw == nil || raw is NSNull ? nil : try pair(raw)
    }

    private func tiltTuning(_ g: [String: Any]) throws -> CrosstopherTouchTuning {
        var t = CrosstopherTouchTuning()
        t.tiltGain = try num(g["gain"])
        t.tiltTravel = try num(g["travel"])
        t.tiltFullDeg = try num(g["fullDeg"])
        t.tiltCurve = try num(g["curve"])
        t.tiltDeadDeg = try num(g["deadDeg"])
        if let s = g["smoothSec"] { t.tiltSmoothSec = try num(s) }
        if let r = g["recentreSec"] { t.tiltRecentreSec = try num(r) }
        return t
    }

    private func json(_ v: SIMD2<Double>) -> [Double] { [v.x, v.y] }

    /// The shipped tuning is what the vectors call shipped.
    func test_theShippedTouchTuningIsTheVectorsShippedTuning() throws {
        let t = CrosstopherTouchTuning.shipped
        for family in ["touch-tilt", "touch-tilt-filter"] {
            for c in try cases(family) where (c["name"] as? String ?? "").hasPrefix("shipped") {
                let g = try XCTUnwrap(c["given"] as? [String: Any])
                XCTAssertEqual(try tiltTuning(g), t, family)
            }
        }
        for c in try cases("touch-poke") {
            let g = try XCTUnwrap(c["given"] as? [String: Any])
            XCTAssertEqual(t.streakSec, try num(g["streakSec"]))
            XCTAssertEqual(t.sideEyeAfter, Int(try num(g["sideEyeAfter"])))
            XCTAssertEqual(t.widenSec, try num(g["widenSec"]))
            XCTAssertEqual(t.sideEyeSec, try num(g["sideEyeSec"]))
        }
        for c in try cases("touch-follow") {
            let g = try XCTUnwrap(c["given"] as? [String: Any])
            XCTAssertEqual(t.reach, try num(g["reach"]))
            XCTAssertEqual(t.returnSec, try num(g["returnSec"]))
        }
    }

    func test_touchTilt() throws {
        try run("touch-tilt") { c in
            let t = try tiltTuning(try XCTUnwrap(c["given"] as? [String: Any]))
            let angle = try pair((c["when"] as? [String: Any])?["angle"])
            return ["gaze": json(CrosstopherTouch.tiltResponse(angle: angle, tuning: t))]
        }
    }

    func test_touchTiltFilter() throws {
        try run("touch-tilt-filter") { c in
            let t = try tiltTuning(try XCTUnwrap(c["given"] as? [String: Any]))
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let dt = try num(when["dt"])
            var tilt = CrosstopherTilt()
            for step in try XCTUnwrap(when["steps"] as? [[String: Any]]) {
                let rate = try pair(step["rate"])
                let yield = try num(step["yield"])
                for _ in 0..<Int(try num(step["times"])) {
                    tilt.step(rate: rate, dt: dt, tuning: t, yield: yield)
                }
            }
            return ["angle": json(tilt.angle), "gaze": json(tilt.offset)]
        }
    }

    func test_touchPoke() throws {
        try run("touch-poke") { c in
            let g = try XCTUnwrap(c["given"] as? [String: Any])
            var t = CrosstopherTouchTuning()
            t.streakSec = try num(g["streakSec"])
            t.sideEyeAfter = Int(try num(g["sideEyeAfter"]))
            t.widenSec = try num(g["widenSec"])
            t.sideEyeSec = try num(g["sideEyeSec"])
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let reduce = try XCTUnwrap(when["reduce"] as? Bool)
            var poke = CrosstopherPoke()
            var outcomes: [Any] = []
            for at in try XCTUnwrap(when["pokes"] as? [NSNumber]) {
                let o = poke.poke(at: at.doubleValue, tuning: t, reduce: reduce)
                outcomes.append([
                    "blink": o.blink,
                    "expression": o.expression.map { $0.rawValue as Any } ?? NSNull(),
                ])
            }
            let samples: [Any] = try XCTUnwrap(when["at"] as? [NSNumber]).map {
                poke.expression(at: $0.doubleValue).map { $0.rawValue as Any } ?? NSNull()
            }
            return ["pokes": outcomes, "expressions": samples]
        }
    }

    func test_touchFollow() throws {
        try run("touch-follow") { c in
            let g = try XCTUnwrap(c["given"] as? [String: Any])
            var t = CrosstopherTouchTuning()
            t.reach = try num(g["reach"])
            t.returnSec = try num(g["returnSec"])
            let when = try XCTUnwrap(c["when"] as? [String: Any])
            let lifted = when["liftedSec"] is NSNull ? nil : (when["liftedSec"] as? NSNumber)?.doubleValue
            let gaze = CrosstopherTouch.follow(
                finger: try optionalPair(when["finger"]), liftedSec: lifted,
                held: try optionalPair(when["held"]), gold: try pair(when["gold"]),
                span: try num(when["span"]), reduce: try XCTUnwrap(when["reduce"] as? Bool),
                tuning: t)
            return ["gaze": json(gaze)]
        }
    }

    private func run(_ family: String, _ evaluate: ([String: Any]) throws -> Any) throws {
        for c in try cases(family) {
            let name = c["name"] as? String ?? "?"
            let want = try XCTUnwrap(c["then"], "\(family): \(name) has no then")
            match(try evaluate(c), want, "\(family): \(name): then")
        }
    }

    private func match(_ got: Any, _ want: Any, _ path: String) {
        if let w = want as? NSNumber, CFGetTypeID(w) == CFBooleanGetTypeID() {
            XCTAssertEqual(got as? Bool, w.boolValue, path)
        } else if let w = want as? NSNumber {
            guard let g = (got as? NSNumber)?.doubleValue ?? (got as? Double) else {
                return XCTFail("\(path): want \(w), got \(got)")
            }
            XCTAssertLessThanOrEqual(abs(g - w.doubleValue), Self.tolerance, "\(path): \(g) vs \(w)")
        } else if let w = want as? String {
            XCTAssertEqual(got as? String, w, path)
        } else if want is NSNull {
            XCTAssertTrue(got is NSNull, "\(path): want null, got \(got)")
        } else if let w = want as? [Any] {
            guard let g = got as? [Any] else { return XCTFail("\(path): want an array, got \(got)") }
            XCTAssertEqual(g.count, w.count, "\(path).count")
            for (i, pair) in zip(g, w).enumerated() { match(pair.0, pair.1, "\(path)[\(i)]") }
        } else if let w = want as? [String: Any] {
            guard let g = got as? [String: Any] else {
                return XCTFail("\(path): want an object, got \(got)")
            }
            XCTAssertEqual(g.keys.sorted(), w.keys.sorted(), "\(path) keys")
            for (k, v) in w { if let gv = g[k] { match(gv, v, "\(path).\(k)") } }
        } else {
            XCTFail("\(path): unreadable \(want)")
        }
    }

    // MARK: - Reading and writing the shapes

    private func plate(_ raw: Any?) throws -> EyeFrames {
        if raw as? String == "flat" { return CrosstopherCamera.flat }
        let data = try JSONSerialization.data(withJSONObject: try XCTUnwrap(raw))
        return CrosstopherCamera.frames(for: try JSONDecoder().decode(PlateGeometry.self, from: data))
    }

    private func expr(_ raw: Any?) throws -> CrosstopherExpression {
        try XCTUnwrap(CrosstopherExpression(rawValue: raw as? String ?? ""), "\(String(describing: raw))")
    }

    private func vec(_ raw: Any?) throws -> SIMD2<Double>? {
        if raw == nil || raw is NSNull { return nil }
        let a = try XCTUnwrap(raw as? [Double])
        return SIMD2(a[0], a[1])
    }

    private func pt(_ p: SIMD2<Double>) -> [Double] { [p.x, p.y] }

    private func framesJSON(_ f: EyeFrames) -> [String: Any] {
        func one(_ e: EyeFrame) -> [String: Any] { ["o": pt(e.o), "ex": pt(e.ex), "ez": pt(e.ez)] }
        return ["L": one(f.L), "R": one(f.R), "centre": pt(f.centre), "span": f.span]
    }

    private func stateJSON(_ s: EyeState) -> [String: Any] {
        [
            "gx": s.gx, "gz": s.gz, "pr": s.pr, "eh": s.eh, "rk": s.rk, "lid": s.lid, "lo": s.lo,
            "tilt": s.tilt, "hl": s.hl, "hl2": s.hl2, "hlr": s.hlr, "shut": s.shut, "bend": s.bend,
        ]
    }

    private func eyeJSON(
        _ F: EyeFrame, _ side: CrosstopherSide, _ state: EyeState, _ blink: Double
    ) -> [String: Any] {
        let g = CrosstopherRig.eyeShape(state, side, blink: blink)
        let c = g.closed
        let xs = [-g.hw, 0, g.hw]
        let circle: Any = c.circle.map { ["cz": $0.cz, "R": $0.R, "half": $0.half] } ?? NSNull()
        return [
            "state": stateJSON(state),
            "shape": [
                "r": g.r, "hw": g.hw, "hh": g.hh, "zTop": g.zTop, "zBot": g.zBot, "slope": g.slope,
                "aperture": g.aperture, "inlay": g.inlay,
                "pupil": ["x": g.pupil.x, "z": g.pupil.z, "r": g.pupil.r],
                "catchlights": g.catchlights.map {
                    ["x": $0.x, "z": $0.z, "r": $0.r, "alpha": $0.alpha]
                },
                "closed": [
                    "alpha": c.alpha, "stroke": c.stroke, "halfWidth": c.halfWidth, "zEnd": c.zEnd,
                    "sag": c.sag, "circle": circle,
                ] as [String: Any],
            ] as [String: Any],
            "plate": [
                "upperLid": xs.map { pt(F.onPlate($0, g.zTop + $0 * g.slope)) },
                "lowerLid": xs.map { pt(F.onPlate($0, g.zBot)) },
                "pupil": pt(F.onPlate(g.pupil.x, g.pupil.z)),
                "catchlights": g.catchlights.map { pt(F.onPlate($0.x, $0.z)) },
                "closed": CrosstopherRig.closedPoints(c, n: 4).map { pt(F.onPlate($0.x, $0.y)) },
            ],
        ]
    }
}
