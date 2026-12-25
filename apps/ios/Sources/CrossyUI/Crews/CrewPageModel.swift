// One crew's page: what the server says of the crew, its link and its solved puzzles, and what the person
// changes there (PROTOCOL.md section 12d). The crew as Rooms already has it stands while the page loads.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Foundation
import Observation

/// Something asked before it is done, because it cannot be undone.
struct CrewQuestion: Equatable {
    enum Act: Equatable {
        case leave
        case remove(CrewPerson)
        case newLink
    }

    let title: String
    let body: String
    let yes: String
    let act: Act
}

@MainActor
@Observable
final class CrewPageModel {
    enum Load: Equatable {
        case loading
        case ready
        /// There is no such crew, or the reader is not in it. The two are not told apart.
        case missing
        case failed
    }

    let crewId: String
    private(set) var load = Load.loading
    private(set) var games: CrewGames?
    private(set) var link: CrewLink?
    /// What the last press came to, where its control does not show it.
    private(set) var said: String?
    private(set) var isBusy = false
    var question: CrewQuestion?

    private var read: Crew?
    /// The switch as the person put it, until the server has answered.
    private var switched: Bool?
    @ObservationIgnored let crews: CrewsModel

    init(crewId: String, crews: CrewsModel) {
        self.crewId = crewId
        self.crews = crews
    }

    var you: String { crews.you }
    var crew: Crew? { read ?? crews.crew(crewId) }
    var name: String { crew.map { CrewWords.name($0.brief, you: you) } ?? "" }
    var invitationsAreOn: Bool { switched ?? (crew?.you.invitations == .on) }

    /// Under the switch, only while it is not doing what it says: off, or stopped by the server.
    var invitationsNote: String? {
        if let switched { return switched ? nil : Copy.crews.settings.invitationsMuted }
        switch crew?.you.invitations {
        case .muted: return Copy.crews.settings.invitationsMuted
        case .quiet: return Copy.crews.settings.invitationsQuiet
        default: return nil
        }
    }

    func reload() async {
        switch await crews.port.crew(crewId) {
        case .success(let page):
            read = page.crew
            link = page.link
            let newest = CrewGames(games: page.games, nextBefore: page.nextBefore)
            games = games.map { newest.readAgain(over: $0) } ?? newest
            load = .ready
        case .failure(let failure) where failure.has(.crewNotFound):
            load = .missing
        case .failure:
            // What is on the page stays through one read that failed.
            if load != .ready { load = .failed }
        }
    }

    func older() async {
        guard let games, let before = games.nextBefore, !isBusy else { return }
        await working {
            switch await crews.port.crewGames(crewId, before: before) {
            case .success(let more): self.games = games.with(older: more)
            case .failure(let failure): said = CrewWords.whyNot(failure)
            }
        }
    }

    // MARK: Changing the crew

    func setInvitations(on: Bool) async {
        switched = on
        said = nil
        if case .failure(let failure) = await crews.port.updateMe(crewId, .invitations(on: on)) {
            said = CrewWords.whyNot(failure)
        }
        await changed()
        switched = nil
    }

    /// Give the crew a name, or take the name off with a blank one.
    func rename(_ text: String) async {
        let name = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard name != (crew?.name ?? "") else { return }
        await working {
            switch await crews.port.nameCrew(crewId, name.isEmpty ? nil : name) {
            case .success(let crew): read = crew
            case .failure(let failure): said = CrewWords.whyNot(failure)
            }
        }
        await crews.reload()
    }

    func ask(to act: CrewQuestion.Act) {
        guard let crew else { return }
        let words = Copy.crews.confirm.self
        let called = CrewWords.calledAtTable(crew.people)
        switch act {
        case .leave:
            let next = crew.successor(of: you)
            let after = crew.canRemove == you ? next.flatMap { called[$0] } : nil
            question = CrewQuestion(
                title: words.leave.title(crew: name),
                body: next == nil
                    ? words.leave.last
                    : [words.leave.body, after.map { words.leave.successor(name: $0) }]
                        .compactMap { $0 }.joined(separator: " "),
                yes: words.leave.yes, act: act)
        case .remove(let person):
            let who = called[person.userId] ?? Copy.common.someone
            question =
                person.asked
                ? CrewQuestion(
                    title: words.takeBack.title(name: who), body: words.takeBack.body(name: who),
                    yes: words.takeBack.yes, act: act)
                : CrewQuestion(
                    title: words.remove.title(name: who, crew: name), body: words.remove.body(name: who),
                    yes: words.remove.yes(name: who), act: act)
        case .newLink:
            question = CrewQuestion(
                title: words.newLink.title(crew: name), body: words.newLink.body, yes: words.newLink.yes,
                act: act)
        }
    }

    /// Do what was asked. True when the reader has left, and the page has nobody to show itself to.
    func confirm(_ question: CrewQuestion) async -> Bool {
        var hasLeft = false
        let crewName = name
        await working {
            switch question.act {
            case .leave:
                switch await crews.port.leave(crewId) {
                case .success: hasLeft = true
                case .failure(let failure): said = CrewWords.whyNot(failure)
                }
            case .remove(let person):
                let who =
                    CrewWords.calledAtTable(crew?.people ?? [])[person.userId] ?? Copy.common.someone
                switch await crews.port.remove(person.userId, from: crewId) {
                case .success:
                    said =
                        person.asked
                        ? Copy.crews.said.takenBack(name: who) : Copy.crews.said.removed(name: who)
                case .failure(let failure): said = CrewWords.whyNot(failure)
                }
            case .newLink:
                switch await crews.port.newLink(crewId) {
                case .success(let next):
                    link = next
                    said = Copy.crews.said.newLink
                case .failure(let failure): said = CrewWords.whyNot(failure)
                }
            }
        }
        if hasLeft {
            await crews.reload()
            crews.say(Copy.crews.said.left(crew: crewName))
        } else {
            await changed()
        }
        return hasLeft
    }

    /// Into a puzzle of the crew's, with or without an invitation. Answers the room, or nil.
    func enter(_ puzzle: CrewPuzzleOn) async -> String? {
        if puzzle.inRoom { return puzzle.face.gameId }
        var room: String?
        await working {
            switch await crews.port.joinPuzzle(puzzle.face.gameId, of: crewId) {
            case .success(let gameId): room = gameId
            case .failure(let failure):
                said = failure.has(.denied) ? Copy.common.removedByHost : CrewWords.whyNot(failure)
            }
        }
        if room == nil { await changed() }
        return room
    }

    /// Into a puzzle being made for the crew, with or without an invitation: the waiting room, or the game
    /// when the puzzle has landed since the page was read. Nil when there is nothing to go into.
    func enter(_ making: CrewMaking) async -> CrewDestination? {
        if making.inRoom { return .waitingRoom(making.waitingRoomId) }
        var to: CrewDestination?
        await working {
            switch await crews.port.joinMaking(making.waitingRoomId, of: crewId) {
            case .success(.waitingRoom(let roomId)): to = .waitingRoom(roomId)
            case .success(.game(let gameId)): to = .room(gameId: gameId)
            case .failure(let failure):
                said = failure.has(.denied) ? Copy.common.removedByHost : CrewWords.whyNot(failure)
            }
        }
        if to == nil { await changed() }
        return to
    }

    private func working(_ body: () async -> Void) async {
        isBusy = true
        said = nil
        await body()
        isBusy = false
    }

    private func changed() async {
        await reload()
        await crews.reload()
    }
}
