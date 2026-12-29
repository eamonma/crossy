// Inviting a crew to the puzzle a room is solving (PROTOCOL.md section 12d, "Inviting a crew midway"), and the
// way out again: the rows in the room's share menu, and what becomes of a press. A notification cannot be taken
// back, so the server hears only once the time to undo it has passed, as with leaving a crew (CrewLeavings.swift).
// When the app may not be there to say so later (it goes behind another, or the reader leaves the room) the server
// hears at once. When the puzzle is over first it never does. Which crews are offered is CrossyCrews'
// `crewsToInvite` (vectors/crews/inviting.json). The twin of the website's InviteCrew.tsx and inviting.ts.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

/// The room, as far as inviting a crew to it goes.
struct RoomToInviteTo: Equatable {
    let you: String
    /// The puzzle's name, as a sentence says it.
    let puzzle: String
    /// Everyone with a seat. Empty until that is known, when no crew is offered.
    let people: [RoomPerson]
    /// Solved or closed: there is nothing to invite anybody to.
    let isOver: Bool
}

extension CrewFinishRoom {
    @MainActor func inviting(_ store: GameStore, _ puzzle: GridPuzzle) -> RoomToInviteTo {
        RoomToInviteTo(
            you: crews.you, puzzle: CrewWords.puzzle(title, cols: puzzle.cols, rows: puzzle.rows),
            people: store.sync == .connecting
                ? []
                : store.participants.map {
                    // The offline walk's room calls the reader by a name of its own.
                    RoomPerson(userId: $0.userId == store.selfUserId ? crews.you : $0.userId, role: $0.role)
                },
            isOver: store.status != .ongoing)
    }
}

/// The crews' part of the share menu, as data.
struct CrewInviteMenu: Equatable {
    enum Act: Equatable {
        case invite(String)
        case undo
        case remove
    }

    struct Row: Equatable, Identifiable {
        let title: String
        /// Under the title, small.
        var line: String?
        /// What a screen reader is told a press does, where the row does not show it.
        var hint: String?
        var symbol: String?
        /// Nil says something and does nothing.
        let act: Act?
        var id: String { if case .invite(let crewId)? = act { crewId } else { title } }
    }

    /// Over the rows.
    var header: String?
    let rows: [Row]
}

@MainActor
@Observable
public final class CrewInviteModel {
    enum Stage: Equatable {
        case resting
        /// Pressed, and nobody has heard.
        case held(CrewBrief)
        case sending(CrewBrief)
    }

    private(set) var stage = Stage.resting
    /// The room's crew and its seats, as the server last said or a press here left them.
    public private(set) var room = CrewRoom()
    /// The question before the puzzle is taken out of its crew.
    var question: CrewQuestion?
    /// What the reader's own press came to, for as long as that crew has the puzzle.
    private var pressed: Pressed?
    private struct Pressed: Equatable {
        let crewId: String
        /// Somebody else's press was first, and for another crew.
        let isFirst: Bool
    }
    private var isRemoving = false
    /// The reader's crews. Nil offers nothing and asks for nothing.
    private(set) var crews: CrewsModel?

    @ObservationIgnored private let gameId: String
    @ObservationIgnored private let now: () -> TimeInterval
    @ObservationIgnored private weak var notice: RoomNoticeModel?
    /// The puzzle's name, for a sentence said after the room has gone.
    @ObservationIgnored private var puzzle = ""
    @ObservationIgnored private var clock: Task<Void, Never>?
    @ObservationIgnored private var isUndoHeld = false
    @ObservationIgnored private var hasLeft = false
    @ObservationIgnored private var isFront = true
    /// Something to say that came while the app was behind another.
    @ObservationIgnored private var owed: (text: String, isFailure: Bool)?
    /// Counts what is newer than a read that is out.
    @ObservationIgnored private var news = 0
    @ObservationIgnored private var openedAt: TimeInterval?

    public init(gameId: String, now: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }) {
        self.gameId = gameId
        self.now = now
    }

    /// The room's own place, which has the Undo.
    public func stand(in notice: RoomNoticeModel) { self.notice = notice }
    func stand(with crews: CrewsModel?) { if self.crews !== crews { self.crews = crews } }
    /// The room was read.
    public func read(_ room: CrewRoom) {
        news += 1
        take(room)
    }

    // MARK: The rows

    /// Nil when there is nothing to do and nothing to say, and the menu is then what it is for anybody.
    func menu(in place: RoomToInviteTo) -> CrewInviteMenu? {
        guard let crews, crews.isOn, !place.isOver else { return nil }
        switch stage {
        case .held(let crew):
            return CrewInviteMenu(
                header: CrewWords.inviting(crew, you: place.you),
                rows: [.init(title: Copy.crews.said.undo, symbol: "arrow.uturn.backward", act: .undo)])
        case .sending(let crew):
            return CrewInviteMenu(rows: [.init(title: CrewWords.inviting(crew, you: place.you), act: nil)])
        case .resting: break
        }
        if let has = room.crew { return menu(of: has, in: place) }
        let offered = offered(in: place)
        guard let only = offered.first else { return nil }
        let body = Copy.crews.invite.body
        func row(_ crew: CrewBrief, line: String? = nil) -> CrewInviteMenu.Row {
            .init(
                title: CrewWords.invite(crew, you: place.you), line: line, hint: line == nil ? body : nil,
                symbol: "person.3", act: .invite(crew.crewId))
        }
        // Said once.
        return offered.count == 1
            ? CrewInviteMenu(rows: [row(only, line: body)])
            : CrewInviteMenu(header: body, rows: offered.map { row($0) })
    }

    /// Once a crew has the puzzle: what the reader's own press came to, and the way out for whoever has one.
    private func menu(of has: RoomCrew, in place: RoomToInviteTo) -> CrewInviteMenu? {
        guard pressed != nil || has.canRemovePuzzle else { return nil }
        let says =
            pressed?.isFirst == false
            ? CrewWords.invited(has.brief, you: place.you) : CrewWords.isIn(place.puzzle, has.brief, you: place.you)
        let first = pressed?.isFirst == true ? Copy.crews.invite.first : nil
        let remove = CrewInviteMenu.Row(title: Copy.crews.page.removePuzzle, symbol: "minus.circle", act: .remove)
        return has.canRemovePuzzle && first == nil
            ? CrewInviteMenu(header: says, rows: [remove])
            : CrewInviteMenu(rows: [.init(title: says, line: first, act: nil)] + (has.canRemovePuzzle ? [remove] : []))
    }

    private func offered(in place: RoomToInviteTo) -> [CrewBrief] {
        let known = (crews?.known ?? []).map(\.brief)
        let ids = crewsToInvite(you: place.you, people: place.people, roomCrewId: room.crew?.crewId, crews: known)
        return known.filter { ids.contains($0.crewId) }
    }

    func act(_ act: CrewInviteMenu.Act, in place: RoomToInviteTo) {
        switch act {
        case .invite(let crewId): invite(crewId, in: place)
        case .undo: undo()
        case .remove:
            guard let has = room.crew, has.canRemovePuzzle, !isRemoving else { return }
            puzzle = place.puzzle
            question = CrewWords.askToRemove(
                CrewPuzzle(gameId: gameId, name: puzzle), from: has.brief, you: place.you, isOn: true)
        }
    }

    // MARK: The press

    /// One at a time.
    private func invite(_ crewId: String, in place: RoomToInviteTo) {
        guard let crews, !place.isOver, stage == .resting,
            let crew = offered(in: place).first(where: { $0.crewId == crewId })
        else { return }
        puzzle = place.puzzle
        stage = .held(crew)
        isUndoHeld = false
        wait()
        // Last, since what stands over the line stops the time.
        notice?.keep(
            CrewWords.inviting(crew, you: crews.you), onUndo: { [weak self] in self?.undo() },
            onHeld: { [weak self] in self?.holdUndo($0) }, onAway: { [weak self] in self?.putAway() })
    }

    private func undo() {
        guard case .held = stage else { return }
        rest()
    }

    /// Undo is under a finger or the focus, or something stands over it: its time starts again after.
    private func holdUndo(_ isHeld: Bool) {
        guard case .held = stage, isHeld != isUndoHeld else { return }
        isUndoHeld = isHeld
        clock?.cancel()
        if !isHeld { wait() }
    }

    /// The message was swiped away, which leaves nothing to undo.
    private func putAway() { sendNow() }

    private func wait() {
        guard let crews else { return }
        clock?.cancel()
        let time = crews.timeToUndo
        clock = Task { [weak self, sleep = crews.sleep] in
            guard (try? await sleep(time)) != nil, !Task.isCancelled else { return }
            self?.sendNow()
        }
    }

    private func rest() {
        clock?.cancel()
        notice?.unkeep()
        stage = .resting
    }

    /// Tell the server now, if there is something to tell. The room is not waited for: it may be closing.
    @discardableResult
    func sendNow() -> Task<Void, Never>? {
        guard case .held(let crew) = stage, let crews else { return nil }
        clock?.cancel()
        stage = .sending(crew)
        notice?.keepTooLate()
        // Asked for here and not in the task, which may first run too late.
        let done = crews.stayAwake()
        return Task {
            defer { done() }
            take(await crews.invite(crew.crewId, to: gameId), meant: crew, by: crews)
            await crews.reload()
        }
    }

    private func take(_ answer: CrewInvited, meant crew: CrewBrief, by crews: CrewsModel) {
        news += 1
        rest()
        switch answer {
        case .invited(let has), .first(let has):
            let isFirst = has.crewId != crew.crewId
            room = room.with(has)
            pressed = Pressed(crewId: has.crewId, isFirst: isFirst)
            // The menu has closed, so the line says the whole of it.
            say(
                isFirst
                    ? "\(CrewWords.isIn(puzzle, has.brief, you: crews.you)) \(Copy.crews.invite.first)"
                    : CrewWords.invited(has.brief, you: crews.you))
        case .not(let failure):
            say(CrewWords.notInvited(crew, failure, you: crews.you), isFailure: true)
            // Another crew may have the puzzle.
            Task { await readAgain() }
        }
    }

    // MARK: The way out

    /// The reader said yes.
    func remove() async {
        question = nil
        guard let crews, let has = room.crew, !isRemoving else { return }
        isRemoving = true
        let failure = await crews.takeOut(gameId, of: has.crewId)
        isRemoving = false
        news += 1
        if failure == nil {
            room = room.with(nil)
            pressed = nil
            say(Copy.crews.said.puzzleRemoved(puzzle: puzzle))
        } else {
            say(Copy.crews.error.removePuzzle(puzzle: puzzle), isFailure: true)
            await readAgain()
        }
        await crews.reload()
    }

    // MARK: Where the reader is

    /// The share menu opened: somebody else may have invited a crew since.
    func opened(in place: RoomToInviteTo) {
        guard let crews, crews.isOn, !place.isOver else { return }
        // A menu that is drawn again has not been opened again.
        if let openedAt, now() - openedAt < 2 { return }
        openedAt = now()
        Task { await readAgain() }
        Task { await crews.reload() }
    }

    private func readAgain() async {
        guard let crews else { return }
        let was = news
        guard case .success(let read) = await crews.port.room(gameId), was == news else { return }
        take(read)
    }

    private func take(_ read: CrewRoom) {
        if read != room { room = read }
        if pressed != nil, pressed?.crewId != read.crew?.crewId { pressed = nil }
    }

    /// The puzzle is solved or closed. A finish has a way of its own to add it to a crew.
    func over() {
        if case .held = stage { rest() }
        if pressed != nil { pressed = nil }
        if question != nil { question = nil }
    }

    func inFront(_ isFront: Bool, in place: RoomToInviteTo?) {
        guard isFront != self.isFront else { return }
        self.isFront = isFront
        guard isFront else {
            sendNow()
            return
        }
        if let owed { notice?.post(.crew(owed.text, isFailure: owed.isFailure)) }
        owed = nil
        if let place { opened(in: place) }
    }

    func came() { hasLeft = false }

    /// The reader goes out of the room, which is not Undo.
    func leave() {
        hasLeft = true
        question = nil
        sendNow()
        notice?.unkeep()
    }

    /// In the room's clue bar, or in the heading of the page for somebody who has gone on.
    private func say(_ text: String, isFailure: Bool = false) {
        if hasLeft {
            crews?.sayOnceInFront(text, isFailure: isFailure)
        } else if isFront {
            notice?.post(.crew(text, isFailure: isFailure))
        } else {
            owed = (text, isFailure)
        }
    }
}

/// The room tells its model where the reader is, and when the puzzle is over.
struct CrewInviteWatch: ViewModifier {
    let model: CrewInviteModel?
    let crews: CrewsModel?
    let room: RoomToInviteTo?
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content
            .onChange(of: crews.map(ObjectIdentifier.init), initial: true) { if let crews { model?.stand(with: crews) } }
            .onChange(of: room?.isOver == true, initial: true) { _, isOver in if isOver { model?.over() } }
            // Inactive is a glance at Control Centre: still in front.
            .onChange(of: scenePhase) { _, phase in
                if phase != .inactive { model?.inFront(phase == .active, in: room) }
            }
            .onAppear { model?.came() }
            .onDisappear { model?.leave() }
    }
}

private struct CrewInviteKey: EnvironmentKey {
    static var defaultValue: CrewInviteModel? { nil }
}

extension EnvironmentValues {
    /// Inviting a crew to the room's puzzle.
    public var crewInvite: CrewInviteModel? {
        get { self[CrewInviteKey.self] }
        set { self[CrewInviteKey.self] = newValue }
    }
}

// MARK: - The server

/// What a press came to.
enum CrewInvited: Equatable {
    /// The crew has the puzzle, by this press or by the same one of somebody else's.
    case invited(RoomCrew)
    /// Another press was first, and another of the reader's crews has the puzzle.
    case first(RoomCrew)
    /// Why, where the server said. It does not say that a crew the reader is not in has the puzzle.
    case not(CrewsFailure?)
}

extension CrewsModel {
    /// Invite a crew to a puzzle that is being solved.
    func invite(_ crewId: String, to gameId: String) async -> CrewInvited {
        switch await port.inviteCrew(crewId, to: gameId) {
        case .failure(let failure): return .not(failure)
        case .success(let answer):
            switch await landed(answer.puzzleIn, gameId, meant: crewId) {
            case .joined(let crew), .was(let crew): return .invited(crew)
            case .first(let crew): return .first(crew)
            case .not, .failed, .unknown: return .not(nil)
            }
        }
    }
}

// MARK: - Words

extension CrewWords {
    static func invite(_ crew: CrewBrief, you: String) -> String {
        crew.name.map(Copy.crews.invite.action(crew:)) ?? Copy.crews.invite.actionUnnamed(crew: name(crew, you: you))
    }

    static func inviting(_ crew: CrewBrief, you: String) -> String {
        crew.name.map(Copy.crews.invite.inviting(crew:))
            ?? Copy.crews.invite.invitingUnnamed(crew: name(crew, you: you))
    }

    static func invited(_ crew: CrewBrief, you: String) -> String {
        crew.name.map(Copy.crews.invite.invited(crew:)) ?? Copy.crews.invite.invitedUnnamed(crew: name(crew, you: you))
    }

    static func notInvited(_ crew: CrewBrief, _ failure: CrewsFailure?, you: String) -> String {
        switch failure?.why {
        // The crew's day or the reader's hour is full, which has words of its own.
        case .busy: return Copy.crews.newGame.tooMany
        case .offline, .signedOut, .code(.crewNotFound), .code(.gameEnded): return whyNot(failure!)
        default:
            return crew.name.map(Copy.crews.invite.failed(crew:))
                ?? Copy.crews.invite.failedUnnamed(crew: name(crew, you: you))
        }
    }
}

// MARK: - In the share menu

/// The crews' part of a room's share menu, with the room it is about.
@MainActor
struct CrewInviteHere {
    let model: CrewInviteModel
    let room: RoomToInviteTo

    var menu: CrewInviteMenu? { model.menu(in: room) }
    func act(_ act: CrewInviteMenu.Act) { model.act(act, in: room) }
    func opened() { model.opened(in: room) }
}

/// The rows, as the system draws them.
struct CrewInviteRows: View {
    let menu: CrewInviteMenu
    let act: (CrewInviteMenu.Act) -> Void

    var body: some View {
        if let header = menu.header {
            Section { rows } header: { Text(verbatim: header) }
        } else {
            Section { rows }
        }
    }

    private var rows: some View {
        ForEach(menu.rows) { row in
            Button { if let press = row.act { act(press) } } label: {
                // A menu draws a second text under the first.
                Text(verbatim: row.title)
                if let line = row.line { Text(verbatim: line) }
                if let symbol = row.symbol { Image(systemName: symbol) }
            }
            .disabled(row.act == nil)
            .accessibilityHint(Text(verbatim: row.hint ?? ""))
        }
    }
}

/// Asks before the puzzle is taken out. On the control the menu came out of, since the menu has closed.
struct CrewInviteQuestion: ViewModifier {
    let model: CrewInviteModel?

    func body(content: Content) -> some View {
        content.confirmationDialog(
            model?.question?.title ?? "",
            isPresented: Binding(get: { model?.question != nil }, set: { if !$0 { model?.question = nil } }),
            titleVisibility: .visible, presenting: model?.question
        ) { question in
            Button(question.yes, role: .destructive) { if let model { Task { await model.remove() } } }
        } message: { question in
            Text(verbatim: question.body)
        }
    }
}
