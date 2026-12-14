// Where his eyes sit on a plate: the scene's own camera and his pose, as scene.py builds them, so
// an eye drawn on screen lands where the render would have cut it. The Swift twin of
// apps/web/src/crosstopher/camera.ts, held to vectors/crosstopher/frames.json. A plate set carries
// its camera as data (its manifest.json, beside its pictures; docs/design/crosstopher/web/README.md),
// so a new crop is a new folder, never a change here.
//
// Each eye comes back as an affine frame on the plate: its centre `o` and where one body unit
// along his face's x and z goes (`ex`, `ez`), all as fractions of the plate's width and height.
// Pure.

import Foundation
import simd

/// One eye's frame on a plate, in plate fractions (x right, y down).
public struct EyeFrame: Equatable, Sendable {
    public var o: SIMD2<Double>
    public var ex: SIMD2<Double>
    public var ez: SIMD2<Double>

    /// A point on the eye's face (body units, the eye's centre at the origin) on the plate.
    public func onPlate(_ x: Double, _ z: Double) -> SIMD2<Double> {
        o + x * ex + z * ez
    }
}

public struct EyeFrames: Equatable, Sendable {
    public var L: EyeFrame
    public var R: EyeFrame
    /// Between his eyes, on the plate: what he looks out from.
    public var centre: SIMD2<Double>
    /// His face's width as a share of the plate's width: how far is "far" for his gaze.
    public var span: Double

    public subscript(side: CrosstopherSide) -> EyeFrame { side == .L ? L : R }
}

/// What the camera reads off a plate set's manifest: the render's size, camera, pose and eye
/// placement. Absent fields take scene.py's defaults.
public struct PlateGeometry: Codable, Equatable, Sendable {
    public struct Camera: Codable, Equatable, Sendable {
        public var lens: Double
        public var frame: Double
        public var cam_el: Double?
        public var cam_az: Double?
        public var aim_x: Double?
        public var aim_y: Double?
        public var aim_z: Double?
        public var cam_roll: Double?
    }
    public struct Pose: Codable, Equatable, Sendable {
        public var bx: Double?
        public var by: Double?
        public var bz: Double?
        public var roll: Double?
        public var yaw: Double?
        public var pitch: Double?
    }
    public struct Eyes: Codable, Equatable, Sendable {
        public var eye_x: Double?
        public var eye_z: Double?
        public var eye_gap: Double?
        public var face_y: Double?
    }
    /// The plate's pixel size as rendered.
    public var size: [Double]
    public var camera: Camera
    public var pose: Pose?
    public var eyes: Eyes?
}

public enum CrosstopherCamera {
    /// His crowned front face, y in body units (scene.py: c = 0.3 plus the crown).
    static let faceY = -(0.3 + 0.045)
    /// His lean when a pose names none (scene.py's default).
    static let sceneRoll = -4.0
    /// His half width, body units (the shipped `a`).
    static let halfWidth = 0.66

    /// A point in the scene (scene.py's world: x right, y away from the camera, z up) to a point on
    /// the plate (fractions), as scene.py's camera (a 36 mm sensor fitted horizontally, aimed at
    /// `aim`, rolled about its view) sees it.
    static func lens(_ m: PlateGeometry) -> (SIMD3<Double>) -> SIMD2<Double> {
        let W = m.size[0]
        let H = m.size[1]
        let C = m.camera
        let dist = C.frame / 2 * (C.lens / 18)
        let el = CrosstopherRig.rad(C.cam_el ?? 0)
        let az = CrosstopherRig.rad(C.cam_az ?? 0)
        let tgt = SIMD3(C.aim_x ?? 0, C.aim_y ?? 0, C.aim_z ?? 0)
        let cam = SIMD3(
            tgt.x + dist * sin(az) * cos(el),
            tgt.y - dist * cos(az) * cos(el),
            tgt.z + dist * sin(el))
        let f = simd_normalize(tgt - cam)
        let r0 = simd_normalize(simd_cross(f, SIMD3(0, 0, 1)))
        let u0 = simd_cross(r0, f)
        // cam_roll turns the camera about its own view axis.
        let k = CrosstopherRig.rad(C.cam_roll ?? 0)
        let r = r0 * cos(k) + u0 * sin(k)
        let u = -r0 * sin(k) + u0 * cos(k)
        let focal = W / 2 / (18 / C.lens)
        return { p in
            let d = p - cam
            let w = simd_dot(d, f)
            return SIMD2(
                (W / 2 + focal * simd_dot(d, r) / w) / W,
                (H / 2 - focal * simd_dot(d, u) / w) / H)
        }
    }

    /// A point on his body (body units) to a point on the plate (fractions): his pose, then the
    /// lens.
    static func projector(_ m: PlateGeometry) -> (Double, Double, Double) -> SIMD2<Double> {
        let see = lens(m)
        let P = m.pose ?? PlateGeometry.Pose()
        let roll = CrosstopherRig.rad(P.roll ?? sceneRoll)
        let yaw = CrosstopherRig.rad(P.yaw ?? 0)
        let pitch = CrosstopherRig.rad(P.pitch ?? 0)
        let (cr, sr) = (cos(roll), sin(roll))
        let (cy, sy) = (cos(yaw), sin(yaw))
        let (cp, sp) = (cos(pitch), sin(pitch))
        let b = SIMD3(P.bx ?? 0, P.by ?? 0, P.bz ?? 0)
        return { x, y, z in
            // scene.py: T @ Rot(roll, Y) @ Rot(yaw, Z) @ Rot(pitch, X)
            let y1 = y * cp - z * sp
            let z1 = y * sp + z * cp
            let x2 = x * cy - y1 * sy
            let y2 = x * sy + y1 * cy
            let x3 = x2 * cr + z1 * sr
            let z3 = -x2 * sr + z1 * cr
            return see(b + SIMD3(x3, y2, z3))
        }
    }

    /// The grid his renders stand in, as scene.py lays it: cells at a pitch of his width plus
    /// `cell_gap` from his own cell, on the wall behind him. These are the Scene's render args
    /// (docs/design/crosstopher/web/scene/ARGS.txt); the manifest carries the camera and his pose.
    public struct Grid: Equatable, Sendable {
        /// His half width and half depth (scene.py `a`, `c`).
        public var a = CrosstopherCamera.halfWidth
        public var c = 0.3
        /// The gap between cells and a cell's half thickness (`cell_gap`, `cell_t`).
        public var cellGap = 0.045
        public var cellT = 0.07

        public static let scene = Grid()
    }

    /// The centre of grid cell (`i` right, `j` up, his own cell 0,0) on a plate: its front face,
    /// as scene.py places it (`bx + i * pitch`, `bz + j * pitch`, the wall at `0.8 c`, the cell
    /// sunk `0.9 t` into it), through the plate's lens. Where the gold seat is, never measured.
    public static func cell(
        _ i: Int, _ j: Int, on m: PlateGeometry, grid g: Grid = .scene
    ) -> SIMD2<Double> {
        let P = m.pose ?? PlateGeometry.Pose()
        let pitch = 2 * g.a + g.cellGap
        let wall = g.c * 0.8
        return lens(m)(
            SIMD3(
                (P.bx ?? 0) + Double(i) * pitch,
                wall - g.cellT * 0.9 - g.cellT,
                (P.bz ?? 0) + Double(j) * pitch))
    }

    /// His eyes' frames on a plate set.
    public static func frames(for m: PlateGeometry) -> EyeFrames {
        let P = projector(m)
        let ex0 = m.eyes?.eye_x ?? CrosstopherEyes.x
        let ez0 = m.eyes?.eye_z ?? CrosstopherEyes.z
        let gap = m.eyes?.eye_gap ?? CrosstopherEyes.gap
        let fy = m.eyes?.face_y ?? faceY
        func one(_ s: Double) -> EyeFrame {
            let x = ex0 + s * gap / 2
            let k = 0.2
            let o = P(x, fy, ez0)
            let ex = P(x + k, fy, ez0)
            let ez = P(x, fy, ez0 + k)
            return EyeFrame(o: o, ex: (ex - o) / k, ez: (ez - o) / k)
        }
        let left = P(-halfWidth, fy, ez0)
        let right = P(halfWidth, fy, ez0)
        let dx = right.x - left.x
        let dy = (right.y - left.y) * (m.size[1] / m.size[0])
        return EyeFrames(
            L: one(-1), R: one(1), centre: P(ex0, fy, ez0), span: (dx * dx + dy * dy).squareRoot())
    }

    /// A flat face: no camera, his face square on and filling the box. One body unit is half the
    /// box over his half width.
    public static let flat: EyeFrames = {
        let k = 0.5 / halfWidth
        func one(_ s: Double) -> EyeFrame {
            EyeFrame(
                o: SIMD2(0.5 + s * CrosstopherEyes.gap / 2 * k, 0.5 - 0.1 * k),
                ex: SIMD2(k, 0), ez: SIMD2(0, -k))
        }
        return EyeFrames(L: one(-1), R: one(1), centre: SIMD2(0.5, 0.5 - 0.1 * k), span: 1)
    }()
}
