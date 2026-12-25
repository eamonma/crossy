import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossySlop
import XCTest

@testable import CrossyUI

// A waiting room as a screen knows it: the twin of apps/web/src/slop/waitStore.test.ts, with what the screen
// plays of it.

@MainActor
final class SlopRoomModelTests: XCTestCase {
    private var server = SlopStandIn()
    private var lately: SlopLately!
    private var sleeps = 0

    override func setUp() async throws {
        server = SlopStandIn()
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "slop.\(name)"))
        defaults.removePersistentDomain(forName: "slop.\(name)")
        lately = SlopLately(defaults: defaults)
        sleeps = 0
    }

    private func model(_ you: String = "mara", sleep: @escaping @MainActor (Duration) async throws -> Void = { _ in throw CancellationError() })
        -> SlopRoomModel
    { SlopRoomModel(roomId: "w1", you: you, port: server, lately: lately, sleep: sleep) }

    private func answer(_ wait: SlopWait, tag: String? = nil) { server.room = .success(.wait(wait, tag: tag)) }
    private func settle() async { for _ in 0..<20 { await Task.yield() } }

    // MARK: Asking the server

    func test_itAsksWithTheTagItHas_andKeepsWhatItHadWhenNothingChanged_PROTOCOL12e() async {
        let room = model()
        answer(SlopMade.wait(), tag: "t1")
        await room.look()
        XCTAssertEqual(room.state, .open)
        server.room = .success(.unchanged)
        await room.look()
        XCTAssertEqual(server.calls, ["wait w1 -", "wait w1 t1"])
        XCTAssertEqual(room.wait?.ask.words, "a pigeon's five year plan")
    }

    func test_itAsksEveryTwoSeconds_andNoMoreOnceThereIsAGame_PROTOCOL12e() async {
        var paused: [Duration] = []
        answer(SlopMade.wait())
        let room = model(sleep: { [self] pause in
            paused.append(pause)
            if paused.count == 2 { answer(SlopMade.settled(.ready, gameId: "g1")) }
        })
        await room.keepLooking()
        XCTAssertEqual(paused.prefix(2), [.seconds(2), .seconds(2)])
        XCTAssertEqual(room.gameId, "g1")
        XCTAssertEqual(server.calls.count, 3)
        await room.look()
        XCTAssertEqual(server.calls.count, 3)
    }

    /// Going behind something else ends the task that asks, and coming back starts another, which asks at once.
    func test_itStopsWhenNobodyIsLooking_andAsksAtOnceOnReturn() async {
        answer(SlopMade.wait())
        let room = model(sleep: { try await Task.sleep(for: $0) })
        let looking = Task { await room.keepLooking() }
        await settle()
        XCTAssertEqual(server.calls.count, 1)
        looking.cancel()
        await looking.value
        let again = Task { await room.keepLooking() }
        await settle()
        XCTAssertEqual(server.calls.count, 2)
        again.cancel()
    }

    func test_withTheNetworkAway_itKeepsWhatThereWas_andSaysSo() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        server.room = .failure(SlopFailure(.offline))
        await room.look()
        XCTAssertTrue(room.isOffline)
        XCTAssertEqual(room.state, .open)
        server.room = .success(.unchanged)
        await room.look()
        XCTAssertFalse(room.isOffline)
    }

    func test_beforeAnyAnswer_aFailureIsAllThereIs_andTryingAgainWorks() async {
        let room = model()
        await room.look()
        XCTAssertEqual(room.state, .failed(SlopFailure(.offline)))
        answer(SlopMade.wait())
        await room.look()
        XCTAssertEqual(room.state, .open)
    }

    func test_somebodyElsesRoom_isGone_andForgotten() async {
        lately.remember(SlopLatelyRoom(roomId: "w1", token: SlopMade.token, mine: true), for: "mara")
        server.room = .failure(SlopFailure(.code(.slopNotFound)))
        let room = model()
        await room.look()
        XCTAssertEqual(room.state, .gone)
        XCTAssertEqual(lately.rooms(of: "mara"), [])
    }

    // MARK: What a person does

    func test_aSquareShowsAtOnce_andTheLastPickedIsTheLastSent() async {
        let room = model()
        answer(SlopMade.settled())
        await room.look()
        room.pick(0)
        XCTAssertEqual(room.yourStart, 0)
        room.pick(9)
        await settle()
        XCTAssertEqual(room.yourStart, 9)
        XCTAssertEqual(server.calls.filter { $0.hasPrefix("start") }, ["start 9"])
        room.pick(4)
        XCTAssertEqual(room.yourStart, 9, "a black square is nowhere to start")
    }

    func test_anAnswerThatWasOnItsWay_doesNotTakeBackWhatAPersonDid() async {
        let room = model()
        answer(SlopMade.settled())
        await room.look()
        server.before = { call in if call == "wait" { room.pick(9) } }
        await room.look()
        await settle()
        XCTAssertEqual(room.yourStart, 9)
    }

    func test_keepingTheWords_showsAtOnce_andGoesBackWhenItCameToNothing() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        await room.keepWords(true)
        XCTAssertEqual(room.wait?.ask.wordsPrivate, true)
        XCTAssertNil(room.wordsForArt, "private words are in no picture, not even for whoever typed them")
        server.kept = .failure(SlopFailure(.offline))
        await room.keepWords(false)
        XCTAssertEqual(room.wait?.ask.wordsPrivate, true)
        XCTAssertEqual(room.problem, SlopFailure(.offline))
    }

    func test_aPuzzleThatWasFinishedFirst_isNotStopped() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        server.stopped = .success(SlopMade.settled(.ready, gameId: "g1"))
        await room.stop()
        XCTAssertEqual(room.gameId, "g1")
    }

    func test_otherWords_stopTheOneThatIsRunning_thenAsk() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        server.forgetCalls()
        server.stopped = .success(SlopMade.wait(.stopped))
        server.asks = .success(SlopMade.wait(.queued, id: "a2"))
        let failure = await room.askAgain(AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false))
        XCTAssertNil(failure)
        XCTAssertEqual(server.calls, ["asking", "stop", "ask w1"])
        XCTAssertEqual(room.wait?.ask.askId, "a2")
    }

    /// Stopping the one that is running would lose it and get them nothing.
    func test_withNoPuzzlesLeft_theOneThatIsRunningIsLeftAlone() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        server.forgetCalls()
        server.standing = .success(SlopAsking(can: false, why: "running", nextAt: "2999-01-01T00:00:00.000Z", left: 0))
        let failure = await room.askAgain(AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false))
        XCTAssertEqual(failure?.why, .code(.slopDayFull))
        XCTAssertEqual(server.calls, ["asking"])
    }

    // MARK: What the screen plays

    func test_theLineWaitsForTheLastPatternsToBeShown() async {
        let room = model()
        answer(SlopMade.wait(.grid, ask: { $0.tries = [SlopTry(n: 1, mask: SlopMade.mask), SlopTry(n: 2, mask: SlopMade.mask)] }))
        await room.look()
        XCTAssertTrue(room.hasBoard)
        XCTAssertEqual(room.line, .placing)
        answer(SlopMade.settled())
        await room.look()
        XCTAssertEqual(room.line, .placing, "the pattern is final, and is not on the screen yet")
        XCTAssertNil(room.pattern)
        room.showLastPattern()
        XCTAssertEqual(room.line, .writing)
        XCTAssertEqual(room.pattern?.entries.count, 30)
        XCTAssertEqual(room.scenes?.now.step, .writing)
    }

    func test_aNewAsk_startsThePatternsAndTheJokesAgain() async {
        let room = model()
        answer(SlopMade.settled())
        await room.look()
        answer(SlopMade.wait(.queued, id: "a2"))
        await room.look()
        XCTAssertFalse(room.hasBoard)
        XCTAssertEqual(room.scenes?.now.id, 0)
    }

    /// A refusal is told to the person who asked. A friend reads that the puzzle could not be finished, and the
    /// art says the same to both.
    func test_howItEnded_forEachReader() async {
        answer(SlopMade.wait(.refused))
        let yours = model()
        await yours.look()
        XCTAssertEqual(yours.line, .refused)
        answer(SlopMade.wait(.failed, ask: {
            $0.why = .unfinished
            $0.words = nil
        }))
        let theirs = model("ivo")
        await theirs.look()
        XCTAssertEqual(theirs.line, .unfinished)
        XCTAssertEqual(theirs.scenes?.now.step, yours.scenes?.now.step)
        XCTAssertNil(yours.wordsForArt)
    }

    func test_longerThanUsual_isSaidOfWhatThisScreenWatched_andOnlyWhenTheServerMeasured() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        room.watched(seconds: 900)
        XCTAssertFalse(room.isLong)
        answer(SlopMade.wait(ask: { $0.usuallySeconds = 60 }))
        await room.look()
        room.watched(seconds: 70)
        XCTAssertFalse(room.isLong)
        room.watched(seconds: 10)
        XCTAssertTrue(room.isLong)
    }

    /// The colours are the ones the room will give them (vectors/identity/room-colors.json).
    func test_everybodyHasTheColourTheRoomWillGiveThem() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        XCTAssertEqual(room.slots, RoomSlots.assign(inOrder: ["mara", "ivo"]))
        XCTAssertEqual(Set(room.slots.values).count, 2)
    }

    // MARK: A crew's waiting room

    private func crew(_ people: [(String, Int)]) -> CrewBrief {
        CrewBrief(
            crewId: "c1", name: "Sunday crew",
            people: people.map {
                CrewPerson(
                    userId: $0.0, name: $0.0, avatarUrl: nil, slot: $0.1, joinedAt: "2026-06-01T12:00:00Z", asked: false)
            })
    }

    /// PROTOCOL.md section 12e: an empty chair says only that its person is not here yet.
    func test_aCrewHasAChairForEachPerson_filledWhileTheyAreHere() async {
        let room = model()
        var wait = SlopMade.wait()
        wait.crew = crew([("mara", 4), ("ivo", 7), ("jun", 2)])
        wait.people = [SlopPerson(userId: "mara", name: "mara"), SlopPerson(userId: "ivo", name: "ivo", here: false)]
        answer(wait)
        await room.look()
        XCTAssertEqual(room.chairs.map(\.id), ["mara", "ivo", "jun"])
        XCTAssertEqual(room.chairs.map(\.stands), [.up, .back, .back])
        XCTAssertTrue(room.chairs.allSatisfy { $0.note == nil })
        XCTAssertEqual(room.toCome.map(\.userId), ["jun"], "Ivo has been, and is among the people")
    }

    func test_aCrewsWaitingRoom_hasTheCrewsColours_alsoForWhoeverCameByTheLink_D28() async {
        let room = model()
        var wait = SlopMade.wait()
        wait.crew = crew([("mara", 4), ("ivo", 7), ("jun", 2)])
        wait.people = ["mara", "ivo", "ben"].map { SlopPerson(userId: $0, name: $0) }
        answer(wait)
        await room.look()
        XCTAssertEqual(room.slots["mara"], 4)
        XCTAssertEqual(room.slots["ivo"], 7)
        XCTAssertEqual(room.slots["jun"], 2)
        XCTAssertFalse([4, 7, 2].contains(room.slots["ben"] ?? 4))
    }

    func test_aRoomOfNoCrew_hasNoChairs() async {
        let room = model()
        answer(SlopMade.wait())
        await room.look()
        XCTAssertEqual(room.chairs, [])
        XCTAssertEqual(room.toCome, [])
    }
}
