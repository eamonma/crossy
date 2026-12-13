// The analysis bundle as the completed room reads it (the RosterMember pattern, ARCHITECTURE.md
// AD-2: CrossyUI names its own plain types, and the protocol twins stay in their ring). The
// composition root fetches `GET /games/{id}/analysis` through CrossyAPI and maps its
// `AnalysisView` into this before the room ever sees it, so CrossyUI keeps importing only
// CrossyStore and CrossyDesign.
//
// The Analysis panel retired on iOS (ROADMAP 18.5.6), and with it every reader of the
// momentum, the moments, the titles and the sittings. The room keeps one reader: the
// completion bloom paints `owners`, who solved each cell FIRST (design/post-game/ANALYSIS.md,
// engine `solveTrace`), distinct from the live event log's last-writer `by`, and the sealed pill
// says solo or together from them. The bundle on the wire keeps every field (ENDGAME.md
// section 9). It carries userIds and cells only, never a letter (INV-6).

import Foundation
import Observation

/// The analysis bundle for one completed game, as the room reads it: `owners` maps a cell index
/// to the userId who first got it right.
public struct RoomAnalysis: Equatable, Sendable {
    /// Cell index to first-correct writer's userId: the mosaic's colors.
    public let owners: [Int: String]

    public init(owners: [Int: String]) {
        self.owners = owners
    }

    /// Distinct solvers who own at least one square: solo or together (CopyCompany).
    public var solverCount: Int { Set(owners.values).count }
}

/// A seconds count as `M:SS`, or `H:MM:SS` past an hour, matching the web's
/// formatMSS (apps/web/src/ui/analysisReadout.ts) byte for byte: seconds floored,
/// the seconds and (when hours show) minutes fields zero-padded, negatives and
/// non-finite input clamped to "0:00" so a degenerate span never reads "NaN:NaN".
/// The one CrossyUI clock formatter (the endgame's clock digits read it). Pure so it
/// pins headlessly.
func formatMSS(_ seconds: Double) -> String {
    let safe = seconds.isFinite ? seconds : 0
    let total = max(0, Int(safe.rounded(.down)))
    let hours = total / 3600
    let minutes = (total % 3600) / 60
    let secs = total % 60
    let pad = { (n: Int) in String(format: "%02d", n) }
    return hours > 0 ? "\(hours):\(pad(minutes)):\(pad(secs))" : "\(minutes):\(pad(secs))"
}

/// The analysis fetch's state machine, the thin observable the solve screen drives.
/// The bundle is fetched exactly once per completed room, off an injected async
/// closure (the composition root closes over the REST client and game id, keeping
/// CrossyUI out of the REST ring). A completion can be observed over the socket a
/// beat before the session has flushed `completed_at` to Postgres, so the endpoint
/// 404s for a short window right after a live finish; the load retries a few times
/// before it calls the game `absent` (the web client's completion-race guard,
/// apps/web completionAttribution).
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class AnalysisModel {
    /// The fetch's four states: not yet asked, in flight, resolved, or given up
    /// (a 404 past the retries, or a genuine absence).
    public enum Phase: Equatable, Sendable {
        case idle
        case loading
        case ready(RoomAnalysis)
        case absent
    }

    public private(set) var phase: Phase = .idle

    @ObservationIgnored private var task: Task<Void, Never>?

    public init() {}

    /// The resolved bundle, or nil until it lands.
    public var bundle: RoomAnalysis? {
        if case let .ready(bundle) = phase { return bundle }
        return nil
    }

    /// Kick the one fetch for this room. Idempotent: a second call while a fetch is
    /// in flight or already resolved is a no-op, so every observation of the
    /// completed room can ask without racing. `fetch` returns nil on any failure (a 404,
    /// transport weather, a decode fault); the retries cover the completion race,
    /// after which `absent` stands.
    public func load(
        tries: Int = 3,
        delay: Duration = .milliseconds(700),
        _ fetch: @escaping () async -> RoomAnalysis?
    ) {
        guard case .idle = phase else { return }
        phase = .loading
        task?.cancel()
        task = Task { @MainActor [weak self] in
            for attempt in 0..<max(1, tries) {
                if Task.isCancelled { return }
                if let bundle = await fetch() {
                    guard !Task.isCancelled else { return }
                    self?.phase = .ready(bundle)
                    return
                }
                if attempt < tries - 1 {
                    try? await Task.sleep(for: delay)
                }
            }
            guard !Task.isCancelled else { return }
            self?.phase = .absent
        }
    }
}
