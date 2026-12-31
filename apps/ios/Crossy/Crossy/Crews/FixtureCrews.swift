//
//  FixtureCrews.swift
//  Crossy
//
//  Made-up crews for the offline walk (-i3Fixture -i3SignedIn): a stand-in for the section 12d routes that
//  keeps what a press did for as long as the app runs. Without `-i3Crews` the account has no crews feature,
//  and the walk is what it was.
//
//    -i3Crews <state>        empty, none, one, three, unnamed, question, solved, passed, quiet, arriving,
//                            making (with -i3Slop run -i3SlopAs friend -i3SlopCrew for the waiting room)
//    -i3CrewsPeople <n>      how many are in the first crew (4)
//    -i3CrewsName long|none  a 40-character name for the first crew, or none
//    -i3CrewsPeopleNames hard  names that are long, short, not Latin and not letters
//    -i3CrewsInvite refused|other  inviting a crew midway fails, or another crew was first
//    -i3CrewsSolved <n>      the first crew has solved so many puzzles, which lie round its table (1, 3, 40, 200;
//                            debug builds only)
//    -i3CrewsNew refused     making a crew answers as it does for an account without the feature
//

import CrossyCrews
import CrossyProtocol
import CrossyUI
import Foundation
import Synchronization

final class FixtureCrews: CrewsPort, @unchecked Sendable {
    static var state: String? { LaunchFacts.value("i3Crews") }
    static var features: [String] { state == nil || later() ? [] : [AccountFeature.crews] }

    /// -i3CrewsLater: the first reading of the account has no crews, as for somebody invited since.
    private static func later() -> Bool {
        guard LaunchFacts.flag("i3CrewsLater") else { return false }
        return reads.withLock { reads in
            reads += 1
            return reads == 1
        }
    }
    private static let reads = Mutex(0)

    private static let you = "fixture-user-01"
    private static let ids = [
        "maya", "theo", "priya", "lena", "jun", "bea", "sam", "ines", "ravi", "wes", "dot",
    ]
    private static let names =
        LaunchFacts.value("i3CrewsPeopleNames") == "hard"
        ? [
            "Wilhelmina Cholmondeley-Featherstone", "the quick brown fox", "李小龙", "X", "🦊🌈✨",
            "Bartholomew Montgomery-Fitzgerald", "Maximiliana Konstantinopoulou", "Ines Duarte",
            "Wolfeschlegelsteinhausenbergerdorff", "Wes Clarke", "Dot Moreau",
        ]
        : [
            "Maya Lindqvist", "Theo Adeyemi", "Priya Raman", "Lena Fischer", "Jun Ito", "Bea Costa", "Sam Reyes",
            "Ines Duarte", "Ravi Patel", "Wes Clarke", "Dot Moreau",
        ]

    private let lock = NSLock()
    private var crewList: [Crew] = []
    private var list = Invitations(waiting: [], passed: [], ended: [], notices: [])
    private var made = 0
    /// The crew each room's puzzle was added to in this walk, by game.
    private var puzzles: [String: String] = [:]
    private var takenOut: Set<String> = []
    private let born = Date()

    // MARK: Making people and crews up

    private static func time(_ hoursAgo: Double) -> String {
        Date(timeIntervalSinceNow: -hoursAgo * 3600).ISO8601Format()
    }

    private static func person(_ index: Int, asked: Bool = false) -> CrewPerson {
        CrewPerson(
            userId: ids[index], name: names[index], avatarUrl: nil,
            slot: [0, 1, 2, 3, 8, 11, 10, 5, 4, 7, 9][index], joinedAt: asked ? nil : time(Double(400 - index)),
            asked: asked)
    }

    private static let me = CrewPerson(
        userId: you, name: "Ada Lovelace", avatarUrl: nil, slot: 6, joinedAt: time(390), asked: false)

    /// These people and the reader, who sits after the second.
    private static func people(_ indices: [Int]) -> [CrewPerson] {
        var all = indices.map { person($0) }
        all.insert(me, at: min(2, all.count))
        return all
    }

    private static func face(_ id: String, _ title: String) -> CrewPuzzleFace {
        let mask = [
            ".......##......", ".......#.......", ".......#.......", "...#.....##....", "....##....##...",
            ".....##....#...", "......#.....###", "#......#......#", "###.....#......", "...#....##.....",
            "...##....##....", "....##.....#...", ".......#.......", ".......#.......", "......##.......",
        ]
        return CrewPuzzleFace(gameId: id, title: title, rows: 15, cols: 15, mask: mask)
    }

    private static func crew(
        _ id: String, _ name: String?, _ people: [CrewPerson], on: [CrewPuzzleOn] = [],
        making: [CrewMaking] = [], solved: Double? = 48
    ) -> Crew {
        Crew(
            brief: CrewBrief(crewId: id, name: name, people: people), madeBy: people[0].userId,
            canRemove: people[0].userId, you: .init(invitations: .on, asked: []), on: on,
            making: making, lastSolvedAt: solved.map(time))
    }

    private static func puzzle(
        _ id: String, _ crew: CrewBrief, _ title: String, by index: Int, here: [String]
    ) -> Invitation {
        Invitation(
            invitationId: id, askedAt: time(0.1),
            askedBy: .init(userId: person(index).userId, name: names[index], inCrew: true), crew: crew,
            fromGameId: nil, subject: .puzzle(.init(face: face("g-\(id)", title), here: here)))
    }

    init() {
        guard let state = Self.state else { return }
        let count = LaunchFacts.value("i3CrewsPeople").flatMap(Int.init) ?? 4
        let name: String? =
            switch LaunchFacts.value("i3CrewsName") {
            case "long": "The Thursday Night Crossword Association"
            case "none": nil
            default: "Sunday crew"
            }
        // The made-up waiting room of FixtureSlop.
        let wait = Invitation.Wait(
            waitingRoomId: "fixture-waiting-room", size: 9, level: .medium, words: "birds of the north",
            here: ["maya", "priya"])
        let isMaking = state == "making"
        let sun = Self.crew(
            "sun", name, Self.people(Array(0..<max(1, count - 1))),
            making: isMaking
                ? [
                    CrewMaking(
                        waitingRoomId: wait.waitingRoomId, askedBy: "maya", askedAt: Self.time(0.1),
                        size: wait.size, level: wait.level, words: wait.words, here: wait.here, inRoom: false)
                ] : [])
        let lunch = Self.crew("lunch", "Lunch minis", Self.people([7, 4]), solved: 26)
        let plain = Self.crew("plain", nil, Self.people([1, 2, 3]), solved: 190)
        guard state != "empty" else { return }
        crewList = [sun, lunch, plain]
        let first = Self.puzzle("p1", sun.brief, "Loose Change", by: 0, here: ["maya", "priya"])
        let asking = CrewBrief(
            crewId: "asking", name: nil,
            people: [Self.person(8), Self.person(9), Self.person(10)]
                + [CrewPerson(userId: Self.you, name: "Ada Lovelace", avatarUrl: nil, slot: 6, joinedAt: nil, asked: true)])
        let question = Invitation(
            invitationId: "q1", askedAt: Self.time(0.3),
            askedBy: .init(userId: "ravi", name: Self.names[8], inCrew: true), crew: asking, fromGameId: nil,
            subject: .crew)
        func waits(_ rows: [Invitation]) -> Invitations {
            Invitations(
                waiting: rows.map { WaitingInvitation(invitation: $0, toast: true) }, passed: [], ended: [],
                notices: [])
        }
        switch state {
        case "one", "arriving": list = waits([first])
        case "making":
            list = waits([
                Invitation(
                    invitationId: "w1", askedAt: Self.time(0.1),
                    askedBy: .init(userId: "maya", name: Self.names[0], inCrew: true), crew: sun.brief,
                    fromGameId: nil, subject: .wait(wait))
            ])
        case "three":
            list = waits([
                first, Self.puzzle("p2", lunch.brief, "Tuesday mini", by: 7, here: ["ines", "jun"]), question,
            ])
        case "unnamed": list = waits([Self.puzzle("p3", plain.brief, "Slow Burn", by: 1, here: ["theo"])])
        case "question":
            crewList = []
            list = waits([question])
        case "solved":
            list = Invitations(
                waiting: [], passed: [],
                ended: [
                    EndedInvitation(
                        invitation: first,
                        end: .solved(CrewSolve(seconds: 2460, by: ["maya", "theo", "priya"], others: 0)))
                ], notices: [])
        case "passed":
            list = Invitations(
                waiting: [], passed: [PassedInvitation(invitation: first, keptUntil: nil)], ended: [], notices: [])
        case "quiet":
            list = Invitations(
                waiting: [], passed: [], ended: [],
                notices: [.quiet(lunch.brief), .removed(CrewName(crewId: "x", name: "Night owls"))])
        default: break
        }
        for row in list.waiting + list.passed.map({ WaitingInvitation(invitation: $0.invitation, toast: false) }) {
            put(on: row.invitation)
        }
    }

    /// The crew's own page says what its invitation says.
    private func put(on invitation: Invitation) {
        guard case .puzzle(let game) = invitation.subject,
            let i = crewList.firstIndex(where: { $0.crewId == invitation.crew.crewId })
        else { return }
        let on = CrewPuzzleOn(
            face: game.face, startedBy: invitation.askedBy?.userId ?? "", startedAt: invitation.askedAt,
            here: game.here, inRoom: false)
        crewList[i] = crewList[i].with(on: [on])
    }

    // MARK: Answering

    private func pause() async { try? await Task.sleep(for: .milliseconds(250)) }

    private func change(_ crewId: String, _ body: (Crew) -> Crew) -> CrewsAnswer<Crew> {
        lock.withLock {
            guard let i = crewList.firstIndex(where: { $0.crewId == crewId }) else {
                return .failure(CrewsFailure(.code(.crewNotFound)))
            }
            crewList[i] = body(crewList[i])
            return .success(crewList[i])
        }
    }

    func crews() async -> CrewsAnswer<[Crew]> {
        await pause()
        return .success(lock.withLock { crewList })
    }

    func crew(_ crewId: String) async -> CrewsAnswer<CrewPage> {
        await pause()
        #if DEBUG
            if let solved = solved(crewId) {
                let games = solved.games(without: lock.withLock { takenOut })
                return change(crewId) { $0 }.map { crew in
                    CrewPage(
                        crew: crew, link: CrewLink(address: "https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA"),
                        games: games.games, nextBefore: games.nextBefore)
                }
            }
        #endif
        return change(crewId) { $0 }.map { crew in
            let by = Array(crew.people.filter { !$0.asked }.prefix(4).map(\.userId))
            let gone = lock.withLock { takenOut }
            let games =
                crew.lastSolvedAt == nil
                ? []
                : [("Small Hours", 48.0, 2460.0), ("The Night Bus", 190, 4320), ("Second Breakfast", 260, 380)]
                    .map { title, ago, seconds in
                        CrewPuzzleSolved(
                            face: Self.face("s-\(title)", title), solve: CrewSolve(seconds: seconds, by: by, others: 0),
                            completedAt: Self.time(ago), open: true, canRemovePuzzle: seconds != 4320)
                    }.filter { !gone.contains($0.face.gameId) }
            return CrewPage(
                crew: crew, link: CrewLink(address: "https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA"),
                games: games, nextBefore: nil)
        }
    }

    func crewGames(_ crewId: String, before: String) async -> CrewsAnswer<CrewGames> {
        #if DEBUG
            if let solved = solved(crewId) {
                return .success(solved.games(before: before, without: lock.withLock { takenOut }))
            }
        #endif
        return .success(CrewGames(games: [], nextBefore: nil))
    }

    /// A server with no stones, but for `-i3CrewsSolved`: the walk's other crews have no floor.
    func crewTiles(_ crewId: String, before: Int?) async -> CrewsAnswer<CrewTiles> {
        #if DEBUG
            if let solved = solved(crewId) { return .success(solved.tiles(before: before)) }
        #endif
        return .success(CrewTiles(tiles: [], stones: nil, nextBefore: nil))
    }

    #if DEBUG
        private func solved(_ crewId: String) -> LabSolved? { crewId == "sun" ? Self.solved : nil }
        /// The first crew's four are who solved them, in the colours they have there.
        private static let solved = LaunchFacts.value("i3CrewsSolved").flatMap(Int.init).map { count in
            LabSolved(count, people: people([0, 1, 2]))
        }
    #endif

    func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        await pause()
        if LaunchFacts.value("i3CrewsNew") == "refused" { return .failure(CrewsFailure(.notOpen)) }
        return lock.withLock {
            made += 1
            let asked = (body.people ?? []).enumerated().map { index, id in
                CrewPerson(
                    userId: id, name: id.prefix(1).uppercased() + id.dropFirst(), avatarUrl: nil, slot: index,
                    joinedAt: nil, asked: true)
            }
            let crew = Crew(
                brief: CrewBrief(crewId: "made-\(made)", name: body.name, people: [Self.me] + asked),
                madeBy: Self.you, canRemove: Self.you, you: .init(invitations: .on, asked: asked.map(\.userId)),
                on: [], lastSolvedAt: body.fromGameId == nil ? nil : Self.time(0))
            crewList.insert(crew, at: 0)
            return .success(CrewAndPuzzle(crew: crew, puzzleIn: put(body.fromGameId, in: crew)))
        }
    }

    /// A puzzle in no crew joins this one. Called with the lock held.
    private func put(_ gameId: String?, in crew: Crew) -> PuzzleIn {
        guard let gameId else { return .nowhere }
        let has = puzzles[gameId].flatMap { id in crewList.first { $0.crewId == id } } ?? crew
        puzzles[gameId] = has.crewId
        return .crew(RoomCrew(brief: has.brief, canRemovePuzzle: true))
    }

    func removePuzzle(_ gameId: String, from crewId: String) async -> CrewsAnswer<Void> {
        await pause()
        lock.withLock {
            if puzzles[gameId] == crewId { puzzles[gameId] = nil }
            takenOut.insert(gameId)
        }
        return .success(())
    }

    func room(_ gameId: String) async -> CrewsAnswer<CrewRoom> {
        await pause()
        return .success(
            lock.withLock {
                let crew = puzzles[gameId].flatMap { id in crewList.first { $0.crewId == id } }
                return CrewRoom(crew: crew.map { RoomCrew(brief: $0.brief, canRemovePuzzle: true) })
            })
    }

    func addPeople(to crewId: String, _ body: AddPeopleRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        await pause()
        let answer = change(crewId) { crew in
            let new = body.people.map { id in
                CrewPerson(
                    userId: id, name: id.prefix(1).uppercased() + id.dropFirst(), avatarUrl: nil, slot: 9,
                    joinedAt: nil, asked: true)
            }
            return crew.with(people: crew.people + new)
        }
        return answer.map { crew in
            lock.withLock { CrewAndPuzzle(crew: crew, puzzleIn: put(body.fromGameId, in: crew)) }
        }
    }

    /// -i3CrewsInvite refused|other: the crew is not invited, or another crew has the puzzle by then.
    func inviteCrew(_ crewId: String, to gameId: String) async -> CrewsAnswer<CrewAndPuzzle> {
        await pause()
        let how = LaunchFacts.value("i3CrewsInvite")
        if how == "refused" { return .failure(CrewsFailure(.unknown)) }
        return change(crewId) { $0 }.map { crew in
            lock.withLock {
                let first = how == "other" ? crewList.last ?? crew : crew
                return CrewAndPuzzle(crew: crew, puzzleIn: put(gameId, in: first))
            }
        }
    }

    func nameCrew(_ crewId: String, _ name: String?) async -> CrewsAnswer<Crew> {
        await pause()
        if let name, name.count > 40 { return .failure(CrewsFailure(.code(.nameTooLong))) }
        return change(crewId) { $0.with(name: .some(name)) }
    }

    func updateMe(_ crewId: String, _ body: CrewMeRequest) async -> CrewsAnswer<Void> {
        await pause()
        switch body {
        case .invitations(let on): _ = change(crewId) { $0.with(invitations: on ? .on : .muted) }
        case .seen: break
        }
        lock.withLock {
            list = Invitations(
                waiting: list.waiting, passed: list.passed, ended: list.ended,
                notices: list.notices.filter { $0.crewId != crewId })
        }
        return .success(())
    }

    func leave(_ crewId: String) async -> CrewsAnswer<Void> {
        await pause()
        lock.withLock { crewList.removeAll { $0.crewId == crewId } }
        return .success(())
    }

    func remove(_ userId: String, from crewId: String) async -> CrewsAnswer<Void> {
        await pause()
        return change(crewId) { crew in crew.with(people: crew.people.filter { $0.userId != userId }) }
            .map { _ in () }
    }

    func newLink(_ crewId: String) async -> CrewsAnswer<CrewLink> {
        await pause()
        return .success(CrewLink(address: "https://crossy.party/crew/aB4nq0aVt8Lx2cYb7RkQzB"))
    }

    func joinPuzzle(_ gameId: String, of crewId: String) async -> CrewsAnswer<String> {
        await pause()
        return .success(gameId)
    }

    func joinMaking(_ waitingRoomId: String, of crewId: String) async -> CrewsAnswer<JoinedSlop> {
        await pause()
        return .success(.waitingRoom(waitingRoomId))
    }

    /// The token's last letter chooses: R replaced, N not found, F full, D denied on Join.
    func linkView(_ token: CrewToken) async -> CrewsAnswer<CrewLinkView> {
        await pause()
        switch token.value.last {
        case "R": return .failure(CrewsFailure(.code(.crewLinkReplaced)))
        case "N": return .failure(CrewsFailure(.code(.crewLinkNotFound)))
        default:
            let people = (0..<3).map { CrewLinkPerson(name: Self.names[$0], slot: $0) }
            return .success(CrewLinkView(name: "Sunday crew", people: people, full: token.value.last == "F"))
        }
    }

    func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String> {
        await pause()
        if token.value.last == "D" { return .failure(CrewsFailure(.code(.denied))) }
        lock.withLock {
            if !crewList.contains(where: { $0.crewId == "sun" }) {
                crewList.insert(Self.crew("sun", "Sunday crew", Self.people([0, 1, 2])), at: 0)
            }
        }
        return .success("sun")
    }

    func invitations(tag: String?) async -> CrewsAnswer<InvitationsAnswer> {
        // One that comes while the reader is looking.
        if Self.state == "arriving", Date().timeIntervalSince(born) < 12 {
            return .success(.list(Invitations(waiting: [], passed: [], ended: [], notices: []), tag: nil))
        }
        return .success(.list(lock.withLock { list }, tag: nil))
    }

    func joinInvitation(_ id: String) async -> CrewsAnswer<JoinedInvitation> {
        await pause()
        return lock.withLock {
            let rows = list.waiting.map(\.invitation) + list.passed.map(\.invitation)
            guard let row = rows.first(where: { $0.invitationId == id }) else {
                return .failure(CrewsFailure(.code(.invitationEnded), how: "solved"))
            }
            list = Invitations(
                waiting: list.waiting.filter { $0.invitation.invitationId != id },
                passed: list.passed.filter { $0.invitation.invitationId != id }, ended: list.ended,
                notices: list.notices)
            if case .wait(let wait) = row.subject { return .success(.waitingRoom(wait.waitingRoomId)) }
            guard case .puzzle(let game) = row.subject else {
                let people = row.crew.people.map { $0.userId == Self.you ? Self.me : $0 }
                crewList.insert(Self.crew(row.crew.crewId, row.crew.name, people, solved: nil), at: 0)
                return .success(.crew(crewId: row.crew.crewId))
            }
            return .success(.game(JoinedGame(gameId: game.face.gameId, role: .solver)))
        }
    }

    func mark(_ id: String, _ mark: MarkInvitationRequest.Mark) async -> CrewsAnswer<Void> {
        lock.withLock {
            let waiting = list.waiting.first { $0.invitation.invitationId == id }
            let passed = list.passed.first { $0.invitation.invitationId == id }
            switch mark {
            case .passed:
                guard let waiting else { return }
                list = Invitations(
                    waiting: list.waiting.filter { $0 != waiting },
                    passed: [PassedInvitation(invitation: waiting.invitation, keptUntil: nil)] + list.passed,
                    ended: list.ended, notices: list.notices)
            case .waiting:
                guard let passed else { return }
                list = Invitations(
                    waiting: [WaitingInvitation(invitation: passed.invitation, toast: false)] + list.waiting,
                    passed: list.passed.filter { $0 != passed }, ended: list.ended, notices: list.notices)
            case .aside:
                list = Invitations(
                    waiting: list.waiting.map {
                        $0 == waiting ? WaitingInvitation(invitation: $0.invitation, toast: false) : $0
                    }, passed: list.passed, ended: list.ended, notices: list.notices)
            case .told:
                list = Invitations(
                    waiting: list.waiting, passed: list.passed,
                    ended: list.ended.filter { $0.invitation.invitationId != id }, notices: list.notices)
            }
        }
        return .success(())
    }

    func startGame(puzzleId: String, crewId: String?) async -> CrewsAnswer<String> {
        await pause()
        return .success("fixture-started")
    }
}

extension Crew {
    fileprivate func with(
        name: String?? = nil, people: [CrewPerson]? = nil, invitations: CrewInvitations? = nil,
        on: [CrewPuzzleOn]? = nil
    ) -> Crew {
        Crew(
            brief: CrewBrief(crewId: crewId, name: name ?? self.name, people: people ?? self.people),
            madeBy: madeBy, canRemove: canRemove,
            you: .init(invitations: invitations ?? you.invitations, asked: you.asked), on: on ?? self.on,
            making: making, lastSolvedAt: lastSolvedAt)
    }
}
