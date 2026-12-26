import CrossyCopy
import CrossyProtocol
import CrossySlop
import XCTest

@testable import CrossyUI

// Asking, a waiting room's link, and Slop for the account that is signed in.

@MainActor
final class SlopModelsTests: XCTestCase {
    private var server = SlopStandIn()
    private var lately: SlopLately!

    override func setUp() async throws {
        server = SlopStandIn()
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "slop.\(name)"))
        defaults.removePersistentDomain(forName: "slop.\(name)")
        lately = SlopLately(defaults: defaults)
    }
    private func slop(_ features: [String] = ["slop"]) -> SlopModel {
        let slop = SlopModel(port: server, lately: lately)
        slop.account("mara", features: features)
        return slop
    }
    private func waits(_ wait: SlopWait) { server.room = .success(.wait(wait, tag: nil)) }

    // MARK: Asking

    func test_theWordsGoAsTheyAreKept_andLeadIntoTheWaitingRoom() async {
        let slop = slop()
        server.asks = .success(SlopMade.wait(.queued))
        var led: String?
        let ask = SlopAskModel(port: server) { request in
            if case .success(let roomId) = await slop.ask(request) { led = roomId }
            return nil
        }
        ask.words = "  shrimp\n law "
        ask.size = 15
        ask.keepsWords = true
        await ask.make()
        XCTAssertEqual(server.asked, [AskSlopRequest(words: "shrimp law", size: 15, level: .medium, keepsWords: true)])
        XCTAssertEqual(led, "w1")
        XCTAssertEqual(lately.rooms(of: "mara").map(\.mine), [true])
    }

    func test_wordsThatCannotBeTaken_areSentNowhere_andSaidOnceMakeIsPressed() async {
        let ask = SlopAskModel(port: server) { _ in nil }
        ask.words = "ok"
        XCTAssertNil(ask.problem)
        await ask.make()
        XCTAssertEqual(ask.problem, Copy.slop.no.short)
        ask.words = String(repeating: "x", count: 141)
        XCTAssertEqual(ask.problem, Copy.slop.no.long, "too many are said at once")
        XCTAssertFalse(ask.canMake)
        ask.words = "ham"
        XCTAssertNil(ask.problem)
        XCTAssertTrue(ask.canMake)
    }

    // MARK: The two steps

    private func poster(
        _ words: String, _ asking: SlopAsking = SlopAsking(can: true), crews: CrewsModel? = nil, from crewId: String? = nil
    ) async -> SlopPosterModel {
        server.standing = .success(asking)
        let slop = slop()
        let poster = SlopPosterModel(
            ask: SlopAskModel(port: server) { request in
                if case .failure(let failure) = await slop.ask(request) { return failure }
                return nil
            }, crews: crews ?? CrewsModel(port: CrewsStandIn()), from: crewId)
        await poster.ask.load()
        poster.ask.words = words
        return poster
    }

    func test_nextLeadsFromTheWordsToTheChoices_andPressingThePromptLeadsBack() async {
        let poster = await poster("shrimp law")
        XCTAssertEqual(poster.step, .typing)
        XCTAssertFalse(poster.canMake, "nothing is made from the keyboard")
        poster.goOn()
        XCTAssertEqual(poster.step, .choosing)
        XCTAssertTrue(poster.canMake)
        poster.goBack()
        XCTAssertEqual(poster.step, .typing)
        XCTAssertEqual(poster.ask.words, "shrimp law")
    }

    func test_nextNeedsWords_andSaysWhatIsWrongWithThem() async {
        let empty = await poster("")
        XCTAssertFalse(empty.canGoOn)
        for (words, says) in [("ok", Copy.slop.no.short), (String(repeating: "x", count: 141), Copy.slop.no.long)] {
            let poster = await poster(words)
            XCTAssertTrue(poster.canGoOn)
            poster.goOn()
            XCTAssertEqual(poster.step, .typing)
            XCTAssertEqual(poster.ask.problem, says)
        }
    }

    func test_whoCannotAsk_cannotGoOnOrMake_andBusyStopsNobody() async {
        let full = SlopAsking(can: false, why: "dayFull", nextAt: Date(timeIntervalSinceNow: 3600).ISO8601Format(), left: 0)
        for (asking, may) in [(full, false), (SlopAsking(can: false, why: "closed"), false), (SlopAsking(can: false, why: "busy"), true)] {
            let poster = await poster("shrimp law", asking)
            XCTAssertEqual(poster.canGoOn, may, "\(asking)")
            poster.goOn()
            XCTAssertEqual(poster.canMake, may, "\(asking)")
        }
    }

    func test_whatStopsMake_isSaidUnderThePoster_andAGuestOrAFullDayStopsItForGood() async {
        for (why, again) in [(SlopFailure(.offline), true), (SlopFailure(.code(.slopBusy)), true), (SlopFailure(.code(.fullAccountRequired)), false)] {
            let poster = await poster("shrimp law")
            server.asks = .failure(why)
            poster.goOn()
            await poster.make()
            XCTAssertEqual(poster.step, .choosing)
            XCTAssertEqual(poster.ask.problem, SlopWords.whyNot(why))
            XCTAssertEqual(poster.canMake, again, "\(why)")
        }
    }

    func test_askingForANewCrew_makesTheCrew_andASecondTryIsForTheSameOne() async {
        let port = CrewsStandIn()
        port.made = .failure(CrewsFailure(.code(.crewLimit)))
        let crews = CrewsModel(port: port)
        crews.account("priya", features: ["crews"])
        await crews.reload()
        let poster = await poster("shrimp law", crews: crews, from: NewCrew.id)
        poster.goOn()
        XCTAssertEqual(poster.crewName, Copy.crews.new)
        XCTAssertEqual(poster.crews.map(\.crewId), [NewCrew.id])
        XCTAssertEqual(port.calls("make"), [])
        // No crew, and nothing asked of Slop.
        await poster.make()
        XCTAssertEqual(poster.ask.problem, Copy.crews.error.limit)
        XCTAssertTrue(server.asked.isEmpty)
        port.made = .success(Sample.crew("made", name: nil))
        server.asks = .failure(SlopFailure(.code(.slopBusy)))
        await poster.make()
        await poster.make()
        XCTAssertEqual(port.calls("make").count, 2)
        XCTAssertEqual(server.asked.map(\.crewId), ["made", "made"])
        crews.forget()
    }

    func test_theSwitchShowsThePromptToFriends_untilItIsTurnedOff() async {
        let poster = await poster("shrimp law")
        server.asks = .success(SlopMade.wait(.queued))
        XCTAssertTrue(poster.ask.showsWords)
        poster.ask.showsWords = false
        poster.goOn()
        await poster.make()
        XCTAssertEqual(server.asked.last?.keepsWords, true)
    }

    // MARK: Whom for

    private let crewServer = CrewsStandIn()
    private func crews(_ ids: [String]) async -> CrewsModel {
        crewServer.crewList = .success(
            ids.map { id in
                Crew(
                    brief: CrewBrief(
                        crewId: id, name: id.capitalized,
                        people: ["mara", "ivo"].enumerated().map {
                            CrewPerson(
                                userId: $0.element, name: $0.element, avatarUrl: nil, slot: $0.offset,
                                joinedAt: "2026-06-01T12:00:00Z", asked: false)
                        }),
                    madeBy: "mara", canRemove: "mara", you: .init(invitations: .on, asked: []), on: [], lastSolvedAt: nil)
            })
        let crews = CrewsModel(port: crewServer)
        crews.account("mara", features: [AccountFeature.crews])
        await crews.reload()
        return crews
    }

    /// Asking a crew sends a notification to each of its people, so the app never chooses one by itself.
    func test_aPuzzleIsForJustThem_unlessTheyChooseACrew_orCameFromOne() async {
        let crews = await crews(["sunday", "lunch"])
        server.asks = .success(SlopMade.wait(.queued))
        let alone = await poster("shrimp law", crews: crews)
        XCTAssertNil(alone.crew)
        alone.goOn()
        await alone.make()
        XCTAssertNil(server.asked.last?.crewId)

        let chosen = await poster("shrimp law", crews: crews)
        chosen.goOn()
        chosen.choose("lunch")
        await chosen.make()
        XCTAssertEqual(server.asked.last?.crewId, "lunch")

        let from = await poster("shrimp law", crews: crews, from: "sunday")
        XCTAssertEqual(from.crew?.crewId, "sunday")
        from.choose(nil)
        from.goOn()
        await from.make()
        XCTAssertNil(server.asked.last?.crewId)
    }

    /// Nobody is asked whose name is not on the screen.
    func test_aCrewThatIsNotKnown_isNotAsked() async {
        server.asks = .success(SlopMade.wait(.queued))
        let poster = await poster("shrimp law", crews: await crews([]), from: "gone")
        XCTAssertNil(poster.crew)
        poster.goOn()
        await poster.make()
        XCTAssertEqual(server.asked.count, 1)
        XCTAssertNil(server.asked.last?.crewId)
    }

    func test_whyACrewWasNotAsked_isSaid_untilTheyChooseAgain() async {
        let crews = await crews(["sunday", "lunch"])
        for (why, says) in [
            (SlopFailure(.code(.crewNotFound)), Copy.slop.no.crew), (SlopFailure(.often), Copy.crews.newGame.tooMany),
        ] {
            let poster = await poster("shrimp law", crews: crews, from: "sunday")
            server.asks = .failure(why)
            poster.goOn()
            await poster.make()
            XCTAssertEqual(poster.ask.problem, says)
            poster.choose("lunch")
            XCTAssertNil(poster.ask.problem)
        }
        // With no crew the same answer is about the person.
        let alone = await poster("shrimp law", crews: crews)
        alone.goOn()
        await alone.make()
        XCTAssertEqual(alone.ask.problem, Copy.slop.no.often)
    }

    func test_returnAsks_alsoAsItCorrectsAWord_andAPasteDoesNot() {
        for (was, now) in [("a goose", "a goose\n"), ("a gose", "a goose\n"), ("a goos", "a goose\n"), ("ham", "ham\n")] {
            XCTAssertTrue(SlopAskModel.isReturn(from: was, to: now), now)
        }
        for (was, now) in [
            ("", "a goose who keeps a hotel\n"), ("a ", "a goose\n"), ("a goose", "a goose\nwho keeps a hotel"),
            ("a goose", "one\ntwo\n"), ("a goose", "a\n goose"), ("a goose", "a goose who"),
        ] {
            XCTAssertFalse(SlopAskModel.isReturn(from: was, to: now), now)
        }
    }

    func test_whoCannotAsk_isToldBeforeTheyType_andHowManyAreLeftOnlyWhenOneIs() async {
        for (asking, says, blocks, last) in [
            (SlopAsking(can: true, left: 4), nil, false, false),
            (SlopAsking(can: true, left: 1), nil, false, true),
            (SlopAsking(can: true), nil, false, false),
            (SlopAsking(can: false, why: "closed", left: 1), Copy.slop.no.closed, true, false),
            (SlopAsking(can: false, why: "busy"), Copy.slop.no.busy, false, false),
            (SlopAsking(can: false, why: "running", left: 2), nil, false, false),
        ] as [(SlopAsking, String?, Bool, Bool)] {
            server.standing = .success(asking)
            let ask = SlopAskModel(port: server) { _ in nil }
            await ask.load()
            XCTAssertEqual(ask.problem, says, "\(asking)")
            XCTAssertEqual(ask.isBlocked, blocks, "\(asking)")
            XCTAssertEqual(ask.left, last ? "1 Slop puzzle left." : nil, "\(asking)")
        }
    }

    func test_noPuzzlesLeft_saysWhen_byThePersonsOwnClock() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "America/New_York"))
        let now = Date(timeIntervalSince1970: Double(try XCTUnwrap(WireTime.milliseconds("2026-12-24T15:00:00Z"))) / 1000)
        func says(_ nextAt: String) -> String {
            SlopWords.whyNot(SlopFailure(.code(.slopDayFull), nextAt: nextAt), now: now, calendar: calendar)
        }
        func time(_ iso: String) throws -> String {
            var style = Date.FormatStyle(date: .omitted, time: .shortened)
            style.timeZone = calendar.timeZone
            return Date(timeIntervalSince1970: Double(try XCTUnwrap(WireTime.milliseconds(iso))) / 1000).formatted(style)
        }
        // To the minute after, so at that minute it is true.
        XCTAssertEqual(says("2026-12-24T21:10:20.000Z"), "\(Copy.slop.no.until.at(time: try time("2026-12-24T21:11:00Z"))).")
        XCTAssertEqual(says("2026-12-25T14:00:00.000Z"), "\(Copy.slop.no.until.tomorrow(time: try time("2026-12-25T14:00:00Z"))).")
        let later = says("2027-01-01T05:00:00.000Z")
        XCTAssertTrue(later.contains("January 1") && !later.contains("tomorrow"), later)
        // A month's count resets weeks from now.
        XCTAssertTrue(says("2027-01-20T15:00:00.000Z").contains("January 20"))
    }

    /// The count resets under an open page: the page waits for that and asks again (PROTOCOL.md section 12f).
    func test_whenTheCountResetsUnderThePage_theyCanAskAgain() async {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let nextAt = Date(timeIntervalSinceNow: 3600).ISO8601Format()
        server.standing = .success(SlopAsking(can: false, why: "dayFull", nextAt: nextAt, left: 0))
        var waited: [Duration] = []
        let ask = SlopAskModel(port: server, sleep: { waited.append($0) }) { _ in nil }
        await ask.load()
        XCTAssertEqual(ask.fullUntil, nextAt)
        XCTAssertTrue(ask.isBlocked)
        server.standing = .success(SlopAsking(can: true, left: 2))
        await ask.waitUntilOpen(now: { now })
        XCTAssertEqual(waited.count, 1)
        XCTAssertNil(ask.fullUntil)
        XCTAssertFalse(ask.isBlocked)
        await ask.waitUntilOpen()
        XCTAssertEqual(waited.count, 1, "nothing to wait for")
    }

    /// How many are left is read again after a puzzle is asked for, whatever came of asking.
    func test_askingIsTold_alsoWhenItCameToNothing() async {
        let slop = slop()
        var told = 0
        slop.onAsked = { told += 1 }
        let request = AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false)
        _ = await slop.ask(request)
        XCTAssertEqual(told, 1)
        waits(SlopMade.wait(.stopped))
        let room = slop.room("w1")
        await room.look()
        server.asks = .success(SlopMade.wait(.queued, id: "a2"))
        _ = await room.askAgain(request)
        XCTAssertEqual(told, 2)
    }

    /// Asked on another device: the server says where that puzzle is, and pressing Make leads there.
    func test_aPuzzleBeingMadeAlready_isWhereAskingLeads() async {
        server.asks = .failure(SlopFailure(.code(.slopRunning), waitingRoomId: "w7"))
        let led = await slop().ask(AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false))
        XCTAssertEqual(led, .success("w7"))
    }

    // MARK: Coming back

    func test_aRunningPuzzleIsFoundAgain_andAFinishedOneIsForgotten() async {
        let slop = slop()
        lately.remember(SlopLatelyRoom(roomId: "w1", token: SlopMade.token, mine: true), for: "mara")
        waits(SlopMade.wait())
        let running = await slop.running()
        XCTAssertEqual(running, "w1")
        waits(SlopMade.settled(.ready, gameId: "g1"))
        let finished = await slop.running()
        XCTAssertNil(finished)
        XCTAssertEqual(lately.rooms(of: "mara"), [])
    }

    func test_theRowOnPuzzles_leadsBackIn_thenSaysThePuzzleIsReady() async {
        let slop = slop([])
        let room = slop.room("w1")
        waits(SlopMade.settled())
        await room.look()
        XCTAssertFalse(slop.tell(room))
        XCTAssertTrue(slop.making === room, "a friend with no Slop of their own finds the waiting room again too")
        waits(SlopMade.settled(.ready, gameId: "g1"))
        await room.look()
        XCTAssertTrue(slop.tell(room))
        XCTAssertNil(slop.making)
        XCTAssertEqual(slop.ready?.gameId, "g1")
        XCTAssertEqual(lately.rooms(of: "mara"), [])
    }

    /// Nobody watches patterns on Puzzles, so its line and its headline keep up with the puzzle.
    func test_theRowOnPuzzles_hasTheNewsOfTheStep_whileAPuzzleIsMade_andNoneBeforeOrAfter() async {
        let slop = slop()
        XCTAssertNil(slop.headline)
        let room = slop.room("w1")
        let seed = SlopDeal.seed("a1")
        func hears(_ wait: SlopWait) async {
            waits(wait)
            await room.look()
            _ = slop.tell(room)
        }
        await hears(SlopMade.wait())
        XCTAssertEqual(slop.headline, SlopNews.headline(.finding, seed))
        await hears(SlopMade.wait(.grid, ask: { $0.tries = (1...3).map { SlopTry(n: $0, mask: SlopMade.mask) } }))
        XCTAssertEqual(slop.headline, SlopNews.headline(.placing, seed))
        await hears(SlopMade.settled(.clues))
        XCTAssertEqual(room.line, .writing)
        XCTAssertEqual(slop.headline, SlopNews.headline(.writing, seed))
        await hears(SlopMade.settled(.checks))
        XCTAssertEqual(slop.headline, SlopNews.headline(.checking, seed))
        await hears(SlopMade.settled(.ready, gameId: "g1"))
        XCTAssertNil(slop.headline)
    }

    /// Finished while the app was closed, it is among their rooms like any other.
    func test_aPuzzleFinishedWhileNobodyLooked_isNotAnnounced() async {
        let slop = slop()
        let room = slop.room("w1")
        waits(SlopMade.settled(.ready, gameId: "g1"))
        await room.look()
        XCTAssertTrue(slop.tell(room))
        XCTAssertNil(slop.ready)
    }

    func test_withoutTheFeature_andInNoWaitingRoom_nothingIsAsked() async {
        let slop = slop([])
        XCTAssertFalse(slop.isOn)
        await slop.watch()
        let running = await slop.running()
        XCTAssertNil(running)
        XCTAssertEqual(server.calls, [])
    }

    func test_whatThisPhoneKeeps_isIdsForOneAccount_andGoesWithSigningOut_INVS11() throws {
        let slop = slop()
        lately.remember(SlopLatelyRoom(roomId: "w1", token: SlopMade.token, mine: true), for: "mara")
        XCTAssertEqual(lately.rooms(of: "ivo"), [])
        for n in 0..<6 { lately.remember(SlopLatelyRoom(roomId: "r\(n)", token: SlopMade.token, mine: false), for: "mara") }
        XCTAssertEqual(lately.rooms(of: "mara").map(\.roomId), ["r5", "r4", "r3", "r2"])
        slop.forget()
        XCTAssertEqual(lately.rooms(of: "mara"), [])
    }

    // MARK: The link

    private func link(_ state: SlopLinkView.State) async throws -> SlopLinkModel {
        server.link = .success(SlopLinkView(state: state, host: "Mara", people: ["Mara"]))
        let model = SlopLinkModel(token: try XCTUnwrap(SlopToken(SlopMade.token)), port: server)
        await model.load()
        return model
    }

    func test_theLinkLeadsIntoTheWaitingRoom_orTheGameItBecame() async throws {
        let model = try await link(.waiting)
        server.joined = .success(.waitingRoom("w1"))
        let room = await model.join()
        XCTAssertEqual(room, .waitingRoom("w1"))
        server.joined = .success(.game("g1"))
        let game = await model.join()
        XCTAssertEqual(game, .game("g1"))
    }

    /// A finished board is the answer, so a stranger never gets a seat in it. A room of their own is another
    /// matter, and takes a press that said so (INV-6).
    func test_aPuzzleSolvedByOthers_startsARoomOfOnesOwn_onlyWhenTheButtonSaidSo_INV6() async throws {
        server.joined = .failure(SlopFailure(.code(.slopOver), puzzleId: "p1"))
        let waiting = try await link(.waiting)
        server.link = .success(SlopLinkView(state: .solved, host: "Mara", people: ["Mara"]))
        let first = await waiting.join()
        XCTAssertNil(first)
        guard case .open(let now) = waiting.link else { return XCTFail("the page says what became of it") }
        XCTAssertEqual(now.state, .solved)
        XCTAssertFalse(server.calls.contains("game p1"))
        let second = await waiting.join()
        XCTAssertEqual(second, .game("game"))
        XCTAssertTrue(server.calls.contains("game p1"))
    }

    func test_eachEndOfALink_isToldFromTheOthers() async throws {
        let model = try await link(.waiting)
        server.joined = .failure(SlopFailure(.offline))
        _ = await model.join()
        XCTAssertEqual(model.problem, Copy.common.errors.network)
        server.joined = .failure(SlopFailure(.code(.denied)))
        _ = await model.join()
        XCTAssertEqual(model.link, .denied)
        server.link = .failure(SlopFailure(.code(.slopLinkNotFound)))
        await model.load()
        XCTAssertEqual(model.link, .notFound)
    }

    // MARK: Words

    func test_everyLineHasItsWords_andAFriendIsNeverToldOfARefusal() {
        let wait = SlopMade.wait(ask: {
            $0.ahead = 2
            $0.entries = 30
        })
        var said = Set<String>()
        for line in WaitScreen.Line.allCases {
            let words = SlopWords.line(line, wait, yours: true, tryNumber: 6)
            XCTAssertFalse(words.isEmpty || words.hasPrefix("slop."), "\(line): \(words)")
            said.insert(words)
        }
        XCTAssertEqual(said.count, WaitScreen.Line.allCases.count)
        XCTAssertEqual(SlopWords.over(.unfinished, wait, yours: false), Copy.slop.over.friendBody(name: "Mara Voss"))
        XCTAssertEqual(SlopWords.over(.refused, wait, yours: true), Copy.slop.over.refusedBody)
    }

    func test_aTimeIsTheServersOrNone() {
        XCTAssertNil(SlopWords.usual(nil))
        XCTAssertEqual(SlopWords.usual(68), Copy.slop.wait.usual(time: Copy.slop.time.seconds(count: 70)))
        XCTAssertEqual(SlopWords.usual(118), Copy.slop.wait.usual(time: Copy.slop.time.minutes(count: 2)))
    }

    func test_whoIsInTheLinksRoom_isNamedAndCounted() {
        func link(_ people: [String?], _ state: SlopLinkView.State = .waiting) -> SlopLinkView {
            SlopLinkView(state: state, host: nil, people: people, words: "it's ham")
        }
        XCTAssertEqual(SlopWords.names(["Mara", nil]), "Mara and Someone")
        XCTAssertTrue(SlopWords.names(["A", "B", "C", "D", "E", "F"]).contains(Copy.crews.more(count: 2)))
        XCTAssertNil(SlopWords.company(link([], .neverMade)))
        XCTAssertTrue(SlopWords.asked(link(["Mara"])).contains("it’s ham"))
    }
}
