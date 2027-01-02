// What the room's bar has, worked out from the room: which pieces stand, what the clock and the share menu read, and when.
// The bar draws it (RoomBar.swift). What a press does is the room's own, and the screen says it.

import CrossyStore
import Foundation

@available(iOS 18.0, macOS 14.0, *)
extension RoomBarInputs {
    /// What a press on each piece does.
    struct Presses {
        let back: () -> Void
        let openClueList: () -> Void
        /// The time. It presents the facts sheet, mid-solve only, so that a press on a sealed terminal pill does nothing.
        let openFacts: () -> Void
        let copyShareLink: () -> Void
        let shareInvite: () -> Void
        let joinIn: () -> Void
        let kick: (String) -> Void
        let goTo: (RosterMember) -> Void
        /// The faces, where the board can be stepped back from (Around/).
        let stepBack: (() -> Void)?
    }

    /// The share menu's own: the link in hand, and what leads or follows it.
    struct Share {
        let invite: (url: URL, code: String)?
        let card: ShareMenuCard?
        let link: ShareMenuLink?
        let crews: CrewInviteHere?
    }

    /// `isSettled` is false until the push has come to rest, and `replay` is the finished board's own clock.
    @MainActor
    init(
        store: GameStore, chrome: RoomChromeModel, isSettled: Bool, ground: GridGround, members: [RosterMember],
        status: RoomStatus, surface: PostGameSurface, replay: EndgameReplayReading, company: CopyCompany,
        layouts: WideOffer?, share: Share, presses: Presses
    ) {
        // The bar's item set freezes until the push settles (the mid-transition paint finding, DESIGN.md §4): presence
        // computes against `connecting` until then, so nothing inserts into a bar the system will not composite. The
        // seeded players and share pills predate the freeze (they are the birth shape, standing from the push's first
        // frame); only the timer and the unseeded cluster wait out the settle beat.
        let sync: SyncState = isSettled ? store.sync : .connecting
        self.init(
            ground: ground,
            weather: RoomWeather.from(sync: chrome.presentedSync),
            reconnectRetryAt: chrome.reconnectRetryAt,
            firstFillAt: store.firstFillAt,
            // The clock freezes at either terminal instant: completion freezes it by design (ID-2), and an abandoned
            // room is terminal and quiet (EXPERIENCE.md), so its clock stops at the abandonment rather than ticking
            // over a dead board.
            completedAt: store.completedAt ?? store.abandonedAt,
            // Once solved, the pill reads the stats' active time (D29), as the facts sheet does, so the replay's end
            // and the pill at rest agree.
            headlineSeconds: store.stats?.headlineSolveSeconds,
            // Paper's clock (EndgameRoomClock.swift): the replay's moment while it is away from the finished board,
            // nil at rest and everywhere else.
            replay: surface.showsEndgame ? replay : nil,
            members: members,
            // No custom panel stands over the bar anymore (the facts card became a system sheet, which dims the room
            // rather than burying a pill in our glass), so no pill is ever eclipsed: both stand for the sheet's life.
            backHandedOff: false,
            timeHandedOff: false,
            // Each trailing piece gates per the seeded-birth rule (DESIGN.md §4 toolbar amendment, §12): the timer
            // waits for the welcome on both paths (its clock needs the welcome), while the players and share pills
            // stand from the push's first frame when the room was born with a seed (chrome.seeded), so a card-tap
            // arrival keeps them standing across the withheld→ready swap and the goo plays on live data. Unseeded, all
            // three wait for the welcome (the one-beat fallback). ClusterPresence is the one pure seam; share keeps
            // `hasShare` on top for its payload gate.
            showsTimer: ClusterPresence.showsTimer(sync: sync),
            showsPlayers: ClusterPresence.showsPlayers(sync: sync, seeded: chrome.seeded),
            showsShare: ClusterPresence.showsShare(sync: sync, seeded: chrome.seeded),
            hasShare: share.invite != nil,
            onBack: presses.back,
            // The endgame's record takes the clue slot's space, so its room reaches the clue list from the bar
            // (18.5.4); nil everywhere else.
            onOpenClueList: EndgameClueList.standsInBar(surface) ? presses.openClueList : nil,
            wideOffer: isSettled ? layouts : nil,
            onTapTimePill: presses.openFacts,
            // Share is the system's own menu: the code for its titled section, the link the QR and copy rows carry, and
            // the app-target seams.
            shareCode: share.invite?.code,
            shareUrlString: share.invite?.url.absoluteString,
            onCopyShareLink: presses.copyShareLink,
            onShareInvite: presses.shareInvite,
            shareCard: share.card,
            shareLink: share.link,
            crewInvite: share.crews,
            status: status,
            company: company,
            selfUserId: store.selfUserId,
            onJoinIn: presses.joinIn,
            onKick: presses.kick,
            onGoTo: presses.goTo,
            onStepBack: presses.stepBack,
            // No room surface reads a bar item's frame anymore: the melt and the board both stand on the layout (Home
            // Row).
            reportFrame: { _, _ in })
    }
}
