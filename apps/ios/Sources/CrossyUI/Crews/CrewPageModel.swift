// One crew's page: what the server says of the crew, its link and its solved puzzles, and what the person
// changes there (PROTOCOL.md section 12d). The crew as Rooms already has it stands while the page loads.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Foundation
import Observation

/// Something asked before it is done, because it is grave.
struct CrewQuestion: Equatable {
    enum Act: Equatable {
        case leave
        case remove(CrewPerson)
        case newLink
        case removePuzzle(gameId: String, puzzle: String)
    }

    let title: String
    let body: String
    let yes: String
    let act: Act
    /// A quieter thing the person may have come for, beside the answer.
    var instead: String?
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

    /// Whose page it is. The new crew's becomes the page of the crew that was made, under the reader's hand.
    private(set) var crewId: String
    private(set) var load: Load
    private(set) var games: CrewGames?
    private(set) var link: CrewLink?
    private(set) var isBusy = false
    var question: CrewQuestion?

    private var read: Crew?
    @ObservationIgnored private var hasOpened = false
    /// The switch as the person put it, until the server has answered.
    private var switched: Bool?
    @ObservationIgnored let crews: CrewsModel

    init(crewId: String, crews: CrewsModel) {
        let id = crews.idNow(crewId)
        self.crewId = id
        self.crews = crews
        load = id == NewCrew.id ? .ready : .loading
    }

    /// False for the new crew while there is nothing to keep: nobody to invite, no link, nothing to leave.
    var isMade: Bool { crewId != NewCrew.id }

    var you: String { crews.you }
    var crew: Crew? { isMade ? read ?? crews.crew(crewId) : crews.theNewCrew }
    var name: String { crew.map { CrewWords.name($0.brief, you: you) } ?? "" }
    /// Somebody alone in a crew has nobody to be invited by.
    var hasSwitch: Bool { (crew?.people.count ?? 0) > 1 }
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

    /// The page is on screen. Only the first time counts: whoever leaves from here sees it once more, going.
    func opened() {
        guard !hasOpened else { return }
        hasOpened = true
        crews.comesBack(to: crewId)
    }

    func reload() async {
        guard isMade else { return }
        _ = await fetch()
        await lookAtFloor()
    }

    // MARK: The floor

    /// The crew's solved puzzles where they lie round its table. Nil until there is a floor to go to.
    var floor: CrewFloorModel? {
        guard isMade else { return nil }
        let floor = crews.floor(of: crewId)
        return floor.isThere ? floor : nil
    }
    /// The puzzles solved last, for the row. Their colours come with the floor's own answer.
    var latest: [CrewLatest] {
        guard isMade, let games else { return [] }
        let gone = crews.takenOut
        return CrewLatest.of(games, crews.floor(of: crewId).tiles.values.filter { !gone.contains($0.face.gameId) })
    }
    /// What the crew had solved when the floor was last looked at: the last solve, and the page's puzzles, which
    /// change when somebody adds an older one or takes one out. A puzzle is laid when somebody asks after it.
    private struct Solved: Equatable {
        let last: String?
        let games: [String]
    }
    @ObservationIgnored private var lookedAfter: Solved?
    @ObservationIgnored private var newest: [String] = []

    /// Asks where the puzzles lie once, and again only when the crew has others.
    private func lookAtFloor() async {
        let floor = crews.floor(of: crewId)
        let solved = Solved(last: read?.lastSolvedAt, games: newest)
        guard solved.last != nil || floor.isThere, solved != lookedAfter || floor.isStale else { return }
        lookedAfter = solved
        await floor.look()
    }

    /// Read the page. Answers why it could not be, or nil.
    private func fetch() async -> CrewsFailure? {
        switch await crews.port.crew(crewId) {
        case .success(let page):
            read = page.crew
            link = page.link
            let first = CrewGames(games: page.games, nextBefore: page.nextBefore)
            newest = page.games.map(\.face.gameId)
            // An older page is not read again, and may have one that was taken out since.
            games = games.map { first.readAgain(over: $0.without(crews.takenOut)) } ?? first
            load = .ready
            return nil
        case .failure(let failure):
            // What is on the page stays through one read that failed.
            if failure.has(.crewNotFound) { load = .missing } else if load != .ready { load = .failed }
            return failure
        }
    }

    // MARK: Something to keep

    /// Make the new crew and be its page. Answers why there is no crew, or nil.
    private func keep(named name: String? = nil) async -> CrewsFailure? {
        let answer = await crews.keepNewCrew(named: name)
        // A crew that would not take its name is made all the same.
        let now = crews.theNewCrew
        if now.crewId != NewCrew.id { (read, crewId) = (now, now.crewId) }
        if case .failure(let failure) = answer { return failure }
        return nil
    }

    /// The crew's link. The new crew is made for it. Nil when there is none to share, which is then said.
    func linkToShare() async -> String? {
        if let link { return link.address }
        await working {
            var why = isMade ? nil : await keep()
            if why == nil { why = await fetch() }
            if let why { crews.say(CrewWords.whyNot(why), isFailure: true) }
        }
        return link?.address
    }

    func older() async {
        guard let games, let before = games.nextBefore, !isBusy else { return }
        await working {
            switch await crews.port.crewGames(crewId, before: before) {
            case .success(let more): self.games = games.with(older: more)
            case .failure(let failure): crews.say(CrewWords.whyNot(failure), at: .older(crewId), isFailure: true)
            }
        }
    }

    // MARK: Changing the crew

    func setInvitations(on: Bool) async {
        switched = on
        if case .failure(let failure) = await crews.port.updateMe(crewId, .invitations(on: on)) {
            crews.say(CrewWords.whyNot(failure), at: .invitations(crewId), isFailure: true)
        }
        await changed()
        switched = nil
    }

    /// Give the crew a name, or take the name off with a blank one.
    func rename(_ text: String) async {
        let name = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard name != (crew?.name ?? "") else { return }
        guard isMade else {
            await working { if let why = await keep(named: name) { crews.say(CrewWords.whyNot(why), isFailure: true) } }
            return await reload()
        }
        await working {
            switch await crews.port.nameCrew(crewId, name.isEmpty ? nil : name) {
            case .success(let crew): read = crew
            case .failure(let failure): crews.say(CrewWords.whyNot(failure), isFailure: true)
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
                yes: words.leave.yes, act: act,
                // Where the page has the switch, and the switch is on.
                instead: hasSwitch && invitationsAreOn ? words.leave.instead : nil)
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
        case .removePuzzle(let gameId, let puzzle):
            question = CrewWords.askToRemove(CrewPuzzle(gameId: gameId, name: puzzle), from: crew.brief, you: you)
        }
    }

    /// Turn the crew's invitations off, which may be all that somebody leaving wants.
    func instead() async {
        question = nil
        await setInvitations(on: false)
    }

    /// Do what was asked. True when the reader has left, and the page has nobody to show itself to.
    func confirm(_ question: CrewQuestion) async -> Bool {
        if question.act == .leave, let crew {
            crews.leave(crew, link: link)
            return true
        }
        await working {
            switch question.act {
            case .leave: break
            case .remove(let person):
                let who =
                    CrewWords.calledAtTable(crew?.people ?? [])[person.userId] ?? Copy.common.someone
                switch await crews.port.remove(person.userId, from: crewId) {
                case .success:
                    crews.say(
                        person.asked
                            ? Copy.crews.said.takenBack(name: who) : Copy.crews.said.removed(name: who))
                case .failure(let failure): crews.say(CrewWords.whyNot(failure), isFailure: true)
                }
            case .newLink:
                switch await crews.port.newLink(crewId) {
                case .success(let next):
                    link = next
                    crews.say(Copy.crews.said.newLink)
                case .failure(let failure): crews.say(CrewWords.whyNot(failure), isFailure: true)
                }
            case .removePuzzle(let gameId, let puzzle):
                if await crews.takeOut(gameId, of: crewId) == nil {
                    games = games?.without([gameId])
                    crews.say(
                        Copy.crews.said.puzzleRemoved(puzzle: puzzle), at: .puzzle(gameId), leavesRoom: true)
                } else {
                    crews.say(Copy.crews.error.removePuzzle(puzzle: puzzle), at: .puzzle(gameId), isFailure: true)
                }
            }
        }
        await changed()
        return false
    }

    /// Into a puzzle of the crew's, with or without an invitation. Answers the room, or nil.
    func enter(_ puzzle: CrewPuzzleOn) async -> String? {
        if puzzle.inRoom { return puzzle.face.gameId }
        var room: String?
        await working {
            switch await crews.port.joinPuzzle(puzzle.face.gameId, of: crewId) {
            case .success(let gameId): room = gameId
            case .failure(let failure):
                crews.say(CrewWords.whyNotIn(failure), at: .puzzle(puzzle.face.gameId), isFailure: true)
            }
        }
        if room == nil {
            await changed()
            if crew?.on.contains(where: { $0.face.gameId == puzzle.face.gameId }) != true {
                crews.places.moveToHeading(.puzzle(puzzle.face.gameId))
            }
        }
        return room
    }

    /// Into a puzzle being made for the crew, with or without an invitation: the waiting room, or the game
    /// when the puzzle has landed since the page was read. Nil when there is nothing to go into.
    func enter(_ making: CrewMaking) async -> CrewDestination? {
        if making.inRoom { return .waitingRoom(making.waitingRoomId) }
        var to: CrewDestination?
        await working {
            switch await crews.port.joinMaking(making.waitingRoomId, of: crewId) {
            case .success(let joined): to = CrewDestination(joined)
            case .failure(let failure):
                crews.say(CrewWords.whyNotIn(failure), at: .making(making.waitingRoomId), isFailure: true)
            }
        }
        if to == nil {
            await changed()
            if crew?.making.contains(where: { $0.waitingRoomId == making.waitingRoomId }) != true {
                crews.places.moveToHeading(.making(making.waitingRoomId))
            }
        }
        return to
    }

    private func working(_ body: () async -> Void) async {
        isBusy = true
        crews.places.again(.heading)
        await body()
        isBusy = false
    }

    private func changed() async {
        await reload()
        await crews.reload()
    }
}
