// One account's crews and invitations while the app is open: the two reads behind Rooms, the banner, the
// count and the finish, and what each answer does. When the invitations are asked for is CrossyCrews'
// `InvitationTiming`, and where anything shows is its `placeInvitations` (vectors/crews/placement.json).
// Neither is decided here: this tells them where the person is and what is drawn, and keeps what they say.
//
// Without the `crews` feature nothing here asks the server anything, and every screen draws what it drew
// before crews (PROTOCOL.md section 12d, "When to ask"). The server names the feature for anyone who is in
// a crew or has been asked into one, so somebody who cannot make a crew still sees theirs.
//
// Notifications meet this model in three places: `open(invitation:)`, `join(invitation:)`, and
// `notificationReason`.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import Foundation
import Observation

/// Why somebody would want notifications (`CrewsModel.notificationReason`).
public enum NotificationReason: Equatable, Sendable, Identifiable {
    /// They have crews. This is the one they played with last.
    case crew(Crew)
    /// They are in no crew yet, and an invitation waits.
    case invitation

    public var id: Bool { self == .invitation }
}

/// An invitation as some list had it.
public enum CrewInvitation: Equatable, Sendable, Identifiable {
    case waiting(WaitingInvitation)
    case passed(PassedInvitation)
    case ended(EndedInvitation)

    public var invitation: Invitation {
        switch self {
        case .waiting(let row): return row.invitation
        case .passed(let row): return row.invitation
        case .ended(let row): return row.invitation
        }
    }
    public var id: String { invitation.invitationId }
    var isEnded: Bool {
        if case .ended = self { return true }
        return false
    }

    func said(you: String) -> CrewSaid {
        if case .ended(let row) = self { return CrewWords.say(ended: row) }
        return CrewWords.say(invitation, you: you)
    }
}

/// Where answering an invitation leads.
public enum CrewDestination: Equatable, Sendable {
    case room(gameId: String)
    /// Where a puzzle is being made (PROTOCOL.md section 12e). It turns into the puzzle's room.
    case waitingRoom(String)
    case crew(crewId: String)

    init(_ joined: JoinedSlop) {
        switch joined {
        case .waitingRoom(let roomId): self = .waitingRoom(roomId)
        case .game(let gameId): self = .room(gameId: gameId)
        }
    }
}

/// One line said after a press whose own control has gone.
public struct CrewMessage: Hashable, Sendable {
    /// What the line is, which says how long it stands. The website's times
    /// (apps/web/src/components/ui/sonner.tsx).
    enum Tone {
        case done
        case plain
        case failure

        var seconds: Double {
            switch self {
            case .done: return 2
            case .plain: return 3.2
            case .failure: return 4
            }
        }
    }
    /// With Undo beside it.
    static let undoSeconds = 6.0

    /// A puzzle the reader has just added to a crew.
    struct Added: Hashable, Sendable {
        let puzzle: CrewPuzzle
        let crewId: String
    }

    public let text: String
    /// The invitation Undo brings back.
    public let undo: String?
    /// The puzzle Undo takes out of its crew.
    let added: Added?
    /// A line of somebody else's with an Undo of its own.
    let lent: Int?
    /// The crews' own Undo. A lent line has its lender's.
    var hasUndo: Bool { undo != nil || added != nil }

    init(_ text: String, undo: String? = nil, puzzle added: Added? = nil, lent: Int? = nil) {
        self.text = text
        self.undo = undo
        self.added = added
        self.lent = lent
    }
}

/// What the crews have to say over the tabs.
enum CrewsOverTabs: Equatable {
    case message(CrewMessage)
    case invitation(InvitationToast)
}

/// Where the person is, as the app's shell knows it.
public enum CrewsScreen: Equatable, Sendable {
    case home
    /// Any other page. `covered`: under a sheet.
    case elsewhere(String, covered: Bool)
    case room(String)

    /// The pages where a puzzle is asked for and waited for, by the name the shell gives them. They have no
    /// banner.
    public static let slop = "slop"
}

/// A room at its finish, as the room itself says.
public struct CrewsFinish: Equatable, Sendable {
    public let gameId: String
    /// The crew the finish offers: the room's own, or else the near one.
    public let crewId: String?
    public let completedAt: String
    /// The titles are running.
    public let playing: Bool

    public init(gameId: String, crewId: String?, completedAt: String, playing: Bool) {
        self.gameId = gameId
        self.crewId = crewId
        self.completedAt = completedAt
        self.playing = playing
    }
}

@MainActor
@Observable
public final class CrewsModel {
    public enum Crews: Equatable, Sendable {
        case loading
        case ready([Crew])
        case failed
    }

    // MARK: What the screens read

    /// The account has crews. False draws and asks for nothing.
    public private(set) var isOn = false
    public private(set) var you = ""
    /// Every crew the server says the reader is in.
    private var all: Crews = .loading
    /// Most recently played first, as the server sends them, without any the reader has just left.
    public var crews: Crews {
        guard case .ready(let crews) = all, !leavings.hidden.isEmpty else { return all }
        return .ready(crews.filter { !leavings.hidden.contains($0.crewId) })
    }
    /// The crews just left, each with a line and a while to undo it.
    var left: [CrewLeft] { leavings.lines }
    /// Where things go on the screen the person is on. Nil until the first answer.
    public private(set) var placement: Placement?
    /// How many invitations wait for an answer.
    public var waiting: Int { placement?.count ?? 0 }
    /// What Rooms draws. It keeps what it had while the person is elsewhere, so the picture a room grew
    /// from is not taken away under the room, and is placed afresh when they come back.
    public private(set) var home: Placement?
    /// Everything that has been in the list since the app opened: a card that says something is over
    /// stays on screen after the list has let it go.
    public private(set) var rows: [String: CrewInvitation] = [:]
    public private(set) var notices: [CrewNotice] = []
    public private(set) var message: CrewMessage? {
        didSet {
            guard let lent, message?.lent != lent.id else { return }
            self.lent = nil
            lent.gone()
        }
    }
    /// A message goes first. What it covered is there again after it.
    var overTabs: CrewsOverTabs? {
        if let message { return .message(message) }
        guard isOn, let toast = placement?.toast else { return nil }
        return .invitation(toast)
    }
    /// The invitations with a press out.
    public private(set) var busy: Set<String> = []
    /// The person closed the card for someone in no crew, on this phone.
    public private(set) var hidesCard = false
    /// How many crews to hold a place for until the crews are read. Nil holds none.
    public private(set) var blanks: Int?
    /// This account has answered about notifications on this phone, and is not asked again.
    private var answeredNotifications = false

    @ObservationIgnored private let unmade = NewCrew()
    @ObservationIgnored private let leavings: CrewLeavings
    /// Puzzles the reader has taken out of a crew since the app opened, by game. Nothing adds one again but a
    /// press that says so, and no list read before keeps one.
    @ObservationIgnored private(set) var takenOut: Set<String> = []
    /// Counts the puzzles that joined a crew or left one by a press here, so a crew's page reads itself again.
    public private(set) var puzzleMoves = 0
    /// What a crew made on the way into a room has to say there.
    @ObservationIgnored var roomLine: String?
    /// The floors that have been looked at, so that going back to one has it as it was.
    @ObservationIgnored private var floors: [String: CrewFloorModel] = [:]
    /// Something to say that came while the app was behind another.
    @ObservationIgnored private var owed: (text: String, tone: CrewMessage.Tone)?
    /// What the reader is called, and their picture, for the chair of a crew that is not made yet.
    @ObservationIgnored private var me: (name: String?, avatarUrl: String?) = (nil, nil)

    // MARK: Where things lead (the shell sets these once)

    /// Go to a room or a crew's page. `from` is the invitation that was pressed, for the picture the
    /// room grows from.
    @ObservationIgnored public var onGo: (CrewDestination, _ from: String?) -> Void = { _, _ in }
    /// Show Rooms, where every invitation stands.
    @ObservationIgnored public var onShowInvitations: () -> Void = {}

    // MARK: Rooms, as the page itself says

    /// The page of rooms is scrolled to its top.
    @ObservationIgnored public var homeAtTop = true
    @ObservationIgnored private var pressedAt: Int64?

    /// The server. A crew is made and joined through this model, which first tells it of any just left.
    @ObservationIgnored let port: any CrewsPort
    @ObservationIgnored private let now: () -> Int64
    @ObservationIgnored private let lessMotion: () -> Bool
    /// How long something meant to stand for so many seconds stands, for whoever is reading now.
    @ObservationIgnored private let stands: (Double) -> Duration
    @ObservationIgnored let sleep: @MainActor (Duration) async throws -> Void
    /// Keeps the app running behind another until what it answers is called.
    @ObservationIgnored let stayAwake: () -> () -> Void
    /// Tells a screen reader. Urgent is what a press came to, which nothing else may talk over.
    @ObservationIgnored private let announce: @MainActor (_ text: String, _ isUrgent: Bool) -> Void
    /// The invitations a screen reader has heard of, or found on Rooms.
    @ObservationIgnored private var announced: Set<String> = []
    @ObservationIgnored private let shelf: CrewsShelfStore
    @ObservationIgnored private var timing = InvitationTiming()
    @ObservationIgnored private var list: Invitations?
    @ObservationIgnored private var screen: CrewsScreen = .elsewhere("", covered: true)
    @ObservationIgnored private var finish: CrewsFinish?
    /// The app is in front.
    @ObservationIgnored private var front = false
    /// Who is signed in, before `GET /me` has said what they have.
    @ObservationIgnored private var expected = ""
    /// Where each invitation joined since the app opened led, for its notification, which can still be
    /// on the lock screen. Never a waiting room: the puzzle may have landed since, so that is asked again.
    @ObservationIgnored private var went: [String: CrewDestination] = [:]
    @ObservationIgnored private var undone: String?
    /// Ended cards put away with Done, which the list may still hold for a moment.
    @ObservationIgnored private var done: Set<String> = []
    /// Already sent, so a card drawn again is not marked again.
    @ObservationIgnored private var marked: Set<String> = []
    @ObservationIgnored private var tick: Task<Void, Never>?
    @ObservationIgnored private var held: Task<Void, Never>?
    @ObservationIgnored private var quiet: Task<Void, Never>?
    /// What Undo does on a line that is not the crews' own, and what is done once the line has gone without it.
    @ObservationIgnored private var lent: (id: Int, undo: () -> Void, gone: () -> Void)?
    @ObservationIgnored private var lentCount = 0
    /// How long the message was meant to stand, and whether a finger is on it.
    @ObservationIgnored private var messageSeconds = 0.0
    @ObservationIgnored private var isMessageHeld = false
    /// Counts the reads of the crews, so an old answer never lands over a newer one.
    @ObservationIgnored private var reading = 0
    @ObservationIgnored private var newest: Task<Void, Never>?

    public init(
        port: any CrewsPort,
        now: @escaping () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) },
        lessMotion: @escaping () -> Bool = { false },
        stands: @escaping (Double) -> Duration = { .seconds($0) },
        stayAwake: @escaping () -> () -> Void = { {} },
        sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        announce: @escaping @MainActor (_ text: String, _ isUrgent: Bool) -> Void = { _, _ in },
        shelf: CrewsShelfStore = CrewsShelfStore()
    ) {
        self.shelf = shelf
        self.port = port
        self.now = now
        self.lessMotion = lessMotion
        self.stands = stands
        let sleep = sleep ?? { try await Task.sleep(for: $0) }
        self.sleep = sleep
        self.stayAwake = stayAwake
        self.announce = announce
        leavings = CrewLeavings(undoFor: { stands(Self.undoSeconds) }, stayAwake: stayAwake, sleep: sleep) { await port.leave($0) }
        leavings.onTold = { [weak self] in self?.told(of: $0, isGone: $1) }
        leavings.onHidden = { [weak self] in
            self?.settle()
            // What is on screen is ahead of the list the server last sent.
            self?.feed(.acted)
        }
    }

    /// A crew's solved puzzles where they lie round its table.
    public func floor(of crewId: String) -> CrewFloorModel {
        if let known = floors[crewId] { return known }
        let floor = CrewFloorModel(crewId: crewId, port: port)
        floors[crewId] = floor
        return floor
    }

    // MARK: - A crew's puzzles (CrewPuzzles.swift)

    /// A puzzle joined a crew, or was taken out.
    func moved(_ gameId: String, in crewId: String, isOut: Bool) {
        if isOut { takenOut.insert(gameId) } else { takenOut.remove(gameId) }
        floors[crewId]?.isStale = true
        puzzleMoves += 1
    }

    /// What there is to say in the room somebody has just started, once.
    public func takeRoomLine() -> String? {
        defer { roomLine = nil }
        return roomLine
    }

    // MARK: - The account

    /// Whose crews these will be, known before `GET /me` has said whether they have any: an account that
    /// had crews on its last visit has their place held, so Rooms does not move when they land. It is also
    /// whose a notification pressed before that answer is.
    public func expect(_ userId: String) {
        expected = userId
        guard you.isEmpty else { return }
        blanks = shelf.count(for: userId)
    }

    /// `MeResponse.features`, each time they are read, and whose they are.
    public func account(_ userId: String, features: [String], name: String? = nil, avatarUrl: String? = nil) {
        let isNew = turn(userId, features: features)
        me = (name, avatarUrl)
        if isNew, isOn { Task { await reload() } }
    }

    /// The reader has changed their name.
    public func called(_ name: String) { me.name = name }

    /// True when this account's crews went on or off, or the account is another.
    private func turn(_ userId: String, features: [String]) -> Bool {
        let on = features.contains(AccountFeature.crews)
        guard on != isOn || userId != you else { return false }
        // Of nobody yet, there is nothing to forget: what a notification led to stays.
        if userId != you, !you.isEmpty { forget() }
        you = userId
        isOn = on
        hidesCard = shelf.hidesCard(for: userId)
        answeredNotifications = shelf.answeredNotifications(for: userId)
        blanks = on ? shelf.count(for: userId) : nil
        if !on { shelf.remember(nil, for: userId) }
        feed(.features(features))
        if !on { (list, placement, home) = (nil, nil, nil) }
        return true
    }

    /// The server has answered as it only does for somebody with crews, before `GET /me` said so.
    private func hasCrews() {
        guard !isOn, !expected.isEmpty else { return }
        account(expected, features: [AccountFeature.crews], name: me.name, avatarUrl: me.avatarUrl)
    }

    /// Signed out: nothing of one account is left for the next.
    public func forget() {
        tick?.cancel()
        held?.cancel()
        quiet?.cancel()
        held = nil
        timing = InvitationTiming()
        // The app is where it was, whoever is signed in.
        _ = timing.handle(.inFront(front), at: now())
        _ = timing.handle(.screen(screen.name, solvedAt: nil), at: now())
        (isOn, you, all, placement, home, rows, notices, message, busy) =
            (false, "", .loading, nil, nil, [:], [], nil, [])
        (list, finish, undone, done, marked) = (nil, nil, nil, [], [])
        (hidesCard, answeredNotifications, blanks, expected, went) = (false, false, nil, "", [:])
        (me, owed, roomLine, takenOut) = ((nil, nil), nil, nil, [])
        announced = []
        unmade.forget()
        floors = [:]
        leavings.forget()
        reading += 1
    }

    // MARK: - Where the person is

    public func inFront(_ front: Bool) {
        self.front = front
        if front {
            if let owed { say(owed.text, as: owed.tone) }
            owed = nil
        } else {
            leavings.sendAll()
        }
        feed(.inFront(front))
        if front, isOn { Task { await reload() } }
    }

    public func online() { feed(.online) }

    public func stand(at next: CrewsScreen) {
        guard next != screen else { return }
        let sameRoom = if case .room(let a) = next, case .room(let b) = screen { a == b } else { false }
        if !sameRoom { finish = nil }
        // A sheet going up or down is not another page.
        let moved = next.name != screen.name
        screen = next
        // Home is drawn afresh each time it is opened.
        if moved { placement = nil }
        settle()
        feed(.screen(next.name, solvedAt: finish?.completedAt))
        if moved, isOn, next == .home { Task { await reload() } }
    }

    /// The room on screen is at its finish, or its titles began or ended.
    public func finish(_ next: CrewsFinish?) {
        guard next != finish else { return }
        finish = next
        settle()
        feed(.screen(screen.name, solvedAt: next?.completedAt))
    }

    /// A hand is on the page. Only when, never what.
    public func pressed() { pressedAt = now() }

    private var place: InvitationPlace {
        switch screen {
        case .home:
            return .home(top: homeAtTop, sincePress: pressedAt.map { Int(now() - $0) }, undo: undone)
        case .elsewhere(_, let covered): return .elsewhere(covered: covered)
        case .room(let gameId):
            guard let finish, finish.gameId == gameId else { return .board }
            return .finish(
                gameId: gameId, crewId: finish.crewId, completedAt: finish.completedAt,
                playing: finish.playing)
        }
    }

    // MARK: - The crews

    public var known: [Crew] {
        if case .ready(let crews) = crews { return crews }
        return []
    }

    public func crew(_ crewId: String) -> Crew? { known.first { $0.crewId == crewId } }

    /// Read the crews. Back only when the newest read has landed, whichever call asked for it.
    public func reload() async {
        guard isOn else { return }
        reading += 1
        var waitedFor = reading
        let mine = Task { [reading] in await read(reading) }
        newest = mine
        await mine.value
        while waitedFor != reading, let newest {
            waitedFor = reading
            await newest.value
        }
    }

    private func read(_ mine: Int) async {
        let gone = leavings.gone()
        let answer = await port.crews()
        guard mine == reading else { return }
        switch answer {
        case .success(let read):
            all = .ready(read)
            leavings.readSince(gone)
            blanks = nil
            shelf.remember(known.count, for: you)
        // What is on screen is not taken away by one read that failed.
        case .failure: if case .ready = all {} else { all = .failed }
        }
    }

    /// The person has joined a crew by its link. They have crews from now on, whatever `GET /me` said
    /// before they were in one.
    public func joined(byLink crewId: String, as userId: String) async {
        _ = turn(userId, features: [AccountFeature.crews])
        await reload()
    }

    /// Why this person would want notifications, until they have answered here once: they have a crew,
    /// however and wherever they came into it, or somebody has invited them. Nil asks nothing.
    public var notificationReason: NotificationReason? {
        if !isOn || answeredNotifications { return nil }
        if let crew = known.first { return .crew(crew) }
        return waiting > 0 ? .invitation : nil
    }

    /// The question about notifications was answered or put away, whichever way.
    public func answerNotifications() {
        answeredNotifications = true
        shelf.answerNotifications(for: you)
    }

    /// Close the card for someone in no crew. Crews and New crew stand in its place from then on.
    public func hideCard() {
        hidesCard = true
        shelf.hideCard(for: you)
    }

    // Being in too many crews is judged by the server, and it has to know of the ones just left.

    func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        await leavings.sendNow()
        return await port.makeCrew(body)
    }

    /// Answers the crew's id, also for somebody already in.
    func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String> {
        await leavings.sendNow()
        return await port.joinCrew(token)
    }

    /// How long a press that sends something for good waits with Undo beside it: leaving a crew, and inviting one.
    private static let undoSeconds = 8.0
    var timeToUndo: Duration { stands(Self.undoSeconds) }

    // MARK: - Leaving a crew

    /// Leave a crew, with a while to undo it.
    func leave(_ crew: Crew, link: CrewLink?) {
        if unmade.crew?.crewId == crew.crewId { unmade.forget() }
        let called = CrewWords.name(crew.brief, you: you)
        leavings.leave(
            CrewLeft(
                crewId: crew.crewId, called: called,
                token: link?.address.split(separator: "/").last.map(String.init)))
        // The page that was left is still going, and its own words must not take the place of these.
        announce(Copy.crews.said.left(crew: called), true)
    }

    /// Undo was pressed on the line.
    func stay(_ crewId: String) {
        guard let called = left.first(where: { $0.crewId == crewId })?.called, leavings.undo(crewId) else { return }
        say(Copy.crews.said.stayed(crew: called), as: .plain)
    }

    /// Whoever has just left this crew and comes to its page has thought again.
    func comesBack(to crewId: String) { leavings.undo(crewId) }

    /// The same for whoever opens a crew's link.
    func comesBack(by link: CrewToken) { leavings.undo(by: link) }

    /// A finger is on the line, or has gone from it.
    func hold(_ crewId: String, _ isHeld: Bool) { leavings.hold(crewId, isHeld) }

    /// The line was swiped away.
    func putAway(_ crewId: String) { leavings.send(crewId) }

    /// Before signing out, while there is still somebody to say it for. A server that does not answer keeps
    /// nobody signed in.
    public func sendLeavings() async { await leavings.sendNow(within: .seconds(3)) }

    /// Deleting an account leaves its crews, and a request after it would bring some of the account back.
    /// `delete` answers why the account is still there, or nil.
    public func whileDeleting<Failure>(_ delete: () async -> Failure?) async -> Failure? {
        leavings.isSilent = true
        let failure = await delete()
        if failure != nil { leavings.isSilent = false }
        return failure
    }

    private func told(of crew: CrewLeft, isGone: Bool) {
        if isGone {
            list = list?.outside([crew.crewId])
            return
        }
        let sentence = Copy.crews.error.notLeft(crew: crew.called)
        sayOnceInFront(sentence, as: .failure)
    }

    // MARK: - A new crew

    /// To the page of a crew that is not made yet, where its name and its link are.
    public func newCrew() {
        dismissMessage()
        unmade.forget()
        onGo(.crew(crewId: NewCrew.id), nil)
    }

    /// There is something to keep: make the crew, once, and call it `name`.
    func keepNewCrew(named name: String? = nil) async -> CrewsAnswer<Crew> {
        await unmade.keep(named: name, in: self)
    }

    /// The new crew as it stands: the crew it became, or the reader alone at the table.
    var theNewCrew: Crew {
        if let crew = unmade.crew { return crew }
        let you = CrewPerson(
            userId: you, name: me.name, avatarUrl: me.avatarUrl, slot: IdentityRoster.wireSlot(for: you),
            joinedAt: nil, asked: false)
        return Crew(
            brief: CrewBrief(crewId: NewCrew.id, name: nil, people: [you]), madeBy: you.userId,
            canRemove: you.userId, you: .init(invitations: .on, asked: []), on: [], lastSolvedAt: nil)
    }

    /// The id of a crew now: the new one has `NewCrew.id` until it is made.
    func idNow(_ crewId: String) -> String { crewId == NewCrew.id ? theNewCrew.crewId : crewId }

    /// The crews to choose from on a page that was opened for `crewId`: the new one is among them for
    /// whoever comes from its page.
    func toChoose(for crewId: String?) -> [Crew] {
        let new = theNewCrew
        guard crewId == NewCrew.id, !known.contains(where: { $0.crewId == new.crewId }) else { return known }
        return [new] + known
    }

    /// Whether a new game has anybody to choose besides anyone with the link.
    func hasChoice(for next: NextGame?) -> Bool {
        isOn && (!toChoose(for: next?.crewId).isEmpty || next?.after != nil)
    }

    // MARK: - Into a crew's puzzle

    /// Into a crew's puzzle from the crew's picture on Rooms, with no invitation where the reader has no
    /// seat yet.
    public func enter(_ puzzle: CrewPuzzleOn, of crewId: String) async {
        dismissMessage()
        if puzzle.inRoom { return onGo(.room(gameId: puzzle.face.gameId), nil) }
        await go(port.joinPuzzle(puzzle.face.gameId, of: crewId).map { .room(gameId: $0) })
    }

    /// Into the waiting room of a puzzle being made for a crew, from the crew's picture on Rooms, or into
    /// the puzzle's room when the puzzle has landed since.
    public func enter(_ making: CrewMaking, of crewId: String) async {
        dismissMessage()
        if making.inRoom { return onGo(.waitingRoom(making.waitingRoomId), nil) }
        await go(port.joinMaking(making.waitingRoomId, of: crewId).map(CrewDestination.init))
    }

    private func go(_ answer: CrewsAnswer<CrewDestination>) async {
        switch answer {
        case .success(let to): onGo(to, nil)
        case .failure(let failure):
            say(CrewWords.whyNotIn(failure), as: .failure)
            await reload()
        }
    }

    /// Start a puzzle for a crew, or for anyone with the room's link. Answers the room.
    public func start(_ puzzleId: String, for crewId: String?) async -> CrewsAnswer<String> {
        await port.startGame(puzzleId: puzzleId, crewId: crewId)
    }

    // MARK: - Answering

    /// Show an invitation by its id, from a notification: on Rooms, where it waits for an answer or says
    /// what became of it. The list is asked for whoever is signed in, whether or not `GET /me` has
    /// answered: a cold launch gets here first.
    public func open(invitation id: String) async {
        dismissMessage()
        onShowInvitations()
        switch await port.invitations(tag: nil) {
        case .success(.list(let read, _)):
            hasCrews()
            show(read)
            if read.passed.contains(where: { $0.invitation.invitationId == id }) {
                // They said Not now, and want to see the invitation after all.
                await undo(id)
            } else if !read.names(id) {
                say(Copy.crews.error.withdrawn, as: .failure)
            }
        case .success(.unchanged): break
        case .failure(let failure):
            // No list at all is what somebody has whom nobody is asking into anything.
            say(
                failure.why == .notOpen ? Copy.crews.error.withdrawn : CrewWords.whyNot(failure), as: .failure)
        }
    }

    /// Join an invitation by its id, from its button or a notification, and go where that leads. Pressed in
    /// both places it is joined once. From a notification, one that cannot be joined says why on Rooms.
    @discardableResult
    public func join(invitation id: String, fromNotification: Bool = false) async -> CrewDestination? {
        if let to = went[id] {
            onGo(to, id)
            return to
        }
        guard !busy.contains(id) else { return nil }
        busy.insert(id)
        defer { busy.remove(id) }
        dismissMessage()
        if case .crew = rows[id]?.invitation.subject { await leavings.sendNow() }
        feed(.acting)
        let answer = await port.joinInvitation(id)
        // Not shown here: Rooms keeps the card until the room has grown out of it.
        if case .success = answer {
            list = list?.without(id)
            hasCrews()
        }
        feed(.acted)
        switch answer {
        case .success(.game(let game)):
            Task { await reload() }
            let to = CrewDestination.room(gameId: game.gameId)
            went[id] = to
            onGo(to, id)
            return to
        case .success(.waitingRoom(let roomId)):
            Task { await reload() }
            let to = CrewDestination.waitingRoom(roomId)
            onGo(to, id)
            return to
        case .success(.crew(let crewId)):
            settle()
            await reload()
            let to = CrewDestination.crew(crewId: crewId)
            went[id] = to
            onGo(to, id)
            return to
        case .failure(let failure):
            say(CrewWords.whyNotIn(failure), as: .failure)
            if fromNotification { onShowInvitations() }
            return nil
        }
    }

    /// Not now: kept below the rooms, and nobody is told. On the lock screen the app is not in front, so
    /// there is nobody to say so to; if the answer is lost, the invitation still waits on Rooms.
    public func notNow(_ id: String, fromNotification: Bool = false) async {
        if !fromNotification { say(Copy.crews.said.passed, as: .plain, undo: id) }
        await answer(id, .passed, isSeen: !fromNotification) { $0.passing(id, now: self.now()) }
    }

    public func undo(_ id: String) async {
        dismissMessage()
        undone = id
        await answer(id, .waiting) { $0.waitingAgain(id) }
    }

    /// The banner's cross, for each invitation it stood for.
    public func putAside(_ ids: [String]) {
        seen(ids)
        settle()
    }

    /// Clear a card with nothing to join. It has been told already.
    public func clear(_ id: String) {
        done.insert(id)
        settle()
    }

    /// Answer something Rooms says once about a crew.
    public func answer(_ notice: CrewNotice, keepShowing: Bool) async {
        dismissMessage()
        feed(.acting)
        change { list in
            Invitations(
                waiting: list.waiting, passed: list.passed, ended: list.ended,
                notices: list.notices.filter { $0 != notice })
        }
        let answer = await port.updateMe(
            notice.crewId, keepShowing ? .invitations(on: true) : .seen(notice.kind))
        if case .failure(let failure) = answer { say(CrewWords.whyNot(failure), as: .failure) }
        feed(.acted)
        await reload()
    }

    private func answer(
        _ id: String, _ mark: MarkInvitationRequest.Mark, isSeen: Bool = true,
        _ body: (Invitations) -> Invitations
    ) async {
        feed(.acting)
        change(body)
        let answer = await port.mark(id, mark)
        if isSeen, case .failure(let failure) = answer { say(CrewWords.whyNot(failure), as: .failure) }
        // Right or wrong, the server has the last word.
        feed(.acted)
    }

    /// What the list becomes under a press, before the server has answered.
    private func change(_ body: (Invitations) -> Invitations) {
        if let list { show(body(list)) }
    }

    // MARK: - Saying

    /// Say one line over the tabs. A newer line takes the place of the one standing.
    func say(_ text: String, as tone: CrewMessage.Tone, undo: String? = nil, puzzle: CrewMessage.Added? = nil) {
        let message = CrewMessage(text, undo: undo, puzzle: puzzle)
        self.message = message
        messageSeconds = message.hasUndo ? CrewMessage.undoSeconds : tone.seconds
        isMessageHeld = false
        timeMessage()
        announce(text, true)
    }

    /// The same, and kept for when the app is back in front where it is not.
    func sayOnceInFront(_ text: String, as tone: CrewMessage.Tone) {
        if front { say(text, as: tone) } else { owed = (text, tone) }
    }

    /// What a press came to where the page itself shows it, for a screen reader.
    func tell(_ text: String) { announce(text, true) }

    /// One line for something the crews had no part in: a press on an ask that led nowhere.
    public func say(_ line: String, isFailure: Bool) { say(line, as: isFailure ? .failure : .plain) }

    /// The same, with an Undo of the caller's. `gone` is called once, as the line goes by any way but Undo.
    public func say(
        _ line: String, for seconds: Double, undo: @escaping () -> Void, gone: @escaping () -> Void
    ) {
        lentCount += 1
        message = CrewMessage(line, lent: lentCount)
        lent = (lentCount, undo, gone)
        messageSeconds = seconds
        isMessageHeld = false
        timeMessage()
        announce(line, true)
    }

    func undoLent() {
        let undo = lent?.undo
        lent = nil
        dismissMessage()
        undo?()
    }

    /// Takes down the line a caller lent, and no other.
    public func unsayLent() { if message?.lent != nil { dismissMessage() } }

    private func timeMessage() {
        quiet?.cancel()
        let time = stands(messageSeconds)
        quiet = Task { [weak self, sleep] in
            guard (try? await sleep(time)) != nil, !Task.isCancelled else { return }
            self?.dismissMessage()
        }
    }

    /// A finger is on the line, or has gone from it. Its time starts again then.
    func holdMessage(_ isHeld: Bool) {
        guard message != nil, isHeld != isMessageHeld else { return }
        isMessageHeld = isHeld
        if isHeld { quiet?.cancel() } else { timeMessage() }
    }

    func dismissMessage() {
        quiet?.cancel()
        guard message != nil else { return }
        message = nil
        announceBanner()
    }

    /// Tell a screen reader of an invitation once, when the banner first shows it.
    private func announceBanner() {
        guard case .elsewhere(let page, covered: false) = screen, page != CrewsScreen.slop,
            case .invitation(let toast) = overTabs
        else { return }
        switch toast {
        case .one(let id): announceNew([id])
        case .several(_, let ids): announceNew(ids)
        }
    }

    private func announceNew(_ ids: [String]) {
        let new = ids.filter { !announced.contains($0) }
        guard let first = new.first else { return }
        announced.formUnion(new)
        if ids.count == 1, let row = rows[first] {
            announce(row.said(you: you).spoken, false)
        } else {
            announce(Copy.crews.waiting.many(count: waiting), false)
        }
    }

    // MARK: - Asking

    private func feed(_ input: InvitationTiming.Input) {
        for effect in timing.handle(input, at: now()) {
            if case .ask(let turn, let tag) = effect {
                Task { [weak self] in await self?.ask(turn: turn, tag: tag) }
            }
        }
        schedule()
    }

    private func ask(turn: Int, tag: String?) async {
        let read = await port.invitations(tag: tag)
        let answer: InvitationTiming.Answer =
            switch read {
            case .success(.list(_, let tag)): .list(tag: tag)
            case .success(.unchanged): .unchanged
            case .failure: .failed
            }
        let taken = timing.handle(.answered(turn: turn, answer), at: now()).contains(.take(turn: turn))
        schedule()
        guard taken else { return }
        if case .success(.list(let list, _)) = read { show(list) } else { settle() }
    }

    private func schedule() {
        tick?.cancel()
        guard let dueAt = timing.dueAt else { return }
        let wait = max(0, dueAt - now())
        tick = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(wait))
            guard !Task.isCancelled else { return }
            self?.feed(.tick)
        }
    }

    // MARK: - Placing

    /// Look again at where things go, with the same list.
    public func settle() {
        if let list { show(list) }
    }

    private func show(_ whole: Invitations) {
        guard isOn else { return }
        list = whole
        let next = whole.outside(leavings.hidden)
        for row in next.waiting { rows[row.invitation.invitationId] = .waiting(row) }
        for row in next.passed { rows[row.invitation.invitationId] = .passed(row) }
        for row in next.ended { rows[row.invitation.invitationId] = .ended(row) }

        var toPlace = InvitationsToPlace(next)
        for i in toPlace.waiting.indices where marked.contains("aside:\(toPlace.waiting[i].id)") {
            toPlace.waiting[i].toast = false
        }
        toPlace.ended.removeAll { done.contains($0.id) }

        let place = place
        let isHome = if case .home = place { true } else { false }
        let placed = placeInvitations(
            toPlace, at: place, shown: isHome ? shown : nil, lessMotion: lessMotion())
        // Assigning an equal value would still redraw the page.
        if placed != placement { placement = placed }
        if isHome {
            if placed != home { home = placed }
            let said = next.notices.filter { placed.notices.contains($0.id) }
            if said != notices { notices = said }
            let cards = Set((placed.band?.groups ?? []).flatMap(\.cards).filter { !$0.ended }.map(\.id))
            announceNew((placed.arrives?.ids ?? []).filter(cards.contains))
            announced.formUnion(cards)
        } else {
            announceBanner()
        }

        if let undone, placed.arrives?.ids.contains(undone) == true { self.undone = nil }
        seen(placed.aside)
        for id in placed.told { markOnce(id, .told) }
        hold(isHome && isHeldBack(toPlace, placed))
    }

    /// What Rooms is drawing, for the next placement.
    private var shown: ShownAtHome? {
        guard let placement else { return nil }
        let groups = (placement.band?.groups ?? []).compactMap { group -> BandGroup? in
            let cards = group.cards.filter { !done.contains($0.id) }
            return cards.isEmpty ? nil : BandGroup(crewId: group.crewId, cards: cards)
        }
        return ShownAtHome(band: groups, notices: placement.notices)
    }

    /// Something in the list is waiting for the page to be still before it is drawn.
    private func isHeldBack(_ list: InvitationsToPlace, _ placed: Placement) -> Bool {
        let drawn = Set((placed.band?.groups ?? []).flatMap(\.cards).map(\.id) + placed.notices)
        return !(list.waiting.map(\.id) + list.ended.map(\.id) + list.notices).allSatisfy(drawn.contains)
    }

    private func hold(_ on: Bool) {
        guard on != (held != nil) else { return }
        held?.cancel()
        held = nil
        guard on else { return }
        held = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(placementStillMs))
                guard !Task.isCancelled else { return }
                self?.settle()
            }
        }
    }

    private func seen(_ ids: [String]) {
        for id in ids { markOnce(id, .aside) }
    }

    private func markOnce(_ id: String, _ mark: MarkInvitationRequest.Mark) {
        let key = "\(mark.rawValue):\(id)"
        guard marked.insert(key).inserted else { return }
        Task { [weak self, port] in
            // Said again the next time it is drawn.
            if case .failure = await port.mark(id, mark) { self?.marked.remove(key) }
        }
    }
}

extension CrewsScreen {
    /// A name that tells one screen from another, for the timing.
    var name: String {
        switch self {
        case .home: return "home"
        case .elsewhere(let name, _): return "page:\(name)"
        case .room(let gameId): return "room:\(gameId)"
        }
    }
}

// MARK: - The list, under a press

extension Invitations {
    func without(_ id: String) -> Invitations {
        Invitations(
            waiting: waiting.filter { $0.invitation.invitationId != id },
            passed: passed.filter { $0.invitation.invitationId != id }, ended: ended, notices: notices)
    }

    /// Without what these crews say.
    func outside(_ crewIds: Set<String>) -> Invitations {
        guard !crewIds.isEmpty else { return self }
        func stays(_ invitation: Invitation) -> Bool { !crewIds.contains(invitation.crew.crewId) }
        return Invitations(
            waiting: waiting.filter { stays($0.invitation) }, passed: passed.filter { stays($0.invitation) },
            ended: ended.filter { stays($0.invitation) }, notices: notices.filter { !crewIds.contains($0.crewId) })
    }

    /// How long a question answered with Not now is kept (`QUESTION_KEPT_MS`, vectors/crews/state.json).
    static let questionKept: Int64 = 30 * 24 * 60 * 60 * 1000

    /// The list has this invitation, whatever became of it.
    func names(_ id: String) -> Bool {
        (waiting.map(\.invitation) + passed.map(\.invitation) + ended.map(\.invitation))
            .contains { $0.invitationId == id }
    }

    func passing(_ id: String, now: Int64) -> Invitations {
        guard let row = waiting.first(where: { $0.invitation.invitationId == id }) else { return self }
        var until: String?
        if case .crew = row.invitation.subject {
            until = Date(timeIntervalSince1970: Double(now + Self.questionKept) / 1000).ISO8601Format()
        }
        let rest = without(id)
        return Invitations(
            waiting: rest.waiting,
            passed: [PassedInvitation(invitation: row.invitation, keptUntil: until)] + rest.passed,
            ended: ended, notices: notices)
    }

    func waitingAgain(_ id: String) -> Invitations {
        guard let row = passed.first(where: { $0.invitation.invitationId == id }) else { return self }
        let rest = without(id)
        return Invitations(
            waiting: [WaitingInvitation(invitation: row.invitation, toast: false)] + rest.waiting,
            passed: rest.passed, ended: ended, notices: notices)
    }
}
