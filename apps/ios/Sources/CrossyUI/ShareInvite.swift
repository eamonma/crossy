// The room's shareable invite URL (the share card's payload: the link the copy
// row carries, the QR encodes, and the system share sheet sends). The canonical
// short form the web app emits: `https://crossy.ing/{CODE}`, the invite code as
// the sole capability a new visitor needs to self-join. No gameId, no query, no
// name: a member gets the room from GET /games/{id}, and no receiving surface
// reads anything but the code off the URL (InviteScan digests only the code). A
// nil code means there is nothing to share yet, exactly as the web popover's
// fallback message reads.

import CrossyCopy
import Foundation

public enum ShareInvite {
    /// crossy.ing is the short-link host the web app emits and an app associated
    /// domain (Crossy.entitlements `applinks:crossy.ing`), the host Universal
    /// Links resolve the short form against.
    public static let origin = "https://crossy.ing"

    /// The shareable URL for a room, or nil when there is no code to share yet
    /// (a room the local client has not yet received `inviteCode` for). The
    /// `gameId` is retained for call-site symmetry with the room model; the
    /// short link carries only the code.
    public static func url(gameId: String, code: String?) -> URL? {
        guard let code, !code.isEmpty else { return nil }
        return URL(string: "\(origin)/\(code)")
    }

    /// What the Share… row sends with the link, or nil for the link alone. A room still solving
    /// invites, so the link goes alone, as it always has. A solved room's share describes the
    /// solve instead of inviting anyone to join, in the sealed pill's own words
    /// (room.clock.solved), so the share and the pill never disagree. An ended room sends the
    /// link alone.
    public static func message(status: RoomStatus, company: CopyCompany, time: String) -> String? {
        guard status == .completed else { return nil }
        return Copy.room.clock.solved(company: company.rawValue, time: time)
    }
}

/// Which link the share menu passes on. While the room invites, and once a host ended it, that
/// is the room's invite link (ShareInvite.url). Once the room is solved it is the solve's public
/// share link (`/s/{token}`, PROTOCOL.md §12, Share links): the invite link's preview is fixed
/// generic copy ("You're invited") that never reads board state, so a finished room shared by
/// its invite link reads as an invitation to a game that is over.
///
/// The share link is minted on the first solved Copy link, Share… or QR (`POST
/// /games/{id}/share`, idempotent server-side) and kept for the room's life; rows that ask while
/// it is out share the one request. A failed mint passes on the invite link, which still opens the
/// room, now finished; the failure is not kept, so the next tap asks again. The composition root
/// supplies the mint (it owns the REST client, AD-2).
@MainActor
public final class SolvedShareLink {
    private let mint: @MainActor () async -> URL?
    private var minted: URL?
    private var inFlight: Task<URL?, Never>?

    public init(mint: @escaping @MainActor () async -> URL?) {
        self.mint = mint
    }

    /// The link to pass on for a room in `status` whose invite link is `room`.
    public func link(status: RoomStatus, room: URL) async -> URL {
        guard status == .completed else { return room }
        if let minted { return minted }
        let attempt = inFlight ?? Task { await mint() }
        inFlight = attempt
        let url = await attempt.value
        if inFlight == attempt { inFlight = nil }
        guard let url else { return room }
        minted = url
        return url
    }
}

/// The share menu's one link: Copy link writes it, Share… sends it, the QR code holds it, so the
/// three cannot drift. The room's invite while it plays or after a host ended it; once solved,
/// the solve's share link through SolvedShareLink, or the invite if that link can't be made. With
/// no mint (the offline demo) it is the invite.
public struct ShareMenuLink: Sendable {
    public let invite: URL
    public let status: RoomStatus
    private let solvedLink: SolvedShareLink?

    public init(invite: URL, status: RoomStatus, solvedLink: SolvedShareLink?) {
        self.invite = invite
        self.status = status
        self.solvedLink = solvedLink
    }

    /// Whether the room is solved, so the menu speaks of the finished puzzle, not of joining.
    public var solved: Bool { status == .completed }

    /// The URL every row passes on.
    @MainActor
    public func url() async -> URL {
        guard let solvedLink else { return invite }
        return await solvedLink.link(status: status, room: invite)
    }
}
