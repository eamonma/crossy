// The chrome's own state: morph progresses and the reconnect deadline, one
// observable the room's overlays share. Kept apart from SelectionModel (the cursor)
// and GameStore (the wire) on purpose: chrome state is neither gameplay nor
// sequenced truth, and a composition root that owns the model can script it (the
// -i2bScript precedent drives screenshots through exactly this survivor of the
// view tree).
//
// The settle animators enforce the SP-i1 gesture discipline structurally: progress
// is the ONE source of geometry truth, stepped by hand here on release (the chrome
// spring's own critically damped curve, ChromeSettleCurve, no overshoot per
// DESIGN.md §7), and never implicitly animated. So there is no second animation
// system to retarget mid-gesture (the spasm SP-i1 diagnosed), and a finger that
// catches the surface mid-settle reads the true current progress and scrubs on
// from there.

import CoreGraphics
import CrossyDesign
import CrossyStore
import Foundation
import Observation

#if os(iOS)
    import QuartzCore
#endif

@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class RoomChromeModel {
    /// The clue bar's melt: 0 is the standing bar, 1 the open browser.
    public var meltProgress: CGFloat = 0

    /// True while a finger scrubs the melt (gesture bookkeeping for the views).
    public var isMeltDragging = false

    // The facts surface is a system sheet now (2026-07-12): the time pill's tap
    // presents RoomFactsSheet, which the system owns like the roster and share
    // menus, so the chrome model carries no facts progress. The
    // inflate-from-the-pill morph retired with the PillInflation prototype.

    /// When the reconnect adapter will dial next, for the quiet countdown
    /// (DESIGN.md §8). Set by the composition root; nil renders the bare word.
    public var reconnectRetryAt: Date?

    /// The kicked exit (EXPERIENCE.md Kicked): true replaces the room with its
    /// terminal screen and the one honest sentence. Set by the composition root
    /// when the transport surfaces the `kicked` notice; the store deliberately
    /// ignores the frame (PROTOCOL.md §6: it is followed by close 1008), so like
    /// the reconnect deadline this is the root's fact to set, not the store's.
    public var kicked = false

    /// The room was BORN WITH A SEED (the seeded-birth rule, DESIGN.md §4,
    /// 2026-07-12): a card-tap arrival recorded the tapped row's true member stack
    /// (PROTOCOL.md §12) and seeded the store's roster before the REST fetch, so the
    /// players and share pills stand identity-true from the push's first frame and
    /// the goo plays on live data. A deep link or a code-join has no card, so it
    /// stays false and the whole trailing cluster keeps the one-beat welcome
    /// arrival. The composition root's fact, like the reconnect deadline and the
    /// kicked flag; the store never knows whether its roster was seeded from a card
    /// or from REST (both land through `seedRoster`, gated to `connecting`). Read by
    /// ClusterPresence.showsPlayers/showsShare; the timer stays welcome-gated on
    /// both paths.
    public var seeded = false

    /// The account this phone is signed in to, which the welcome confirms. With it a finished room's page can
    /// say what it says to its reader before the welcome. The composition root's fact; nil where none is known.
    public var me: String?

    /// The first answer did not say whether the game is over (an older server), so nobody knows before the
    /// welcome, and the room is its board alone until then (FinishedOpening). The composition root's fact.
    public var endingUnsaid = false

    /// How the push opened the room (RoomOpening): Watch replay asks the endgame to play its
    /// replay from the top as it first stands. The composition root's fact, like `seeded`; the
    /// endgame reads it once through `takeOpening()`.
    public var opening: RoomOpening = .room

    /// The connection state the room presents, grace-gated (Track A-ios). The
    /// non-live pair (resyncing, reconnecting; PROTOCOL.md §7) reads as `live`
    /// until it has been continuously non-live for
    /// RoomWeather.reconnectOverlayGraceSeconds, then reveals its true register;
    /// recovery reverts it at once. The room feeds this into RoomWeather.from
    /// instead of the raw store state, so a routine Railway edge recycle never
    /// flashes the overlay. Presentation only: the store's SyncState, the
    /// transport, and the backoff are untouched, and input stays enabled
    /// throughout the window (the board dim is a non-interactive wash).
    public private(set) var presentedSync: SyncState = .connecting

    @ObservationIgnored private var overlayGate = ReconnectOverlayGate()
    /// The last observed store state, so the one-shot wake resolves the CURRENT
    /// register (a resyncing to reconnecting bounce updates this without
    /// restarting the shared grace timer).
    @ObservationIgnored private var observedSync: SyncState = .connecting
    @ObservationIgnored private var overlayGraceTask: Task<Void, Never>?

    @ObservationIgnored private var meltSettleTask: Task<Void, Never>?

    public init() {}

    // MARK: Reconnect overlay grace (Track A-ios, PROTOCOL.md §7)

    /// Fold one store connection-state observation, updating `presentedSync`. The
    /// room calls this on every SyncState change (and once on appear). One shared
    /// timer for the non-live pair: it arms only when the non-live ORIGIN changes,
    /// so a bounce between resyncing and reconnecting leaves the running grace
    /// alone and the overlay never flickers; recovery cancels it and reverts
    /// `presentedSync` immediately. `now` is injected so tests pin the timing.
    public func observeReconnectGrace(_ sync: SyncState, now: Date = Date()) {
        let previousSince = overlayGate.nonLiveSince
        observedSync = sync
        overlayGate.observe(sync, now: now)
        presentedSync = overlayGate.presentedSync(sync, now: now)
        // The origin is unchanged (a repeat observation of the same non-live
        // state, e.g. the status observer firing): leave the running timer be.
        guard overlayGate.nonLiveSince != previousSince else { return }
        overlayGraceTask?.cancel()
        overlayGraceTask = nil
        guard let remaining = overlayGate.secondsUntilPresented(now: now) else { return }
        overlayGraceTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(remaining))
            guard !Task.isCancelled, let self else { return }
            // Resolve the CURRENT register: the wake fires the pair's true
            // weather (which the bounce may have swapped) with no wire change.
            self.presentedSync = self.overlayGate.presentedSync(self.observedSync, now: Date())
            self.overlayGraceTask = nil
        }
    }

    /// Cancel the pending grace wake (room teardown). Idempotent.
    public func cancelReconnectGrace() {
        overlayGraceTask?.cancel()
        overlayGraceTask = nil
    }

    public var isBrowserOpen: Bool { meltProgress > 0 }

    // MARK: Settling (the one animation, on release)

    /// A finger touched the melt: whatever settle was in flight stops and the
    /// finger owns progress from wherever the surface actually is.
    public func meltTouched() {
        meltSettleTask?.cancel()
    }

    /// Settle the melt open or pour it back. `animated: false` cuts (Reduce
    /// Motion, scripted screenshots).
    public func settleMelt(open: Bool, animated: Bool = true) {
        meltSettleTask?.cancel()
        meltSettleTask = Self.walk(
            from: meltProgress, to: open ? 1 : 0, animated: animated
        ) { [weak self] value in
            self?.meltProgress = value
        }
    }

    /// The melt's forced pour-back (DESIGN.md §4: transient panels yield to
    /// intent, so another panel's opening or a terminal status pours the melt
    /// back). Never while a finger scrubs it: the finger owns progress (the
    /// SP-i1 discipline), so a dragged melt keeps its surface and the release
    /// settles it wherever the finger sends it.
    public func pourBackMeltUnlessDragging(animated: Bool = true) {
        guard !isMeltDragging else { return }
        settleMelt(open: false, animated: animated)
    }

    /// Scripted entry point (screenshots, deep links): land the browser with
    /// no gesture and no walk. (The roster has no scripted entry: a system
    /// menu cannot be presented programmatically, and its evidence is the
    /// device's, not a screenshot script's. The facts sheet is a system
    /// presentation now too, so it lost its scripted entry with the morph.)
    public func presentBrowser() {
        meltSettleTask?.cancel()
        meltProgress = 1
    }

    /// Bumped by every scripted fan step; the room observes it and applies
    /// `reactionFanStep` to its fan.
    public private(set) var reactionFanRequest = 0
    /// The latest scripted fan step (evidence only; never set in production).
    public private(set) var reactionFanStep: ReactionFanScriptStep = .hold

    /// Scripted entry point (screenshots; simctl cannot hold a finger): stand the
    /// verb row's fan open as a hold would, mid-slide over the second emoji, so the
    /// open fan and its highlight are capturable offline (design/solve/UX.md). A
    /// held fan has no idle timer, so it stands until a touch.
    public func presentReactionFan() {
        // A slide on a closed fan touches down first (one observed step).
        scriptReactionFan(.slide(1))
    }

    /// One scripted fan step, the same model call the key's gesture makes, so a
    /// timed script can record open, slide, fire, stand, idle and cancel offline.
    public func scriptReactionFan(_ step: ReactionFanScriptStep) {
        reactionFanStep = step
        reactionFanRequest += 1
    }

    /// Bumped by every scripted endgame intent (the demo's `-demoEndgameScript`; evidence
    /// only, never set in production): the room runs `endgameScriptAction` as the matching
    /// touch would, so a word's Story and the reaction homes are capturable offline.
    public private(set) var endgameScriptRequest = 0
    public private(set) var endgameScriptAction: EndgameCommand.Action?

    public func scriptEndgame(_ action: EndgameCommand.Action) {
        endgameScriptAction = action
        endgameScriptRequest += 1
    }

    /// What has come of the script (EndgamePageState).
    public internal(set) var endgamePage = EndgamePageState()

    /// A room intent a rig can script around the endgame (evidence only, never set in
    /// production): the bar's clue list, or the share menu's Share… row, as its tap would.
    public enum RoomScriptAction: Equatable, Sendable {
        case clueList
        case share
        /// The flare's line, as its tap would (design/solve/FLARE.md F12): go, back, dismiss.
        case flareGo
        case flareBack
        case flareDismiss
        /// A key under the letters, and a square of the board, as a finger on them would.
        case verb(VerbKey)
        case square(Int)
    }

    /// Evidence only (never set in production): hold the call key's fill at a fraction, so a
    /// still can show the hold mid-way (simctl cannot hold a finger for a measured time).
    public var callFillOverride: Double?

    /// Evidence only (never set in production): hold the board's step back this many seconds,
    /// so a still can catch the duck at its deepest on a loaded machine.
    public var duckHoldOverride: Double?

    /// Bumped by every scripted room intent (the demo's `-demoEndgameScript` items `clues` and
    /// `share`).
    public private(set) var roomScriptRequest = 0
    public private(set) var roomScriptAction: RoomScriptAction?

    public func scriptRoom(_ action: RoomScriptAction) {
        roomScriptAction = action
        roomScriptRequest += 1
    }

    /// A square held with no finger, and an item of its menu pressed (design/solve/ASKING.md A1, A6, A7). The
    /// menu between the two is the system's, and a test has neither.
    struct ScriptedHold: Equatable {
        let id: Int
        let cell: Int
        let choice: AskMenu.Choice?
    }

    private(set) var heldSquare: ScriptedHold?

    func holdSquare(_ cell: Int, choosing choice: AskMenu.Choice? = nil) {
        heldSquare = ScriptedHold(id: (heldSquare?.id ?? 0) + 1, cell: cell, choice: choice)
    }

    /// Bumped by every scripted deck touch (the demo's `-demoHoldBackspace`; evidence
    /// only, never set in production): the room applies `deckTouch` through the same
    /// press and release path as KeyDeck's fingers.
    public private(set) var deckTouchRequest = 0
    public private(set) var deckTouch: (key: DeckKey, down: Bool) = (.backspace, false)

    /// Scripted entry point (simctl cannot hold a finger): a deck key going down or up.
    public func scriptDeckTouch(_ key: DeckKey, down: Bool) {
        deckTouch = (key, down)
        deckTouchRequest += 1
    }

    /// Bumped by every scripted piece of writing (the demo's `-demoPen`; evidence only): the room gives its lines to
    /// the pen the way the Pencil's touches are given.
    public private(set) var penRequest = 0
    private(set) var penScript: [PenScript] = []
    /// Pieces of writing that are done: the pen has just been lifted from the last line of each.
    public internal(set) var penDone = 0

    /// A word written by nobody, a letter in each of these squares, or a square scribbled out where the letter is nil.
    public func scriptPen(_ letters: [(letter: Character?, cell: Int)]) {
        penScript = letters.map { PenScript(letter: $0.letter, cell: $0.cell) }
        penRequest += 1
    }

    /// The settle walk: the chrome spring's own curve (ChromeSettleCurve), one
    /// application per display frame. iOS awaits real frames through
    /// CADisplayLink; a slept interval is not frame-synced, and its jitter
    /// against the display read as lag on the owner's device (finding
    /// 2026-07-10). The macOS test build keeps the fine-sleep loop, which only
    /// tests ever see. Returns nil when the change was a cut. The melt is the
    /// only walk now, always on the critically damped chrome curve (the pill
    /// inflation's overshoot lever retired with the morph, 2026-07-12).
    private static func walk(
        from start: CGFloat, to target: CGFloat, animated: Bool,
        apply: @escaping @MainActor (CGFloat) -> Void
    ) -> Task<Void, Never>? {
        guard animated, abs(target - start) > 0.0005 else {
            apply(target)
            return nil
        }
        return Task { @MainActor in
            let began = Date.now
            #if os(iOS)
                let ticker = FrameTicker()
                defer { ticker.stop() }
                for await _ in ticker.frames() {
                    if Task.isCancelled { return }
                    if step(began: began, start: start, target: target, apply: apply) {
                        return
                    }
                }
            #else
                while !Task.isCancelled {
                    if step(began: began, start: start, target: target, apply: apply) {
                        return
                    }
                    try? await Task.sleep(for: .milliseconds(8))
                }
            #endif
        }
    }

    /// One spring application; true when the walk has arrived (which snaps the
    /// last fraction of a point so progress ends exactly at its endpoint).
    /// The settle curve is monotonic, so arrival is its fraction reaching 1.
    private static func step(
        began: Date, start: CGFloat, target: CGFloat,
        apply: @MainActor (CGFloat) -> Void
    ) -> Bool {
        let elapsed = Date.now.timeIntervalSince(began)
        let fraction = ChromeSettleCurve.fraction(at: elapsed)
        if fraction >= 1 {
            apply(target)
            return true
        }
        apply(start + (target - start) * CGFloat(fraction))
        return false
    }
}

/// The settle's curve: the chrome spring itself (DESIGN.md §7; response
/// Motion.Springs.chromeResponse, damping 1 so nothing overshoots), solved in
/// closed form and stepped by hand. A cubic ease-out read wrong on the owner's
/// device (2026-07-10): it stops instead of settling. This is the exact curve
/// `Animation.crossyChrome` would draw, without an animation system ever owning
/// progress (the SP-i1 law).
enum ChromeSettleCurve {
    /// Critically damped spring: x(t) = 1 - e^(-wt)(1 + wt), w = 2pi/response.
    /// Reports 1 once within a thousandth, so a walk terminates.
    static func fraction(at elapsed: TimeInterval) -> Double {
        guard elapsed > 0 else { return 0 }
        let t = 2 * Double.pi / Motion.Springs.chromeResponse * elapsed
        let fraction = 1 - exp(-t) * (1 + t)
        return fraction >= 0.999 ? 1 : fraction
    }
}

#if os(iOS)
    /// CADisplayLink bridged to an AsyncStream: each yield is one real display
    /// frame, ProMotion included, so a walk steps exactly once per frame. Shared
    /// by every hand-stepped walk in the room (the melt's settle here, the
    /// camera's follow pan in CrossyGridView): a slept interval is not
    /// frame-synced, and its jitter read as lag on the owner's device
    /// (finding 2026-07-10).
    @MainActor
    final class FrameTicker: NSObject {
        private var link: CADisplayLink?
        private var continuation: AsyncStream<Void>.Continuation?

        func frames() -> AsyncStream<Void> {
            AsyncStream { continuation in
                self.continuation = continuation
                let link = CADisplayLink(target: self, selector: #selector(tick))
                link.add(to: .main, forMode: .common)
                self.link = link
            }
        }

        @objc private func tick() {
            continuation?.yield()
        }

        /// The link retains its target; invalidating breaks the cycle. Callers
        /// pair every `frames()` with a `stop()` (the walk's `defer`).
        func stop() {
            link?.invalidate()
            link = nil
            continuation?.finish()
            continuation = nil
        }
    }
#endif
