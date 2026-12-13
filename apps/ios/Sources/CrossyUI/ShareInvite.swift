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
