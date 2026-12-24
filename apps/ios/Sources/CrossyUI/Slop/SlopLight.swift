// How the art may move, how the phone is held, and the feel of things in the hand.

import Foundation

/// How much of the art moves. The board, the words and everything that can be pressed are the same in all three.
enum SlopLight: Equatable {
    /// The light follows how the phone is held.
    case moving
    /// Low Power Mode: the light stands still and nothing is drawn again until something changes. Things still
    /// come, go and can be scratched.
    case steady
    /// Reduce Motion: whole and still.
    case still

    init(reducesMotion: Bool, savesPower: Bool) {
        self = reducesMotion ? .still : savesPower ? .steady : .moving
    }
}

#if os(iOS)
    import CoreHaptics
    import CoreMotion
    import SwiftUI

    extension SlopLight {
        /// What the settings say, for the first frame.
        @MainActor static var now: SlopLight {
            SlopLight(
                reducesMotion: UIAccessibility.isReduceMotionEnabled,
                savesPower: ProcessInfo.processInfo.isLowPowerModeEnabled)
        }
    }

    /// How the art may move now, as the settings change.
    struct SlopLightReader: ViewModifier {
        let onChange: (SlopLight) -> Void
        @Environment(\.accessibilityReduceMotion) private var reducesMotion
        @State private var savesPower = ProcessInfo.processInfo.isLowPowerModeEnabled

        func body(content: Content) -> some View {
            content
                .onReceive(
                    NotificationCenter.default.publisher(for: .NSProcessInfoPowerStateDidChange)
                        .receive(on: DispatchQueue.main)
                ) { _ in savesPower = ProcessInfo.processInfo.isLowPowerModeEnabled }
                .onChange(of: SlopLight(reducesMotion: reducesMotion, savesPower: savesPower), initial: true) { _, light in
                    onChange(light)
                }
        }
    }

    /// How far the phone is tipped from how its person holds it, both ways, about -1 to 1. It is read once a
    /// frame by whatever is lit. The way a person holds the phone becomes level after a few seconds.
    @MainActor
    final class SlopTilt {
        static let shared = SlopTilt()
        private let manager = CMMotionManager()
        private var rest: SIMD2<Double>?
        private(set) var value = SIMD2<Float>(0, 0)
        /// Which way is down, for things that fall.
        private(set) var down = SIMD2<Float>(0, 1)
        private var users = Set<ObjectIdentifier>()

        /// A screen with something lit is up and may move.
        func want(_ wants: Bool, _ who: AnyObject) {
            if wants { users.insert(ObjectIdentifier(who)) } else { users.remove(ObjectIdentifier(who)) }
            guard manager.isDeviceMotionAvailable, manager.isDeviceMotionActive == users.isEmpty else { return }
            if users.isEmpty {
                manager.stopDeviceMotionUpdates()
                rest = nil
                value = .zero
                down = SIMD2(0, 1)
            } else {
                manager.deviceMotionUpdateInterval = 1 / 60
                manager.startDeviceMotionUpdates()
            }
        }

        func step(_ seconds: Double) {
            guard !users.isEmpty, let gravity = manager.deviceMotion?.gravity else { return }
            let now = SIMD2(gravity.x, gravity.y)
            let level = rest ?? now
            rest = level + (now - level) * min(1, seconds / 4)
            let off = (now - level) * 2.6
            let aim = SIMD2(Float(max(-1.2, min(1.2, off.x))), Float(max(-1.2, min(1.2, off.y))))
            value += (aim - value) * Float(min(1, seconds * 14))
            let fall = SIMD2(Float(gravity.x), Float(-gravity.y))
            let length = max(0.35, (fall.x * fall.x + fall.y * fall.y).squareRoot())
            down = fall / length
        }
    }

    /// Each feel says one thing. Grit is foil coming off; a tick is a turn taken; a thud is something eaten; the
    /// warning is a wall one square ahead, with time left to turn; a drop is a crash.
    @MainActor
    final class SlopHand {
        static let shared = SlopHand()
        private var engine: CHHapticEngine?

        func wake() {
            guard CHHapticEngine.capabilitiesForHardware().supportsHaptics, engine == nil else { return }
            engine = try? CHHapticEngine()
            engine?.isAutoShutdownEnabled = true
            engine?.playsHapticsOnly = true
            engine?.resetHandler = { [weak self] in Task { @MainActor in try? self?.engine?.start() } }
        }

        private struct Tap {
            var at = 0.0
            var intensity: Float
            var sharpness: Float
            var long = 0.0
        }
        private func play(_ taps: [Tap]) {
            wake()
            guard let engine else { return }
            let events = taps.map { tap in
                CHHapticEvent(
                    eventType: tap.long > 0 ? .hapticContinuous : .hapticTransient,
                    parameters: [
                        CHHapticEventParameter(parameterID: .hapticIntensity, value: tap.intensity),
                        CHHapticEventParameter(parameterID: .hapticSharpness, value: tap.sharpness),
                    ], relativeTime: tap.at, duration: tap.long)
            }
            guard let pattern = try? CHHapticPattern(events: events, parameters: []),
                let player = try? engine.makePlayer(with: pattern)
            else { return }
            try? engine.start()
            try? player.start(atTime: CHHapticTimeImmediate)
        }

        /// One grain of foil. `speed` is 0 to 1.
        func grit(_ speed: Float) {
            play([Tap(intensity: 0.18 + speed * 0.4, sharpness: 0.75 + .random(in: 0...0.25))])
        }
        func turn() { play([Tap(intensity: 0.35, sharpness: 0.9)]) }
        func eat() { play([Tap(intensity: 0.8, sharpness: 0.35), Tap(at: 0.06, intensity: 0.4, sharpness: 0.7)]) }
        func wall() { play([Tap(intensity: 0.5, sharpness: 1), Tap(at: 0.05, intensity: 0.5, sharpness: 1)]) }
        func crash() {
            play([Tap(intensity: 1, sharpness: 0.1), Tap(at: 0.03, intensity: 0.6, sharpness: 0.05, long: 0.16)])
        }
        func press() { play([Tap(intensity: 0.5, sharpness: 0.6)]) }
        func strike() {
            play([Tap(intensity: 0.8, sharpness: 0.95), Tap(at: 0.02, intensity: 0.2, sharpness: 0.6, long: 0.12)])
        }
        func settle() { play([Tap(intensity: 0.9, sharpness: 0.2)]) }
        /// Along the holes, and off.
        func tear(_ seconds: Double) {
            let holes = 14
            play(
                (0..<holes).map { hole in
                    Tap(at: Double(hole) / Double(holes) * seconds, intensity: 0.35 + Float(hole) * 0.03, sharpness: 1)
                } + [Tap(at: seconds, intensity: 1, sharpness: 0.3)])
        }
        func ready() { play([Tap(intensity: 0.6, sharpness: 0.5), Tap(at: 0.12, intensity: 1, sharpness: 0.4)]) }
    }
#endif
