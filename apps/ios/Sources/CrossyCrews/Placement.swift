// Where a person's invitations show, given the answer to `GET /invitations` and where the person is
// (PROTOCOL.md section 12d, "Where an invitation shows"), pinned by vectors/crews/placement.json; the twin
// of packages/protocol/src/crews/placement.ts. Pure: the app keeps what is drawn and passes it back as
// `shown`.
import CrossyProtocol

/// The answer to `GET /invitations`, reduced to what decides where things go.
public struct InvitationsToPlace: Sendable, Equatable {
    public struct Waiting: Sendable, Equatable {
        public enum Kind: String, Sendable {
            case puzzle
            /// A puzzle being made, which shows wherever a puzzle does.
            case wait
            case crew
        }

        public let id: String
        public let kind: Kind
        public let crewId: String
        public let askedAt: String
        /// Not yet put aside or seen.
        public var toast: Bool
        /// The finished room this follows.
        public let fromGameId: String?

        public init(
            id: String, kind: Kind, crewId: String, askedAt: String, toast: Bool,
            fromGameId: String?
        ) {
            self.id = id
            self.kind = kind
            self.crewId = crewId
            self.askedAt = askedAt
            self.toast = toast
            self.fromGameId = fromGameId
        }
    }

    public struct Row: Sendable, Equatable {
        public let id: String
        public let crewId: String

        public init(id: String, crewId: String) {
            self.id = id
            self.crewId = crewId
        }
    }

    public var waiting: [Waiting]
    public var passed: [Row]
    public var ended: [Row]
    /// `CrewNotice.id`: `quiet:{crewId}`, `removed:{crewId}`.
    public var notices: [String]

    public init(waiting: [Waiting], passed: [Row], ended: [Row], notices: [String]) {
        self.waiting = waiting
        self.passed = passed
        self.ended = ended
        self.notices = notices
    }

    public init(_ list: Invitations) {
        self.init(
            waiting: list.waiting.map(Waiting.init),
            passed: list.passed.map { Row($0.invitation) },
            ended: list.ended.map { Row($0.invitation) },
            notices: list.notices.map(\.id))
    }
}

extension InvitationsToPlace.Waiting {
    init(_ row: WaitingInvitation) {
        let one = row.invitation
        let kind: Kind =
            switch one.subject {
            case .puzzle: .puzzle
            case .wait: .wait
            case .crew: .crew
            }
        self.init(
            id: one.invitationId, kind: kind, crewId: one.crew.crewId, askedAt: one.askedAt,
            toast: row.toast, fromGameId: one.fromGameId)
    }
}

extension InvitationsToPlace.Row {
    init(_ one: Invitation) {
        self.init(id: one.invitationId, crewId: one.crew.crewId)
    }
}

public enum InvitationPlace: Sendable, Equatable {
    /// `top`: the page is scrolled to its top. `sincePress`: milliseconds since the last press or key,
    /// nil for none. `undo`: an invitation this person has just brought back.
    case home(top: Bool, sincePress: Int?, undo: String? = nil)
    /// `covered`: under a sheet or a dialog.
    case elsewhere(covered: Bool)
    case board
    /// `crewId` is the crew the finish offers: the room's own, or else the near one, or nil. `playing`:
    /// the titles are running.
    case finish(gameId: String, crewId: String?, completedAt: String, playing: Bool)
}

/// One card in the band.
public struct BandCard: Sendable, Equatable {
    public let id: String
    /// It says something is over.
    public let ended: Bool

    public init(id: String, ended: Bool = false) {
        self.id = id
        self.ended = ended
    }
}

public struct BandGroup: Sendable, Equatable {
    public let crewId: String
    public var cards: [BandCard]

    public init(crewId: String, cards: [BandCard]) {
        self.crewId = crewId
        self.cards = cards
    }
}

/// The top of home.
public struct InvitationBand: Sendable, Equatable {
    public enum Heading: String, Sendable {
        case waiting
        /// "While you were away".
        case away
    }

    /// One card on its own, or a line for each of several.
    public enum Form: String, Sendable {
        case card
        case lines
    }

    public let heading: Heading
    public let form: Form
    public let groups: [BandGroup]

    public init(heading: Heading, form: Form, groups: [BandGroup]) {
        self.heading = heading
        self.form = form
        self.groups = groups
    }
}

/// What home shows now.
public struct ShownAtHome: Sendable, Equatable {
    public var band: [BandGroup]
    public var notices: [String]

    public init(band: [BandGroup], notices: [String]) {
        self.band = band
        self.notices = notices
    }
}

public enum InvitationToast: Sendable, Equatable {
    case one(id: String)
    /// Several at once lead home. `ids` are what the cross puts aside.
    case several(count: Int, ids: [String])
}

public struct Placement: Sendable, Equatable {
    public struct Arrival: Sendable, Equatable {
        public let ids: [String]
        public let slides: Bool

        public init(ids: [String], slides: Bool) {
            self.ids = ids
            self.slides = slides
        }
    }

    /// The number beside home's door.
    public var count = 0
    public var band: InvitationBand?
    /// Below the rooms, under "you said not now".
    public var passed: [String] = []
    public var notices: [String] = []
    public var toast: InvitationToast?
    /// The one a finish shows.
    public var card: String?
    /// What enters home now.
    public var arrives: Arrival?
    /// Now seen: mark each `aside`, so no toast follows.
    public var aside: [String] = []
    /// Now said: mark each `told`.
    public var told: [String] = []

    public init() {}
}

/// How long the page has to be left alone before a card may push it down, in milliseconds.
public let placementStillMs = 1000

/// `shown` is nil when home is being opened, and matters nowhere else.
public func placeInvitations(
    _ list: InvitationsToPlace, at place: InvitationPlace, shown: ShownAtHome? = nil,
    lessMotion: Bool = false
) -> Placement {
    var placed = Placement()
    placed.count = list.waiting.count
    switch place {
    case .home(let top, let sincePress, let undo):
        let still = top && (sincePress ?? placementStillMs) >= placementStillMs
        return atHome(list, still: still, undo: undo, shown: shown, lessMotion: lessMotion)

    case .elsewhere(let covered):
        let fresh = list.waiting.filter(\.toast).map(\.id)
        guard !covered, let first = fresh.first else { return placed }
        placed.toast =
            fresh.count == 1
            ? .one(id: first) : .several(count: list.waiting.count, ids: fresh)

    case .board: break

    case .finish(let gameId, let crewId, let completedAt, let playing):
        let own = list.waiting.filter {
            follows($0, gameId: gameId, crewId: crewId, completedAt: completedAt)
        }
        // A puzzle, or one being made, comes before a question.
        guard let next = own.first(where: { $0.kind != .crew }) ?? own.first else {
            return placed
        }
        // Left out of the count from the first title on, so the number never gives the card away.
        placed.count -= 1
        guard !playing else { return placed }
        placed.card = next.id
        placed.aside = next.toast ? [next.id] : []
    }
    return placed
}

/// Whether an invitation is what comes after this finish, and not only something else that waits.
private func follows(
    _ invitation: InvitationsToPlace.Waiting, gameId: String, crewId: String?, completedAt: String
) -> Bool {
    if invitation.fromGameId == gameId { return true }
    guard invitation.kind != .crew, invitation.crewId == crewId,
        let asked = WireTime.milliseconds(invitation.askedAt),
        let completed = WireTime.milliseconds(completedAt)
    else { return false }
    return asked >= completed
}

/// `still`: a card may enter now without moving the page under a finger.
private func atHome(
    _ list: InvitationsToPlace, still: Bool, undo: String?, shown: ShownAtHome?, lessMotion: Bool
) -> Placement {
    let was = shown?.band ?? []
    let drawn = Set(was.flatMap(\.cards).map(\.id) + (shown?.notices ?? []))
    func mayDraw(_ id: String) -> Bool {
        shown == nil || still || id == undo || drawn.contains(id)
    }
    let waiting = list.waiting.filter { mayDraw($0.id) }
    let ended = list.ended.filter { mayDraw($0.id) }
    let notices = list.notices.filter(mayDraw)
    let waits = Set(waiting.map(\.id))
    let over = Set(ended.map(\.id))

    // What is drawn keeps its place. A card that says something is over stays though the list has let
    // it go, since telling the server it was said is what took it off the list.
    let kept = was.compactMap { group -> BandGroup? in
        let cards = group.cards.compactMap { card -> BandCard? in
            if waits.contains(card.id) { return BandCard(id: card.id) }
            return card.ended || over.contains(card.id) ? BandCard(id: card.id, ended: true) : nil
        }
        return cards.isEmpty ? nil : BandGroup(crewId: group.crewId, cards: cards)
    }

    var groups = kept
    var above: [BandGroup] = []
    for row in waiting where !drawn.contains(row.id) {
        add(BandCard(id: row.id), of: row.crewId, to: &above)
    }
    // A crew already there takes its new waiting cards first in its own group.
    above.removeAll { new in
        guard let i = groups.firstIndex(where: { $0.crewId == new.crewId }) else { return false }
        groups[i].cards.insert(contentsOf: new.cards, at: 0)
        return true
    }
    groups = above + groups
    for row in ended where !drawn.contains(row.id) {
        add(BandCard(id: row.id, ended: true), of: row.crewId, to: &groups)
    }

    let cards = groups.flatMap(\.cards)
    let toasts = Set(list.waiting.filter(\.toast).map(\.id))
    let arrived = (cards.map(\.id) + notices).filter { !drawn.contains($0) }

    var placed = Placement()
    placed.count = list.waiting.count
    if !cards.isEmpty {
        placed.band = InvitationBand(
            heading: cards.contains { !$0.ended } ? .waiting : .away,
            form: cards.count == 1 ? .card : .lines, groups: groups)
    }
    placed.passed = list.passed.map(\.id)
    placed.notices = notices
    if shown != nil, !arrived.isEmpty {
        placed.arrives = .init(ids: arrived, slides: !lessMotion)
    }
    placed.aside = cards.map(\.id).filter(toasts.contains)
    placed.told = cards.map(\.id).filter(over.contains)
    return placed
}

/// Last in its crew's group, or in a new one after the rest.
private func add(_ card: BandCard, of crewId: String, to groups: inout [BandGroup]) {
    if let i = groups.firstIndex(where: { $0.crewId == crewId }) {
        groups[i].cards.append(card)
    } else {
        groups.append(BandGroup(crewId: crewId, cards: [card]))
    }
}
