// What the floor's crystal feels like in the hand (FloorFeel): the drag of glass on porcelain for as long as it
// moves, and a knock for each thing it meets.

#if os(iOS)
    import CoreHaptics
    import CrossyFloor

    @MainActor
    final class FloorHand {
        private var engine: CHHapticEngine?
        /// The drag, one long note whose strength follows the crystal.
        private var note: CHHapticAdvancedPatternPlayer?
        private var isSounding = false

        func wake() {
            guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
            if engine == nil {
                engine = try? CHHapticEngine()
                engine?.isAutoShutdownEnabled = true
                engine?.playsHapticsOnly = true
                // Whatever stops it takes the note with it, so the next touch makes both again.
                engine?.resetHandler = { [weak self] in Task { @MainActor in self?.forget() } }
                engine?.stoppedHandler = { [weak self] _ in Task { @MainActor in self?.forget() } }
            }
            try? engine?.start()
        }
        private func forget() {
            note = nil
            isSounding = false
        }

        /// The crystal goes at so many points a second.
        func drag(speed: Float, isOnGlaze: Bool) {
            let (intensity, sharpness) = FloorFeel.drag(speed: speed, isOnGlaze: isOnGlaze)
            guard intensity > 0 else { return quiet() }
            if note == nil {
                let one = CHHapticEvent(
                    eventType: .hapticContinuous,
                    parameters: [
                        CHHapticEventParameter(parameterID: .hapticIntensity, value: 1),
                        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0),
                    ], relativeTime: 0, duration: 30)
                // It starts at nothing, and is brought up to the crystal's own strength.
                let hush = CHHapticDynamicParameter(parameterID: .hapticIntensityControl, value: 0, relativeTime: 0)
                guard let engine, let pattern = try? CHHapticPattern(events: [one], parameters: [hush]) else { return }
                note = try? engine.makeAdvancedPlayer(with: pattern)
                note?.loopEnabled = true
            }
            let now = [
                CHHapticDynamicParameter(parameterID: .hapticIntensityControl, value: intensity, relativeTime: 0),
                CHHapticDynamicParameter(parameterID: .hapticSharpnessControl, value: sharpness, relativeTime: 0),
            ]
            if !isSounding {
                try? note?.start(atTime: CHHapticTimeImmediate)
                isSounding = true
            }
            try? note?.sendParameters(now, atTime: CHHapticTimeImmediate)
        }
        func quiet() {
            guard isSounding else { return }
            try? note?.stop(atTime: CHHapticTimeImmediate)
            isSounding = false
        }

        func feel(_ told: FloorTold) {
            let taps = FloorFeel.taps(for: told)
            let events = taps.map { tap in
                CHHapticEvent(
                    eventType: tap.long > 0 ? .hapticContinuous : .hapticTransient,
                    parameters: [
                        CHHapticEventParameter(parameterID: .hapticIntensity, value: tap.intensity),
                        CHHapticEventParameter(parameterID: .hapticSharpness, value: tap.sharpness),
                    ], relativeTime: tap.after, duration: tap.long)
            }
            guard let engine, let pattern = try? CHHapticPattern(events: events, parameters: []) else { return }
            try? engine.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
        }
    }
#endif
