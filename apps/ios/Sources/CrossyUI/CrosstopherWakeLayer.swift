// The finish wake on the board: the model the solve screen feeds at the live completion edge, and
// the layer the grid draws it in. A room with a finished page turns its board to bisque at the
// finish, so there the page draws him, over that. He is drawn over the board, never in it: a
// hit-inert layer on the block's cell, through the grid camera's transform, so nothing the board
// does is touched and nothing here can move the board. From a cell of 56 pt he is the rendered tile; below that, a flat
// face with drawn eyes. The iOS twin of apps/web/src/crosstopher/FinishWake.tsx and WakeMount.tsx.

import CrossyDesign
import Foundation
import Observation
import SwiftUI

/// What the board draws while he is up: which wake, the block he is, where he looks.
public struct ShownWake: Equatable, Sendable {
    public var kind: WakeKind
    public var block: Int
    public var gaze: SIMD2<Double>
}

/// The board's wakes for one room: the finish wake, once, from the celebration gate's one firing
/// (INV-3, `observeEdge`), and the milestone glance at half and three quarters of the live fill
/// (`observeFill`). He is one character, and the finish always wins: it cuts a glance short and
/// plays in full; a glance while another wake plays is dropped, never queued. Each holds for its
/// beats, then lets go.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class FinishWakeModel {
    /// The finish wake while it plays, else nil.
    public private(set) var wake: FinishWake?
    /// The milestone glance while it plays, else nil.
    public private(set) var glance: MilestoneGlance?
    /// When the one playing began, on the reference clock.
    public private(set) var startedAt: TimeInterval?
    /// How many finish wakes this room has played: at most one.
    public private(set) var plays = 0
    @ObservationIgnored private var decided = false
    @ObservationIgnored private var endTask: Task<Void, Never>?
    @ObservationIgnored private var busyUntil = -Double.infinity
    @ObservationIgnored private var holder: WakeKind?
    @ObservationIgnored private var watch: MilestoneWatch?
    /// The milestones played per game in this app session, keyed by the room's code.
    private static var spentByGame: [String: Set<Double>] = [:]

    public init() {}

    /// What the board draws now, if anything.
    public var shown: ShownWake? {
        if let wake { return ShownWake(kind: .finish, block: wake.block, gaze: wake.gaze) }
        if let glance {
            return ShownWake(kind: .milestone, block: glance.block, gaze: glance.gaze)
        }
        return nil
    }

    /// A finish in a room that has a finished page is drawn there, over the bisque that covers the room's board.
    var finishesOnThePage = false
    /// Each of the two boards has its own of `shown`, and never both of them.
    var onThePage: ShownWake? { finishesOnThePage && wake != nil ? shown : nil }
    var onTheBoard: ShownWake? { onThePage == nil ? shown : nil }

    /// The black square of the page that is him at `now` and nothing else, until he settles into it again.
    func square(at now: TimeInterval) -> Int? {
        guard let him = onThePage, let startedAt, FinishWakeBeats.lifted(elapsed: now - startedAt, kind: him.kind)
        else { return nil }
        return him.block
    }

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
                bloom: true, finalCell: finalCell, reduce: reduceMotion, cols: cols, blocks: blocks),
            take(.finish, now: now)
        else { return }
        self.wake = wake
        plays += 1
    }

    /// A live fill (GameStore.onLiveFill): `cell` now holds a letter or not, `before` the squares
    /// that held one just before. `memoryKey` names the game for the session's once-per-milestone.
    public func observeFill(
        cell: Int, filled: Bool, before: Set<Int>, reduceMotion: Bool, cols: Int, rows: Int,
        blocks: Set<Int>, memoryKey: String?,
        now: TimeInterval = Date.now.timeIntervalSinceReferenceDate
    ) {
        // A room retargets from its stand-in grid when the puzzle lands: a new board, a new watch.
        let same = watch.map { $0.cols == cols && $0.rows == rows && $0.blocks == blocks } ?? false
        var w =
            (same ? watch : nil)
            ?? MilestoneWatch(
                cols: cols, rows: rows, blocks: blocks, filled: before,
                spent: memoryKey.flatMap { Self.spentByGame[$0] } ?? [])
        w.reseed(before)
        let glance = w.step(cell: cell, filled: filled, reduce: reduceMotion)
        watch = w
        if let memoryKey { Self.spentByGame[memoryKey] = w.spent }
        guard let glance, take(.milestone, now: now) else { return }
        self.glance = glance
    }

    /// Whether a wake of `kind` may play from `now`; if so it holds the board. The finish always
    /// wins: it cuts a glance short and plays in full, while a glance that would land during a
    /// finish, or during another glance, is dropped.
    private func take(_ kind: WakeKind, now: TimeInterval) -> Bool {
        if now < busyUntil {
            guard kind == .finish, holder != .finish else { return false }
            glance = nil
        }
        let length = FinishWakeBeats.duration(kind)
        holder = kind
        busyUntil = now + length
        startedAt = now
        endTask?.cancel()
        endTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(length))
            guard !Task.isCancelled else { return }
            self?.finish()
        }
        return true
    }

    /// The beats are over: the board is the board again.
    func finish() {
        wake = nil
        glance = nil
        startedAt = nil
    }
}

/// The layer the grid draws a wake in: the block's cell, through the camera.
@available(iOS 17.0, macOS 14.0, *)
struct FinishWakeLayer: View {
    let wake: ShownWake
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
            let phase = FinishWakeBeats.phase(elapsed: t, kind: wake.kind)
            let up = FinishWakeBeats.lifted(elapsed: t, kind: wake.kind)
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

/// Him over the finished page's board, where he goes with the board as it steps back. The titles' stage comes over him.
struct PageWakeLayer: View {
    let wake: FinishWakeModel
    let frame: EndgameTitlesFrame
    let ground: GridGround
    let around: AroundBoard?

    var body: some View {
        if let him = wake.onThePage, let startedAt = wake.startedAt {
            FinishWakeLayer(wake: him, startedAt: startedAt, cols: frame.puzzle.cols, camera: frame.camera, ground: ground)
                .frame(width: frame.viewport.width, height: frame.viewport.height)
                .modifier(StepsBackWithBoard(around: around, camera: frame.camera, puzzle: frame.puzzle))
                .offset(x: frame.viewport.minX, y: frame.viewport.minY)
        }
    }
}
