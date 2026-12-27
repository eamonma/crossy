// The one view over the floor: a reader leaning a little toward it, so what is near is a touch larger. The same
// sums find what a finger is on and say where the shaders draw. In what is drawn `x` goes right, `y` up the
// screen, so away from the reader, and `z` up off the floor.

import simd

/// The screen in points, and what stands over each of its edges.
public struct FloorFrame: Equatable, Sendable {
    public var size: SIMD2<Float>
    public var top: Float
    public var left: Float
    public var bottom: Float
    public var right: Float
    public init(size: SIMD2<Float>, top: Float = 0, left: Float = 0, bottom: Float = 0, right: Float = 0) {
        (self.size, self.top, self.left, self.bottom, self.right) = (size, top, left, bottom, right)
    }
    /// How far the eye is, in points. Far, so the lean is slight.
    var focal: Float { 3.4 * max(size.x, size.y) }
    var room: SIMD2<Float> { simd_max(size - SIMD2(left + right, top + bottom), SIMD2(1, 1)) }
}

public struct FloorCamera: Equatable, Sendable {
    /// The floor's point in the middle of the screen, and how many points one place is there.
    public var at: SIMD2<Float>
    public var scale: Float
    public init(at: SIMD2<Float>, scale: Float) { (self.at, self.scale) = (at, scale) }

    /// How far the reader leans off straight down: the sine and cosine of 0.3.
    static let lean = SIMD2<Float>(0.29552, 0.955336)
    /// The largest a place is with the whole floor in view, as a share of the shorter side.
    public static let largest: Float = 0.36
    /// The closest a reader can come.
    public static let closest: Float = 330

    /// To the right, up the screen, and toward the reader.
    static let right = SIMD3<Float>(1, 0, 0)
    static let up = SIMD3<Float>(0, lean.y, lean.x)
    static let near = SIMD3<Float>(0, -lean.x, lean.y)
    public static let axes = (right: right, up: up, near: near)

    func away(in frame: FloorFrame) -> Float { frame.focal / scale }
    /// Where the eye is.
    public func eye(in frame: FloorFrame) -> SIMD3<Float> { SIMD3(at.x, -at.y, 0) + Self.near * away(in: frame) }

    /// Where a point is on the screen, and how many points one place is there.
    public func see(_ p: SIMD3<Float>, in frame: FloorFrame) -> (at: SIMD2<Float>, scale: Float) {
        let d = p - eye(in: frame)
        let s = frame.focal / max(0.01, -simd_dot(d, Self.near))
        return (frame.size / 2 + SIMD2(simd_dot(d, Self.right), -simd_dot(d, Self.up)) * s, s)
    }

    /// Where a point of the screen is on the floor, or on something so `high` over that.
    public func floor(at p: SIMD2<Float>, in frame: FloorFrame, high: Float = 0) -> SIMD2<Float> {
        let (sine, cosine) = (Self.lean.x, Self.lean.y)
        let (right, up) = ((p.x - frame.size.x / 2) / frame.focal, (frame.size.y / 2 - p.y) / frame.focal)
        let away = away(in: frame)
        let dy = -up * away / (cosine - up * sine)
        let on = SIMD2(at.x + right * (away - dy * sine), at.y + dy)
        guard high != 0 else { return on }
        // Up the way it is seen by.
        let eye = eye(in: frame)
        return on + (SIMD2(eye.x, -eye.y) - on) * (high / eye.z)
    }

    /// From the floor to Metal's clip space, nearer things with less depth.
    public func matrix(in frame: FloorFrame) -> simd_float4x4 {
        let (x, y, z, eye) = (Self.right, Self.up, Self.near, eye(in: frame))
        let view = simd_float4x4(columns: (
            SIMD4(x.x, y.x, z.x, 0), SIMD4(x.y, y.y, z.y, 0), SIMD4(x.z, y.z, z.z, 0),
            SIMD4(-simd_dot(x, eye), -simd_dot(y, eye), -simd_dot(z, eye), 1)))
        // Close round the floor, so that a shadow a hair over a slab is over it at any scale.
        let (first, last) = (away(in: frame) * 0.4, away(in: frame) * 3)
        let f = frame.focal
        let lens = simd_float4x4(columns: (
            SIMD4(2 * f / frame.size.x, 0, 0, 0), SIMD4(0, 2 * f / frame.size.y, 0, 0),
            SIMD4(0, 0, last / (first - last), -1), SIMD4(0, 0, first * last / (first - last), 0)))
        return lens * view
    }

    /// The view with all of the floor in it.
    public static func whole(_ edges: FloorBox, in frame: FloorFrame) -> FloorCamera {
        let most = min(frame.size.x, frame.size.y) * largest
        var camera = FloorCamera(at: SIMD2(edges.left + edges.right, edges.top + edges.bottom) / 2, scale: 50)
        // The lean makes the near edge wider than the far one, so the fit is found by trying.
        for _ in 0..<8 {
            var (low, high) = (SIMD2<Float>(repeating: .infinity), SIMD2<Float>(repeating: -.infinity))
            for corner in [
                SIMD2(edges.left, edges.top), SIMD2(edges.right, edges.top), SIMD2(edges.left, edges.bottom),
                SIMD2(edges.right, edges.bottom),
            ] {
                let at = camera.see(SIMD3(corner.x, -corner.y, 0), in: frame).at
                (low, high) = (simd_min(low, at), simd_max(high, at))
            }
            let fits = frame.room / (high - low)
            let scale = min(most, camera.scale * min(fits.x, fits.y))
            camera.at += ((low + high) / 2 - (SIMD2(frame.left, frame.top) + frame.room / 2)) / scale
            camera.scale = scale
        }
        return camera
    }

    /// Closer, further or along, with `held` kept under the point of the screen it was taken by. Never past
    /// the whole of the floor, and never so far aside that nothing of it is in view.
    public func moved(
        scale: Float, holding held: SIMD2<Float>, under p: SIMD2<Float>, whole: FloorCamera, edges: FloorBox,
        in frame: FloorFrame
    ) -> FloorCamera {
        guard scale > whole.scale * 1.001 else { return whole }
        var near = self
        near.scale = min(scale, max(Self.closest, whole.scale))
        let now = near.floor(at: p, in: frame)
        let seen = frame.room / near.scale * 0.9
        let slack = simd_max(SIMD2(edges.right - edges.left, edges.bottom - edges.top) - seen, .zero) / 2 + 0.25
        near.at = simd_clamp(at + held - now, whole.at - slack, whole.at + slack)
        return near
    }
}
