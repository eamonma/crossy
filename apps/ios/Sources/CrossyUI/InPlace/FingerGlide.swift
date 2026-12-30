// A thing a finger can catch at any moment, as it comes and as it goes. SwiftUI keeps where a view is going and not
// where it is, so a view caught half way would jump. This walks its own spring a frame at a time, as the board's
// step back and the clue list do, and so always knows where it is and how fast.

import CrossyDesign
import Foundation
import Observation
import SwiftUI

@MainActor
@Observable
final class FingerGlide {
    /// How far from home, in points.
    private(set) var at = CGSize.zero
    /// How much of it is there: 0 gone, 1 whole.
    private(set) var presence = 0.0
    @ObservationIgnored private(set) var speed = CGSize.zero
    @ObservationIgnored private(set) var isHeld = false

    @ObservationIgnored private var goal = CGSize.zero
    @ObservationIgnored private var presenceGoal = 0.0
    @ObservationIgnored private var presenceSpeed = 0.0
    @ObservationIgnored private var response = Motion.Springs.chromeResponse
    @ObservationIgnored private var damping = Motion.Springs.chromeDampingFraction
    @ObservationIgnored private var grabbedAt = CGSize.zero
    @ObservationIgnored private var last: Double?
    @ObservationIgnored private var running: Task<Void, Never>?
    /// How far a finger has taken it, so that a press on a button in it is still a press.
    @ObservationIgnored private(set) var travelled: CGFloat = 0

    /// With no way there.
    func put(_ at: CGSize, presence: Double) {
        running?.cancel()
        running = nil
        (self.at, goal, speed) = (at, at, .zero)
        (self.presence, presenceGoal, presenceSpeed) = (presence, presence, 0)
    }

    /// On its way, from wherever it is and at whatever speed it has.
    func go(
        to goal: CGSize, presence: Double, speed: CGSize? = nil,
        response: Double = Motion.Springs.chromeResponse,
        damping: Double = Motion.Springs.chromeDampingFraction
    ) {
        guard !isHeld else { return }
        self.goal = goal
        presenceGoal = presence
        if let speed { self.speed = speed }
        (self.response, self.damping) = (response, damping)
        run()
    }

    // MARK: - The finger

    func grab() {
        guard !isHeld else { return }
        running?.cancel()
        running = nil
        isHeld = true
        grabbedAt = at
        travelled = 0
        (speed, presenceSpeed) = (.zero, 0)
    }

    func drag(_ by: CGSize) {
        guard isHeld else { return }
        travelled = max(travelled, hypot(by.width, by.height))
        at = CGSize(width: grabbedAt.width + by.width, height: grabbedAt.height + by.height)
        
    }

    func release() { isHeld = false }

    /// Less and less the further it is taken where it does not go.
    nonisolated static func rubber(_ x: CGFloat, _ limit: CGFloat = 60) -> CGFloat {
        let far = abs(x)
        return (x < 0 ? -1 : 1) * limit * (1 - 1 / (far * 0.55 / limit + 1))
    }

    /// Where a throw would come to rest.
    static func throwing(_ at: CGFloat, _ speed: CGFloat) -> CGFloat { at + speed * 0.16 }

    // MARK: - The walk

    private func run() {
        guard running == nil else { return }
        last = nil
        running = Task { @MainActor [weak self] in
            #if os(iOS)
                let ticker = FrameTicker()
                defer { ticker.stop() }
                for await _ in ticker.frames() {
                    guard !Task.isCancelled, let self, self.tick() else { break }
                }
            #else
                while !Task.isCancelled, let self, self.tick() {
                    try? await Task.sleep(for: .milliseconds(8))
                }
            #endif
            if !Task.isCancelled { self?.running = nil }
        }
    }

    private func tick() -> Bool {
        let now = Date().timeIntervalSinceReferenceDate
        let dt = min(1 / 20, max(1 / 240, now - (last ?? now - 1 / 60)))
        last = now
        let steps = max(1, Int((dt * 480).rounded(.up)))
        for _ in 0..<steps {
            walk(&at.width, &speed.width, to: goal.width, dt / Double(steps))
            walk(&at.height, &speed.height, to: goal.height, dt / Double(steps))
            var (p, v) = (CGFloat(presence), CGFloat(presenceSpeed))
            walk(&p, &v, to: CGFloat(presenceGoal), dt / Double(steps), damping: 1)
            (presence, presenceSpeed) = (Double(p), Double(v))
        }
        let isThere =
            abs(at.width - goal.width) < 0.3 && abs(at.height - goal.height) < 0.3
            && abs(speed.width) < 4 && abs(speed.height) < 4 && abs(presence - presenceGoal) < 0.004
        if isThere { (at, speed, presence, presenceSpeed) = (goal, .zero, presenceGoal, 0) }
        return !isThere
    }

    private func walk(
        _ x: inout CGFloat, _ v: inout CGFloat, to goal: CGFloat, _ dt: Double, damping: Double? = nil
    ) {
        let w = 2 * Double.pi / response
        let pull = -w * w * Double(x - goal) - 2 * (damping ?? self.damping) * w * Double(v)
        v += CGFloat(pull * dt)
        x += v * CGFloat(dt)
    }
}
