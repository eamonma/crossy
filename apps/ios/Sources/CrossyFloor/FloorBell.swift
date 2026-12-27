// The bell, as on a hotel's counter: a brass dome on a porcelain foot, with a button to press. It stands on the
// ground under the floor, near a thumb, where no puzzle ever is, always the same size and never turned. Whether
// there is sound is cut into its foot. Pure.

import Foundation
import simd

public struct FloorBell: Sendable {
    /// Points across its foot, and from its middle to the right edge of the screen and to where the floor's own
    /// room ends, over it.
    public static let wide: Float = 66
    public static let inset: Float = 16
    static let under: Float = 63
    /// How far back it leans, so that a reader who looks down on the floor sees it from its front.
    private static let leans: Float = 0.62

    /// How far down its button is.
    public internal(set) var down: Float = 0
    var downSpeed: Float = 0
    var isPressed = false
    /// 1 with sound, and 0 without, as its foot says it.
    public internal(set) var sound: Float = 0
    var hasSound = false
    var swing: Float = 0
    var swingSpeed: Float = 0
    /// Close up there are puzzles where it would stand, and it is not there.
    public internal(set) var here: Float = 1

    static func turn(_ swing: Float) -> simd_quatf {
        simd_quatf(angle: -leans, axis: SIMD3(1, 0, 0)) * simd_quatf(angle: swing, axis: SIMD3(0, 1, 0))
    }
}

extension FloorWorld {
    /// The middle of its foot on the screen, and how far that goes to each side.
    public var bellSeen: (at: SIMD2<Float>, radius: Float) {
        let half = FloorBell.wide / 2
        return (SIMD2(frame.size.x - FloorBell.inset - half, frame.size.y - frame.bottom + FloorBell.under), half)
    }
    public func takesBell(at p: SIMD2<Float>) -> Bool {
        let seen = bellSeen
        return bell.here > 0.5 && simd_distance(p, seen.at - SIMD2(0, 4)) < seen.radius + 6
    }
    public var bellPose: FloorPose {
        let seen = bellSeen
        let on = camera.floor(at: seen.at, in: frame)
        let scale = camera.see(SIMD3(on.x, -on.y, 0), in: frame).scale
        return FloorPose(
            at: SIMD3(on.x, -on.y, 0), turn: FloorBell.turn(bell.swing * 0.12), size: seen.radius / scale * bell.here)
    }

    /// A finger on its button, or off that again.
    public mutating func pressBell(_ isPressed: Bool) {
        guard bell.isPressed != isPressed else { return }
        bell.isPressed = isPressed
        told.append(.button(isPressed))
    }
    /// There is sound now, or there is none.
    public mutating func setSound(_ on: Bool) {
        bell.hasSound = on
        if on, !isCalm { bell.swingSpeed = 12 }
    }
    mutating func stepBell(_ dt: Float) -> Bool {
        var now = bell
        var isBusy = false
        let down: Float = now.isPressed ? 1 : 0
        spring(&now.down, &now.downSpeed, to: down, hz: now.isPressed ? 11 : 6, damp: isCalm || now.isPressed ? 1 : 0.5, dt)
        if abs(now.down - down) + abs(now.downSpeed) * 0.05 > 0.004 { isBusy = true } else { (now.down, now.downSpeed) = (down, 0) }
        func go(_ v: inout Float, _ to: Float) {
            guard v != to else { return }
            isBusy = true
            v = isCalm || abs(v - to) < 0.01 ? to : ease(v, to: to, rate: 14, dt)
        }
        go(&now.sound, now.hasSound ? 1 : 0)
        go(&now.here, isNear ? 0 : 1)
        let w: Float = 2 * .pi * 5.2
        now.swingSpeed += (-w * w * now.swing - 7 * now.swingSpeed) * dt
        now.swing += now.swingSpeed * dt
        if abs(now.swing) + abs(now.swingSpeed) * 0.03 > 0.01 { isBusy = true } else { (now.swing, now.swingSpeed) = (0, 0) }
        bell = now
        return isBusy
    }
}
