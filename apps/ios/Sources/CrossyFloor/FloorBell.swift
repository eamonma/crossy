// The bell, as on a hotel's counter: a brass dome on a tall porcelain foot, with a flat button to press, the twin of
// apps/web/src/crews/floor/bell.ts. It stands on the ground under the floor, near a thumb, where no puzzle ever is,
// always the same size and never turned. A mark cut into its foot says whether there is sound. Pure.

import Foundation
import simd

public struct FloorBell: Sendable {
    /// Its foot's radius in points on a phone, and on anything as wide as `isWide` or wider.
    private static let sizes: (phone: Float, wide: Float) = (36, 42)
    private static let isWide: Float = 620
    /// How far it is from the edges of the screen, and at most from its middle.
    private static let off: Float = 8
    private static let beside: Float = 214
    /// How far it reaches up the screen from the middle of its foot, in its radii.
    public static let tall: Float = 1.58
    /// How far it leans toward a reader who looks down on it, and would see only its top.
    public static let leans: Float = 0.76
    /// Points under the floor that are the card's and the bell's.
    public static let strip: Float = 112

    /// How far down its button is.
    public internal(set) var down: Float = 0
    var downSpeed: Float = 0
    var isPressed = false
    public internal(set) var hasSound = false
    /// How it rocks while it rings, in radians.
    var shivers: Float = 0
    var shiversSpeed: Float = 0
    /// Close up there are puzzles where it would stand, and it is not there.
    public internal(set) var here: Float = 1

    static func radius(_ width: Float) -> Float { width < isWide ? sizes.phone : sizes.wide }
    static func across(_ width: Float) -> Float {
        min(width - radius(width) - off, width / 2 + beside)
    }
    /// Points to keep clear at the right of a card as wide as `card` at most, for the bell to stand beside it.
    public static func keeps(_ width: Float, card: Float) -> Float {
        let left = across(width) - radius(width) - off
        let room = width - left
        // On a wide screen the card is in the middle, and only has to move over a little.
        return min(room, 16 + 2 * max(0, width / 2 + card / 2 - left))
    }
}

extension FloorWorld {
    /// The middle of its foot on the screen, and how far that goes to each side.
    public var bellSeen: (at: SIMD2<Float>, radius: Float) {
        let r = FloorBell.radius(frame.size.x)
        // It is seen half from the side, so its foot is a low oval, and all of its height is above that.
        return (SIMD2(FloorBell.across(frame.size.x), frame.size.y - frame.bottom + FloorBell.strip - r * 0.5 - 16), r)
    }
    public func takesBell(at p: SIMD2<Float>) -> Bool {
        let seen = bellSeen
        return bell.here > 0.5 && simd_distance(p, seen.at - SIMD2(0, seen.radius * 0.53)) < seen.radius * 1.2
    }
    public var bellPose: FloorPose {
        let seen = bellSeen
        let ground: Float = -FloorShapes.thick
        let on = camera.floor(at: seen.at, in: frame, high: ground)
        let at = SIMD3(on.x, -on.y, ground)
        return FloorPose(
            at: at, turn: simd_quatf(angle: -FloorBell.leans, axis: SIMD3(1, 0, 0)),
            size: seen.radius / camera.see(at, in: frame).scale * bell.here)
    }
    /// The same for its dome and its button, which rock while it rings.
    public var domePose: FloorPose {
        let pose = bellPose
        return FloorPose(at: pose.at, turn: pose.turn * simd_quatf(angle: bell.shivers, axis: SIMD3(0, 1, 0)), size: pose.size)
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
        if on, !isCalm { bell.shiversSpeed = 1.9 }
    }
    mutating func stepBell(_ dt: Float) -> Bool {
        var now = bell
        let down: Float = now.isPressed ? 1 : 0
        spring(&now.down, &now.downSpeed, to: down, hz: now.isPressed ? 14 : 7, damp: isCalm || now.isPressed ? 1 : 0.5, dt)
        var isBusy = abs(now.down - down) + abs(now.downSpeed) * 0.02 > 0.004
        if !isBusy { (now.down, now.downSpeed) = (down, 0) }
        let here: Float = isNear || hockey != nil ? 0 : 1
        if now.here != here {
            isBusy = true
            now.here = isCalm || abs(now.here - here) < 0.01 ? here : ease(now.here, to: here, rate: 14, dt)
        }
        let w: Float = 2 * .pi * 9
        now.shiversSpeed += (-w * w * now.shivers - 9 * now.shiversSpeed) * dt
        now.shivers += now.shiversSpeed * dt
        if abs(now.shivers) + abs(now.shiversSpeed) * 0.02 > 0.0015 {
            isBusy = true
        } else {
            (now.shivers, now.shiversSpeed) = (0, 0)
        }
        bell = now
        return isBusy
    }
}
