// The finish wake on the board: the model the solve screen feeds at the live completion edge, and
// the layer the grid draws it in. He is drawn over the board, never in it: a hit-inert layer on the
// block's cell, through the grid camera's transform, so nothing the board does is touched and
// nothing here can move the board. From a cell of 56 pt he is the rendered tile; below that, a flat
// face with drawn eyes. The iOS twin of apps/web/src/crosstopher/FinishWake.tsx and WakeMount.tsx.

import CrossyDesign
import Foundation
import Observation
import SwiftUI

/// The wake's one run per room. The solve screen calls `observeEdge` from the celebration gate's
/// one firing (INV-3); the model decides once, holds the wake for its beats, then lets it go.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class FinishWakeModel {
    /// The wake while it plays, else nil.
    public private(set) var wake: FinishWake?
    /// When it began, on the reference clock.
    public private(set) var startedAt: TimeInterval?
    /// How many wakes this room has played: at most one.
    public private(set) var plays = 0
    @ObservationIgnored private var decided = false
    @ObservationIgnored private var endTask: Task<Void, Never>?

    public init() {}

    /// The live completion edge, with the finishing square and the board. Decides once per room:
    /// a second edge (there is none in a room, INV-3) never wakes him again.
    public func observeEdge(
        finalCell: Int?, reduceMotion: Bool, cols: Int, blocks: Set<Int>,
        now: TimeInterval = Date.now.timeIntervalSinceReferenceDate
    ) {
        guard !decided else { return }
        decided = true
        guard
            let wake = FinishWakeChooser.wake(
                bloom: true, finalCell: finalCell, reduce: reduceMotion, cols: cols, blocks: blocks)
        else { return }
        self.wake = wake
        startedAt = now
        plays += 1
        endTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(FinishWakeBeats.duration))
            guard !Task.isCancelled else { return }
            self?.finish()
        }
    }

    /// The beats are over: the board is the board again.
    func finish() {
        wake = nil
        startedAt = nil
    }
}

/// The layer the grid draws the wake in: the block's cell, through the camera.
@available(iOS 17.0, macOS 14.0, *)
struct FinishWakeLayer: View {
    let wake: FinishWake
    let startedAt: TimeInterval
    let cols: Int
    let camera: GridCamera
    let ground: GridGround

    var body: some View {
        let rect = GridModule.cellRect(wake.block, cols: cols)
        let cell = CGRect(
            x: rect.minX * camera.scale + camera.offset.x,
            y: rect.minY * camera.scale + camera.offset.y,
            width: rect.width * camera.scale, height: rect.height * camera.scale)
        // Tile or flat is chosen at the cell size the finish happened at.
        let glazed = cell.width >= FinishWakeBeats.glazeAt
        TimelineView(.animation) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate - startedAt
            let phase = FinishWakeBeats.phase(elapsed: t)
            let up = FinishWakeBeats.lifted(elapsed: t)
            ZStack {
                // His cell, as he lifts out of it: the board's hairline colour, an empty frame.
                Rectangle()
                    .fill(Color(rgb: ground.board.gridLine))
                    .frame(width: cell.width, height: cell.height)
                    .opacity(up ? 1 : 0)
                him(glazed: glazed, phase: phase, size: cell.size)
                    .rotationEffect(.degrees(up ? -4 : 0))
                    .opacity(up ? 1 : 0)
            }
            .animation(
                .timingCurve(0.23, 1, 0.32, 1, duration: FinishWakeBeats.liftDuration), value: up)
            .frame(width: cell.width, height: cell.height)
            .position(x: cell.midX, y: cell.midY)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func him(glazed: Bool, phase: FinishWakeBeats.Phase, size: CGSize) -> some View {
        let expression = FinishWakeBeats.expression(phase)
        let gaze = phase == .look ? wake.gaze : nil
        // Seven seconds is long enough to stare: he blinks on his own while he looks, as on the web.
        let blinks = phase == .look
        if glazed {
            CrosstopherView(
                face: .plate("tile"), expression: expression, gaze: gaze, blinks: blinks)
                .frame(width: size.width * 1.1, height: size.height * 1.1)
                .shadow(
                    color: Color(red: 20 / 255, green: 16 / 255, blue: 8 / 255).opacity(0.28),
                    radius: 1.5, y: 2)
        } else {
            ZStack {
                RoundedRectangle(cornerRadius: size.width * 0.14, style: .continuous)
                    .fill(Color(rgb: ground.board.block))
                CrosstopherView(
                    face: .flat(ink: ground.board.block), expression: expression, gaze: gaze,
                    blinks: blinks)
            }
            .frame(width: size.width, height: size.height)
        }
    }
}
