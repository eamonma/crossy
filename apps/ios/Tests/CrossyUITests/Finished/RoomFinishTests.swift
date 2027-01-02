// The moment a room's puzzle is solved, with no screen (Finish/RoomFinish.swift): which stage it is at, every step there
// is from one to the next, and that it is heard and felt once. The same table as Android's RoomFinishTests. What of it is
// seen, and when, is FinishHeldTests'.

import CrossyFinishSound
import CrossyProtocol
import CrossyStage
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class RoomFinishTests: XCTestCase {
    /// The stages, with the two there are where a room is not solved: nobody here has seen it being solved, or they have.
    private enum At: CaseIterable { case notSeen, solving, openedFinished, waits, blooms, stands }

    /// All that can happen to a room.
    private enum Event: CaseIterable {
        /// The last letter lands.
        case solved
        /// A snapshot says that it is solved.
        case foundSolved
        /// A snapshot says that it is being solved.
        case notOver
        case abandoned
        case noEnding
        /// The reader wants no pictures on any board.
        case plainBoards
        case theOwnersCome
        case theBloomsLength
        case connectionLost
        case lessMotion
        case tvComes
    }

    private final class Speaker: FinishPlaying {
        var plays = 0
        func ready() {}
        func wake() {}
        func rest() {}
        func play(_ puzzle: FinishGrid, loud: Float, within: Double) { plays += 1 }
        func stop() {}
        func make(_ show: StageShow) {}
        func play(_ show: StageShow, from: TimeInterval, began: @escaping @MainActor @Sendable () -> Void) {}
        func end(rings: Bool) {}
    }

    /// The server's answers, each given once the test says so.
    @MainActor private final class Answer<Value: Sendable> {
        private var value: Value?
        private var waiting: CheckedContinuation<Value, Never>?
        func give(_ value: Value) {
            self.value = value
            waiting?.resume(returning: value)
            waiting = nil
        }
        func wait() async -> Value {
            if let value { return value }
            return await withCheckedContinuation { waiting = $0 }
        }
    }

    /// A room, its finish and everything that it tells.
    @MainActor private final class Rig {
        let store = GameStore()
        let hands = HandClock()
        let speaker = Speaker()
        var felt = 0
        var at = 1_000.0
        let finish: RoomFinish
        let answers: FinishAnswers
        private(set) var room: RoomFinish.Room
        private let noEnding = Answer<Data?>()
        private let owners = Answer<RoomAnalysis?>()
        private var hasOwners = false
        private var screens = 0

        init(
            hasEnding: Bool = true, hasPage: Bool = true, asksOwners: Bool = true, hasColours: Bool = true,
            hasConfetti: Bool = true, late: Double = 60_000
        ) {
            let answers = FinishAnswers(store: store)
            self.answers = answers
            room = RoomFinish.Room(
                puzzle: GridPuzzle(rows: 3, cols: 3, blocks: [4]),
                endgame: hasPage ? EndgameSource(keystrokes: { .forbidden }, picks: { .forbidden }) : nil)
            let sound = FinishSound(player: speaker)
            sound.stands(isOn: true, isSolving: true)
            sound.comes()
            var feels: @MainActor () -> Void = {}
            var reads: () -> TimeInterval = { 0 }
            finish = RoomFinish(
                store: store, answers: answers, sound: sound,
                senses: RoomSenses(feel: { if $0 == .completion { feels() } }, say: { _ in }), hasColours: hasColours,
                hasConfetti: hasConfetti, sleep: hands.sleep, now: { reads() })
            feels = { [unowned self] in felt += 1 }
            reads = { [unowned self] in at }
            if hasEnding {
                room.ending = PuzzleEnding(
                    source: .init(ask: { [noEnding] in await noEnding.wait() }, read: { _ in nil }),
                    timing: .init(late: late, giveUp: 60_000))
            }
            if asksOwners { room.analysis = { [owners] in await owners.wait() } }
            room.hasTV = { [unowned self] in screens > 0 }
        }

        /// What the room does whenever something it knows has changed.
        func look() {
            finish.look(room)
            finish.bloom(room)
        }

        func welcome(_ status: GameStatus) {
            store.receive(
                .welcome(
                    WelcomeMessage(
                        protocolVersion: 1, selfIdentity: .init(userId: "ann", role: .host),
                        board: Board(
                            seq: store.seq + 1, status: status, firstFillAt: nil,
                            completedAt: status == .completed ? RoomFinishTests.at : nil, abandonedAt: nil,
                            cells: (0..<9).map { _ in Cell(v: nil, by: nil) }, participants: [], cursors: [],
                            recentCommandIds: [], stats: nil))))
        }

        func does(_ event: Event) async {
            switch event {
            case .solved:
                store.receive(
                    .cellSet(
                        CellSetMessage(
                            seq: store.seq + 1, cell: 8, value: "A", by: "bo", commandId: "c\(store.seq)",
                            at: RoomFinishTests.at)))
                store.receive(
                    .gameCompleted(
                        GameCompletedMessage(
                            seq: store.seq + 1, at: RoomFinishTests.at,
                            stats: Stats(solveTimeSeconds: 60, totalEvents: 8, participantCount: 2, checkCount: 0))))
            case .foundSolved: welcome(.completed)
            case .notOver: welcome(.ongoing)
            case .abandoned:
                store.receive(.gameAbandoned(GameAbandonedMessage(seq: store.seq + 1, at: RoomFinishTests.at, by: "bo")))
            case .noEnding:
                noEnding.give(nil)
                if let ending = room.ending, ending.holds { await waitForUI("no ending") { !ending.holds } }
            case .plainBoards: room.isPlain = true
            case .theOwnersCome:
                owners.give(RoomAnalysis(owners: [0: "ann"]))
                if answers.analysis.phase == .loading { await waitForUI("the owners") { self.answers.owners != nil } }
            case .theBloomsLength:
                at += MosaicEnvelope.duration + 0.1
                await hands.pass(.seconds(MosaicEnvelope.duration + 0.1))
            case .connectionLost: store.connectionLost()
            case .lessMotion: room.isStill = true
            case .tvComes:
                screens = 1
                finish.sound.hear(.screens(1))
            }
            look()
            // A reader who wants none lets the finish go at once, and the room looks again.
            look()
        }

        var place: At {
            switch finish.stage {
            case nil: finish.sawSolve ? .solving : .notSeen
            case .openedFinished: .openedFinished
            case .waits: .waits
            case .blooms: .blooms
            case .stands: .stands
            }
        }
    }

    nonisolated private static let at = "2026-12-22T19:58:00.000Z"

    /// How a room comes to each place.
    private func room(at place: At) async -> Rig {
        let rig = Rig()
        let way: [Event] =
            switch place {
            case .notSeen: []
            case .solving: [.notOver]
            case .openedFinished: [.foundSolved]
            case .waits: [.notOver, .solved]
            case .blooms: [.notOver, .solved, .noEnding]
            case .stands: [.notOver, .solved, .noEnding, .theOwnersCome, .theBloomsLength]
            }
        for event in way { await rig.does(event) }
        XCTAssertEqual(rig.place, place)
        return rig
    }

    private struct Step: Hashable {
        let from: At
        let event: Event
    }
    /// Every step there is. Whatever else happens at a place leaves the room there.
    private let steps: [Step: At] = [
        Step(from: .notSeen, event: .notOver): .solving,
        Step(from: .notSeen, event: .foundSolved): .openedFinished,
        // Heard with no ending to wait for, or with nobody having heard the last letter, it begins at once.
        Step(from: .solving, event: .solved): .waits,
        Step(from: .solving, event: .foundSolved): .blooms,
        // A first word that the room was over was wrong (INV-3).
        Step(from: .openedFinished, event: .notOver): .solving,
        Step(from: .waits, event: .noEnding): .blooms,
        Step(from: .waits, event: .plainBoards): .blooms,
        Step(from: .waits, event: .notOver): .solving,
        // The bloom has waited for no owners yet, so its length is nothing to it. Android's is over by then.
        Step(from: .blooms, event: .notOver): .solving,
        Step(from: .stands, event: .notOver): .solving,
        // The server never says so of a solved room (INV-4). If it did, the room would not be a solved one.
        Step(from: .openedFinished, event: .abandoned): .notSeen,
        Step(from: .waits, event: .abandoned): .solving,
        Step(from: .blooms, event: .abandoned): .solving,
        Step(from: .stands, event: .abandoned): .solving,
    ]

    func test_everyStepThereIs_andNoOther() async {
        for from in At.allCases {
            for event in Event.allCases {
                // A room that nobody has welcomed hears nothing but a welcome.
                if from == .notSeen, event == .solved || event == .abandoned { continue }
                let rig = await room(at: from)
                await rig.does(event)
                XCTAssertEqual(rig.place, steps[Step(from: from, event: event)] ?? from, "\(from), \(event)")
            }
        }
    }

    /// Whatever happens after it, a finish is given once, and one that was not seen not at all.
    func test_aFinishIsHeardAndFeltOnce_whateverHappensNext_INV3() async {
        for from in [At.openedFinished, .waits, .blooms, .stands] {
            for event in Event.allCases where event != .notOver && event != .abandoned {
                let rig = await room(at: from)
                let after: [Event] = [
                    event, .noEnding, .connectionLost, .foundSolved, .theOwnersCome, .theBloomsLength, .foundSolved,
                    .theBloomsLength,
                ]
                for next in after { await rig.does(next) }
                let times = from == .openedFinished ? 0 : 1
                XCTAssertEqual(rig.felt, times, "\(from), \(event)")
                XCTAssertEqual(rig.place, from == .openedFinished ? .openedFinished : .stands, "\(from), \(event)")
                // A TV has the piece to itself.
                if event != .tvComes || from != .waits { XCTAssertEqual(rig.speaker.plays, times, "\(from), \(event)") }
            }
        }
    }

    /// A snapshot names no last letter, and whoever heard it land has.
    func test_aFinishThatWaitsKeepsItsLastLetter_INV3() async {
        let rig = await room(at: .waits)
        await rig.does(.connectionLost)
        await rig.does(.foundSolved)
        XCTAssertEqual(rig.place, .waits)
        await rig.does(.noEnding)
        XCTAssertEqual(rig.finish.lastLetter, 8)
        XCTAssertEqual(rig.speaker.plays, 1)
    }

    /// A room that was solved, was not after all, and is again.
    func test_aFinishThatIsTakenBackIsNotGivenAgain_INV3() async {
        let rig = await room(at: .stands)
        await rig.does(.notOver)
        await rig.does(.solved)
        XCTAssertEqual(rig.place, .stands)
        XCTAssertEqual(rig.felt, 1)
        XCTAssertEqual(rig.speaker.plays, 1)
    }

    /// What is not ready in time is not waited for.
    func test_anEndingThatTakesTooLongIsNotWaitedFor() async {
        let rig = Rig(late: 20)
        await rig.does(.notOver)
        await rig.does(.solved)
        XCTAssertEqual(rig.place, .waits)
        await waitForUI("let go") { rig.room.ending?.holds == false }
        rig.look()
        XCTAssertEqual(rig.place, .blooms)
    }

    func test_withNoEndingToAskFor_orNoPageToFinishOn_theFinishBeginsAtOnce() async {
        for rig in [Rig(hasEnding: false), Rig(hasPage: false)] {
            await rig.does(.notOver)
            await rig.does(.solved)
            XCTAssertEqual(rig.place, .blooms)
            XCTAssertEqual(rig.finish.lastLetter, 8)
            XCTAssertNotEqual(rig.room.ending?.hasBegun, true, "and asks for none")
        }
    }

    func test_theEndingIsAskedForOnceTheRoomIsSolved_andNotBefore_INV6() async {
        let rig = await room(at: .solving)
        XCTAssertEqual(rig.room.ending?.hasBegun, false)
        await rig.does(.solved)
        XCTAssertEqual(rig.room.ending?.hasBegun, true)
        XCTAssertEqual(rig.room.ending?.holds, true)
        let opened = await room(at: .openedFinished)
        XCTAssertEqual(opened.room.ending?.hasBegun, true)
        XCTAssertEqual(opened.room.ending?.holds, false, "nothing waits where nobody saw it")
    }

    // MARK: What a stage says

    func test_whatIsSettledAndWhatIsLiveFollowTheStage() async {
        for place in At.allCases {
            let finish = await room(at: place).finish
            XCTAssertEqual(finish.isSettled, place == .openedFinished || place == .stands, "\(place)")
            XCTAssertEqual(finish.isLive, place == .blooms || place == .stands, "\(place)")
        }
    }

    // MARK: The bloom

    /// It is in the colours of whoever was right first, so it waits for them, and no square is seen to change hands.
    func test_theBloomWaitsForItsColours_andTheGlassIsClearWhileItPlays() async {
        let rig = await room(at: .blooms)
        XCTAssertNil(rig.finish.colouredSince)
        XCTAssertFalse(rig.finish.isClear)
        rig.at += 5
        await rig.does(.theOwnersCome)
        XCTAssertEqual(rig.finish.colouredSince, rig.at)
        XCTAssertTrue(rig.finish.isClear)
        await rig.hands.pass(.seconds(MosaicEnvelope.clarityDuration + 0.01))
        XCTAssertFalse(rig.finish.isClear)
        XCTAssertEqual(rig.place, .blooms)
        await rig.hands.pass(.seconds(MosaicEnvelope.duration - MosaicEnvelope.clarityDuration))
        XCTAssertEqual(rig.place, .stands)
        XCTAssertEqual(rig.finish.colouredSince, rig.at, "it keeps them")
    }

    /// The owners are there as the finish begins, in the same look at the room.
    func test_theOwnersFirst_andItBloomsAsItBegins() async {
        let rig = await room(at: .waits)
        await rig.does(.theOwnersCome)
        XCTAssertNil(rig.finish.colouredSince, "not while it waits")
        await rig.does(.noEnding)
        XCTAssertEqual(rig.finish.colouredSince, rig.at)
    }

    func test_withNobodyToAskWhoWasRightFirst_itBloomsAtOnce() async {
        let rig = Rig(hasEnding: false, asksOwners: false)
        await rig.does(.notOver)
        await rig.does(.solved)
        XCTAssertEqual(rig.finish.colouredSince, rig.at)
    }

    /// A terminal state and no celebration: no bloom, no clear glass.
    func test_aRoomOpenedFinishedWearsItsColours_onceItIsKnownWhoseTheyAre_INV3() async {
        let rig = await room(at: .openedFinished)
        XCTAssertNil(rig.finish.colouredSince)
        await rig.does(.theOwnersCome)
        XCTAssertEqual(rig.finish.colouredSince, 0)
        XCTAssertFalse(rig.finish.isClear)
        XCTAssertNil(rig.finish.beganAt)
    }

    func test_mutedTheBoardTakesNoColour_andTheFinishDoesNotWaitForAny_ID1() async {
        let rig = Rig(hasEnding: false, asksOwners: false, hasColours: false)
        await rig.does(.notOver)
        await rig.does(.solved)
        XCTAssertEqual(rig.place, .stands)
        XCTAssertNil(rig.finish.colouredSince)
        XCTAssertFalse(rig.finish.isClear)
        XCTAssertNotNil(rig.finish.confettiSince, "the switch is about tint")
        let opened = Rig(hasColours: false)
        await opened.does(.foundSolved)
        await opened.does(.theOwnersCome)
        XCTAssertNil(opened.finish.colouredSince)
    }

    /// The bloom is a crossfade, which less motion keeps. The glass does not change for it.
    func test_withLessMotionItBloomsAndTheGlassStays_DESIGN8() async {
        let rig = await room(at: .waits)
        await rig.does(.lessMotion)
        await rig.does(.noEnding)
        await rig.does(.theOwnersCome)
        XCTAssertNotNil(rig.finish.colouredSince)
        XCTAssertFalse(rig.finish.isClear)
        XCTAssertNil(rig.finish.confettiSince)
        XCTAssertEqual(rig.felt, 1)
    }

    func test_confettiFallsForItsTime() async {
        let rig = await room(at: .blooms)
        XCTAssertEqual(rig.finish.confettiSince, rig.at)
        await rig.hands.pass(.seconds(ConfettiEnvelope.duration + 0.01))
        XCTAssertNil(rig.finish.confettiSince)
        let none = Rig(hasEnding: false, hasConfetti: false)
        await none.does(.notOver)
        await none.does(.solved)
        XCTAssertNil(none.finish.confettiSince)
        XCTAssertEqual(none.felt, 1)
    }

    // MARK: The titles

    /// From the last letter for whoever heard it, and from the server's word for whoever found out later.
    func test_theTitlesCountFromTheFinish() async {
        let heard = await room(at: .blooms)
        XCTAssertEqual(heard.finish.countsFrom(heard.room.ending), heard.at)
        let found = await room(at: .solving)
        await found.does(.foundSolved)
        XCTAssertEqual(
            found.finish.countsFrom(found.room.ending), AmbientClock.parse(Self.at)?.timeIntervalSinceReferenceDate)
        XCTAssertNil(found.finish.lastLetter)
        XCTAssertEqual(found.speaker.plays, 0)
        XCTAssertEqual(found.felt, 1)
        let opened = await room(at: .openedFinished)
        XCTAssertNil(opened.finish.countsFrom(opened.room.ending))
    }
}
