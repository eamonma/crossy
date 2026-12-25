import CrossyStudio
import Foundation
import XCTest

@testable import CrossyStudioAccount

// Publishing an open puzzle, from a press to the room, over a stand-in for the server and the real storage,
// saving and syncing. A press makes one edition or none, whatever happens to its answer. The cases of
// apps/web/src/studio/publishing/openPublishing.test.ts.

/// A puzzle that could be published: CAT over ORE, with a clue for every entry.
private func ready(title: String = "Pets") -> StudioDocument {
    ["CAT", "ORE", "CO", "AR", "TE"].reduce(drawn("CAT", "ORE", title: title)) { document, answer in
        let clue = NewClue(id: answer, parts: [.text("clue for \(answer)")], source: .maker)
        return document.applying(.addClue(Letters(answer), clue))
            .applying(.acceptClue(Letters(answer), id: answer))
    }
}

private func says(_ text: String) -> StudioCommand {
    .editClue(Letters("CAT"), id: "CAT", ClueEdit(parts: [.text(text)]))
}

@MainActor
final class OpenPublishingTests: XCTestCase {
    private var world = TestWorld()
    private lazy var server = MemoryPublishing(world.account)

    private struct Begun {
        let here: TestPhone
        let id: String
        let page: OpenPuzzle
        let publishing: OpenPublishing

        @MainActor func press() { Task { await publishing.publish() } }
        @MainActor var print: String? { printOf(page.document) }
        @MainActor var view: PublishView {
            publishing.view(errors: check(page.document, derive(page.document)), print: print)
        }
    }

    /// A page on a puzzle that is in the account, and publishing beside it.
    private func begin(
        _ carry: @escaping Carry = { deliver in
            deliver()
            return nil
        }, document: StudioDocument? = nil, on phone: TestPhone? = nil, _ id: String? = nil
    ) async throws -> Begun {
        let here = phone ?? world.phone()
        var known = id
        if known == nil { known = try await here.puzzles.create(document ?? ready()) }
        let page = try await here.page(known!)
        let publishing = OpenPublishing(page) { [server] in server.port($0, carry) }
        await world.until("in the account") { page.account?.held != nil }
        return Begun(here: here, id: known!, page: page, publishing: publishing)
    }

    private func editions(_ begun: Begun) -> [PublishedEdition] { server.editions[begun.id] ?? [] }

    private func publish(_ begun: Begun, line: UInt = #line) async {
        begun.press()
        await breathe()
        await world.until("published", line: line) { begun.publishing.publishing == nil }
        await breathe()
    }

    // MARK: a press of Publish

    func test_waitsForWhatWasJustTypedToBeSaved_andPublishesThat() async throws {
        let it = try await begin()
        await world.until("listed") { it.publishing.editions == [] }
        XCTAssertEqual(it.view, .ready)
        it.page.run(says("A pet"))
        it.press()
        await breathe()
        XCTAssertEqual(editions(it).count, 1, "a press does not wait for the quiet")
        await world.until("published") { it.publishing.publishing == nil }
        XCTAssertEqual(editions(it).first?.revision, world.account.puzzles[it.id]?.revision)
        XCTAssertEqual(it.publishing.editions, editions(it))
        XCTAssertNil(it.publishing.stop)
        await breathe()
        XCTAssertEqual(it.publishing.print, it.print)
        XCTAssertEqual(it.view, .published(editions(it)[0]))
    }

    func test_aLostAnswerMakesOneEdition_howeverOftenItIsAsked_INVS6() async throws {
        var calls = 0
        let it = try await begin { deliver in
            deliver()
            calls += 1
            return calls % 4 == 0 ? nil : .offline()
        }
        it.press()
        await breathe()
        XCTAssertEqual(it.publishing.trouble, .offline())
        XCTAssertEqual(it.publishing.publishing, .sent)
        await world.until("published") { it.publishing.publishing == nil }
        XCTAssertEqual(editions(it).count, 1)
        await world.until("no trouble") { it.publishing.trouble == nil }
    }

    func test_asksAgainWithTheSameKeyAfterTheAppEnds_andDoesNotPublishTwice_INVS6() async throws {
        let it = try await begin { deliver in
            deliver()
            return .offline()
        }
        it.press()
        await world.until("sent") { it.publishing.publishing == .sent }
        await world.until("trouble") { it.publishing.trouble == .offline() }
        it.page.close()
        XCTAssertNotNil(try it.here.database.sentPress(it.id))
        let again = try await begin(on: it.here, it.id)
        await world.until("published") { again.publishing.publishing == nil }
        await breathe()
        XCTAssertEqual(again.publishing.editions?.count, 1)
        XCTAssertEqual(editions(it).count, 1)
        XCTAssertNil(try it.here.database.sentPress(it.id))
        // It knows what was published, though the page that sent it never heard.
        XCTAssertEqual(again.publishing.print, again.print)
    }

    func test_isDropped_notRedirected_whenThePuzzleMovedOnBeforeItLanded() async throws {
        let it = try await begin { _ in .offline() }
        it.press()
        await world.until("sent") { it.publishing.publishing == .sent }
        await world.until("trouble") { it.publishing.trouble == .offline() }
        it.publishing.close()
        let revision = world.account.puzzles[it.id]!.revision
        it.page.run(says("Something else"))
        await world.until("saved") { self.world.account.puzzles[it.id]!.revision > revision }
        it.page.close()
        let again = try await begin(on: it.here, it.id)
        await world.until("dropped") { again.publishing.stop == .movedOn }
        XCTAssertEqual(editions(it), [])
    }

    func test_comesToNothingWhenTheMakerTypesOnBeforeItIsSaved() async throws {
        let it = try await begin()
        it.page.run(says("One"))
        it.here.hold()
        it.press()
        await breathe()
        it.page.run(says("One and a ha"))
        for _ in 0..<4 {
            it.here.letGo()
            await world.time.pass(3000)
        }
        XCTAssertEqual(it.publishing.stop, .movedOn)
        XCTAssertEqual(editions(it), [])
        // A private note is not such a change.
        it.press()
        it.page.run(.setNotes("Check 1 Across"))
        for _ in 0..<4 {
            it.here.letGo()
            await world.time.pass(3000)
        }
        XCTAssertEqual(editions(it).count, 1)
    }

    func test_stopsForAClash_soTheMakerSaysWhichCopyIsMeant_INVS6() async throws {
        let it = try await begin()
        world.account.puzzles[it.id]!.document = ready().applying(says("Theirs"))
        world.account.puzzles[it.id]!.revision += 1
        it.page.run(says("Mine"))
        await publish(it)
        XCTAssertEqual(it.publishing.stop, .clash)
        XCTAssertEqual(editions(it), [])
        // Pressed again, it is published as it stands.
        await publish(it)
        XCTAssertEqual(editions(it).count, 1)
    }

    func test_saysWhyItCannotBe_andPublishesNothing() async throws {
        let it = try await begin()
        it.here.online = false
        it.page.run(says("Offline"))
        await publish(it)
        XCTAssertEqual(it.publishing.stop, .hurdle(.offline))
        XCTAssertEqual(it.publishing.hurdle, .offline)
        XCTAssertEqual(editions(it), [])
    }

    func test_saysWhatIsNotReadyInWhatTheAccountHolds_INVS12() async throws {
        let it = try await begin(document: ready(title: ""))
        await publish(it)
        XCTAssertEqual(it.publishing.stop, .notReady)
        XCTAssertEqual(editions(it), [])
    }

    // MARK: what people solve now

    func test_doesNotChangeWithANote_andDoesWithAClueOrATitle() async throws {
        let it = try await begin()
        await publish(it)
        it.page.run(.setNotes("Too easy?"))
        it.page.run(.setAnswer(Letters("CAT"), AnswerEdit(note: .set("private"))))
        XCTAssertEqual(it.view, .published(editions(it)[0]))
        let before = it.page.document
        it.page.run(says("Another clue"))
        XCTAssertEqual(it.view, .changed(editions(it)[0], []))
        it.page.changed(to: before)
        XCTAssertEqual(it.view, .published(editions(it)[0]))
        it.page.run(.setMeta(MetaEdit(title: "Cats")))
        XCTAssertEqual(it.view, .changed(editions(it)[0], []))
    }

    func test_aNewTitleJoinsTheEditionThereIs_andIsNotAChangeAfterThat() async throws {
        let it = try await begin()
        await publish(it)
        it.page.run(.setMeta(MetaEdit(title: "Cats")))
        await publish(it)
        XCTAssertEqual(editions(it).count, 1)
        XCTAssertEqual(it.view, .published(editions(it)[0]))
        it.page.close()
        let again = try await begin(on: it.here, it.id)
        await world.until("known") { again.publishing.print == it.print }
    }

    func test_isReadFromTheVersionKeptAtPublishing_onAPhoneThatDidNotPublish() async throws {
        let it = try await begin()
        await publish(it)
        let print = it.publishing.print
        let revision = world.account.puzzles[it.id]!.revision
        it.page.run(says("Changed since"))
        await world.until("saved") { self.world.account.puzzles[it.id]!.revision > revision }
        let there = try await begin(on: world.phone(), it.id)
        await world.until("known") { there.publishing.print == print && print != nil }
        XCTAssertEqual(there.view, .changed(editions(it)[0], []))
    }

    func test_goesBackToNoneWhenWithdrawn_andPublishingAgainIsANewEdition() async throws {
        let it = try await begin()
        await publish(it)
        await it.publishing.withdraw()
        await breathe()
        XCTAssertNil(it.publishing.print)
        XCTAssertNotNil(editions(it)[0].withdrawnAt)
        XCTAssertEqual(it.publishing.room, .none)
        XCTAssertEqual(it.view, .withdrawn(editions(it)[0], []))
        await publish(it)
        XCTAssertEqual(it.publishing.editions?.count, 2)
    }

    /// The website asks this before a published puzzle is deleted.
    func test_withdrawsTheLatestBeforeADelete() async throws {
        let it = try await begin()
        await publish(it)
        let offline = await server.port("me") { _ in .offline() }.withdrawLatest(it.id)
        XCTAssertFalse(offline)
        let port = server.port("me") { deliver in
            deliver()
            return nil
        }
        for id in [it.id, it.id, "nowhere"] {
            let isFree = await port.withdrawLatest(id)
            XCTAssertTrue(isFree)
        }
        XCTAssertNotNil(editions(it)[0].withdrawnAt)
    }

    // MARK: a room on what was published

    func test_startsARoom_andFindsItAgainTheNextTime() async throws {
        let it = try await begin()
        await publish(it)
        XCTAssertEqual(it.publishing.room, .none)
        await it.publishing.startRoom()
        let open = RoomState.open(Room(gameId: "g1", code: "CODE1"))
        XCTAssertEqual(it.publishing.room, open)
        it.page.close()
        let again = try await begin(on: it.here, it.id)
        await world.until("found") { again.publishing.room == open }
    }

    func test_looksForTheRoomWhenTheAnswerIsLost_andNeverStartsASecond() async throws {
        var isLost = false
        let it = try await begin { deliver in
            deliver()
            defer { isLost = false }
            return isLost ? .offline() : nil
        }
        await publish(it)
        isLost = true
        await it.publishing.startRoom()
        XCTAssertEqual(it.publishing.room, .open(Room(gameId: "g1", code: "CODE1")))
        XCTAssertEqual(server.rooms.count, 1)
    }

    func test_saysSoWhenNoRoomWasStarted_andOffersItAgain() async throws {
        var isDown = false
        let it = try await begin { deliver in
            defer { isDown = false }
            if isDown { return .offline() }
            deliver()
            return nil
        }
        await publish(it)
        isDown = true
        await it.publishing.startRoom()
        XCTAssertEqual(it.publishing.room, .none)
        XCTAssertEqual(it.publishing.stop, .noRoom)
        await it.publishing.startRoom()
        XCTAssertEqual(it.publishing.room, .open(Room(gameId: "g1", code: "CODE1")))
        XCTAssertNil(it.publishing.stop)
    }

    func test_aRoomBelongsToItsEdition_soACorrectionStartsWithoutOne() async throws {
        let it = try await begin()
        await publish(it)
        await it.publishing.startRoom()
        it.page.run(says("Corrected"))
        await publish(it)
        XCTAssertEqual(it.publishing.editions?.count, 2)
        XCTAssertEqual(it.publishing.room, .none)
    }

    // MARK: who may publish

    func test_saysWhoCannotPublish() async throws {
        let here = world.phone(.nobody)
        let id = try await here.puzzles.create(ready())
        let page = try await here.page(id)
        let publishing = OpenPublishing(page) { [server, world] owner in
            server.port(owner) { deliver in
                XCTAssertEqual(world.account.puzzles[id]?.owner, "me")
                deliver()
                return nil
            }
        }
        XCTAssertEqual(publishing.hurdle, .signedOut)
        here.signIn(withoutFeature)
        await breathe()
        XCTAssertEqual(publishing.hurdle, .notAllowed)
        here.signIn(me)
        await breathe()
        XCTAssertEqual(publishing.hurdle, .here)
        await publishing.publish()
        XCTAssertEqual(publishing.stop, .hurdle(.here))
        try await here.puzzles.saveToAccount(id)
        await world.until("ready") { publishing.hurdle == nil && publishing.editions == [] }
        await publishing.publish()
        XCTAssertEqual(server.editions[id]?.count, 1)
    }

    /// A press waits for the maker who made it. Whoever signs in meanwhile neither sends nor loses it.
    func test_aPressIsNeverSentForSomeoneElse_INVS10() async throws {
        var isOffline = true
        var asked: [String] = []
        let here = world.phone()
        let id = try await here.puzzles.create(ready())
        let page = try await here.page(id)
        let publishing = OpenPublishing(page) { [server] owner in
            server.port(owner) { deliver in
                asked.append(owner)
                if isOffline { return .offline() }
                deliver()
                return nil
            }
        }
        await world.until("saved") { page.status == .saved }
        Task { await publishing.publish() }
        await world.until("sent") { publishing.publishing == .sent }
        await world.until("trouble") { publishing.trouble == .offline() }
        isOffline = false
        here.signIn(MakerSession(account: "other", mayStart: true))
        await world.time.pass(120_000)
        XCTAssertTrue(page.isSomeoneElses)
        XCTAssertFalse(asked.contains("other"))
        XCTAssertNil(server.editions[id])
        XCTAssertNotNil(try here.database.sentPress(id))
        here.signIn(me)
        await world.until("published") { publishing.publishing == nil }
        XCTAssertFalse(page.isSomeoneElses)
        XCTAssertEqual(server.editions[id]?.count, 1)
    }

    // MARK: publishing over a poor network

    func test_makesOneEditionAPressAtMost_eachWhatTheMakerHadWhenTheyPressed_INVS6() async throws {
        var (lostAnswers, made) = (0, 0)
        for seed in 1...60 {
            world = TestWorld()
            server = MemoryPublishing(world.account)
            let random = Chance(seed)
            let carry: Carry = { deliver in
                if random.chance(0.3) { return .offline() }
                deliver()
                if random.chance(0.7) { return nil }
                lostAnswers += 1
                return .offline()
            }
            var it = try await begin(carry)
            var pressed: Set<String> = []
            var presses = 0
            for step in 0..<14 {
                let what = random.under(6)
                if what < 2 {
                    it.page.run(says("\(seed) \(step)"))
                } else if what < 4, it.publishing.publishing == nil {
                    presses += 1
                    pressed.insert(it.print!)
                    it.press()
                    await breathe()
                } else if what == 4 {
                    it.page.close()
                    it = try await begin(carry, on: it.here, it.id)
                } else {
                    await world.time.pass(random.under(20_000))
                }
                if random.chance(0.5) { await world.time.pass(random.under(3000)) }
            }
            // Half the calls get no answer, and each wait is longer than the last, up to a minute.
            await world.time.pass(600_000)
            await world.until("seed \(seed)") { it.publishing.publishing == nil }
            let all = editions(it)
            made += all.count
            XCTAssertLessThanOrEqual(all.count, presses, "seed \(seed)")
            let published = all.map { printOf(server.kept[it.id]![$0.revision]!)! }
            XCTAssertTrue(pressed.isSuperset(of: published), "seed \(seed)")
            // The same puzzle twice running would be a press that counted twice.
            for (one, next) in zip(published, published.dropFirst()) {
                XCTAssertNotEqual(one, next, "seed \(seed)")
            }
            it.page.close()
            it.here.puzzles.close()
        }
        XCTAssertGreaterThan(lostAnswers, 60)
        XCTAssertGreaterThan(made, 60)
    }
}

// The cases of apps/web/src/studio/publishing/view.test.ts.
final class PublishViewTests: XCTestCase {
    private let errors = check(drawn("CAT"), derive(drawn("CAT")))
    private let edition = PublishedEdition(
        number: 1, puzzleId: "z", revision: 3, publishedAt: 0, withdrawnAt: nil)

    private func view(
        _ editions: [PublishedEdition]?, print: String? = nil, _ errors: [Problem] = [],
        here: String? = "a", _ hurdle: Hurdle? = nil, publishing: PublishStep? = nil
    ) -> PublishView {
        viewOf(
            editions: editions, publishing: publishing, print: print, errors: errors, here: here,
            hurdle: hurdle)
    }

    func test_asksForTheErrorsFirst_thenForAnAccount_thenForOnePress() {
        XCTAssertFalse(errors.isEmpty)
        XCTAssertEqual(view([], errors), .notReady(errors))
        XCTAssertEqual(view([], errors, .signedOut), .notReady(errors))
        XCTAssertEqual(view([], [], .signedOut), .cannot(.signedOut))
        XCTAssertEqual(view([]), .ready)
    }

    func test_doesNotOfferAFirstPressBeforeItKnowsWhetherThereWasOne() {
        XCTAssertEqual(view(nil), .unknown)
        // Nobody can have published what is in no account.
        XCTAssertEqual(view(nil, [], .signedOut), .cannot(.signedOut))
        // Offline, nothing is known and nothing can be done.
        XCTAssertEqual(view(nil, [], .offline), .cannot(.offline))
    }

    func test_saysPublishedUntilSomethingPeopleWouldSeeHasChanged() {
        XCTAssertEqual(view([edition], print: "a"), .published(edition))
        XCTAssertEqual(view([edition], print: "a", here: "b"), .changed(edition, []))
        XCTAssertEqual(view([edition], print: "a", errors, here: nil), .changed(edition, errors))
        // Not known yet: it claims no change.
        XCTAssertEqual(view([edition]), .published(edition))
    }

    func test_aWithdrawnPuzzleCanBePublishedAgain_onceItIsReady() {
        let gone = PublishedEdition(
            number: 2, puzzleId: "z", revision: 3, publishedAt: 0, withdrawnAt: 9)
        XCTAssertEqual(view([gone, edition]), .withdrawn(gone, []))
        XCTAssertEqual(view([gone, edition], errors), .withdrawn(gone, errors))
    }

    func test_aPressUnderWayComesBeforeAnythingElse() {
        XCTAssertEqual(view([edition], publishing: .saving), .busy(.saving))
        XCTAssertEqual(view([], [], .signedOut, publishing: .sent), .busy(.sent))
    }
}
