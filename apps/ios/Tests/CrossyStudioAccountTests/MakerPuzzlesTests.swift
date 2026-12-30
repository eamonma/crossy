import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// A maker's puzzles, on this phone and in their account: who sees which, and that everything reaches the
// account by itself. The cases of apps/web/src/studio/account/makerPuzzles.test.ts.
@MainActor
final class MakerPuzzlesTests: XCTestCase {
    private let world = TestWorld()
    private let nobody = MakerSession.nobody

    private func arrives(
        _ id: String, _ row: String, file: StaticString = #filePath, line: UInt = #line
    ) async {
        await world.until(row, file: file, line: line) { world.there(id) == row }
    }
    private func wait() async { await world.time.pass(1000) }

    // MARK: a maker's puzzles

    func test_savesANewPuzzleToTheAccountByItself_andWhatIsTypedInItLater() async throws {
        let phone = world.phone()
        let id = try await phone.create("CAT")
        await arrives(id, "CAT")
        try await phone.write(id, "DOG")
        await arrives(id, "DOG")
        XCTAssertEqual(world.account.puzzles[id]?.revision, 2)
    }

    func test_listsAPuzzleMadeOnAnotherDevice_andOpensItHere() async throws {
        let (laptop, phone) = (world.phone(), world.phone())
        let id = try await laptop.create("CAT")
        await arrives(id, "CAT")
        phone.puzzles.moment(.look)
        await wait()
        let titles = try await phone.titles()
        XCTAssertEqual(titles, [id])
        let there = try await phone.row(id)
        XCTAssertEqual(there, "CAT")
        // It is on this phone from now on, and nothing about it is waiting to be sent.
        phone.online = false
        let here = try await phone.row(id)
        XCTAssertEqual(here, "CAT")
        XCTAssertEqual(try phone.database.rows()[0].account?.saved, 1)
    }

    func test_saysTheAccountCannotBeReached_andNotThatThereIsNoSuchPuzzle() async throws {
        let phone = world.phone()
        guard case .notFound = await phone.puzzles.open("nowhere") else { return XCTFail() }
        phone.online = false
        guard case .unreachable = await phone.puzzles.open("nowhere") else { return XCTFail() }
    }

    func test_keepsWorkingOffline_andSendsEverythingOnceBack_INVS6() async throws {
        let phone = world.phone()
        phone.online = false
        let id = try await phone.create("CAT")
        try await phone.write(id, "DOG")
        await wait()
        XCTAssertTrue(world.account.puzzles.isEmpty)
        phone.online = true
        phone.puzzles.moment(.online)
        await arrives(id, "DOG")
    }

    /// A browser has a lock for this. Here the page waits for the send to end.
    func test_openingAPuzzleWhileTheListSendsIt_waitsForThatSend_INVS6() async throws {
        let phone = world.phone()
        phone.hold()
        let id = try await phone.create("...")
        await world.until("a call") { phone.held?.isEmpty == false }
        for _ in 0..<3 {
            phone.letGo()
            await wait()
        }
        XCTAssertEqual(world.there(id), "...")
        try await phone.write(id, "C..")
        await world.until("a save") { phone.held?.isEmpty == false }
        let opening = Task { try await phone.page(id) }
        await wait()
        phone.letGo()
        let page = try await opening.value
        page.run(letter(1, "A"))
        for _ in 0..<8 {
            await world.time.pass(3000)
            phone.letGo()
        }
        XCTAssertEqual(world.there(id), "CA.")
        XCTAssertEqual(world.account.puzzles[id]?.versions, [])
    }

    // MARK: whose puzzle it is

    func test_keepsAPuzzleMadeSignedOutOnThePhone_untilItsMakerSaysOtherwise_INVS10() async throws {
        let phone = world.phone(nobody)
        let id = try await phone.create("CAT")
        var listed = try await phone.listed()
        XCTAssertFalse(listed[0].canSaveToAccount)
        phone.signIn(me)
        await wait()
        XCTAssertTrue(world.account.puzzles.isEmpty)
        listed = try await phone.listed()
        XCTAssertEqual(listed.map(\.id), [id])
        XCTAssertTrue(listed[0].canSaveToAccount)
        try await phone.puzzles.saveToAccount(id)
        await arrives(id, "CAT")
        listed = try await phone.listed()
        XCTAssertFalse(listed[0].canSaveToAccount)
    }

    func test_doesNotShowOneMakersPuzzlesToAnother_orToNobody_andDropsNone_INVS10() async throws {
        let phone = world.phone()
        phone.online = false
        let mine = try await phone.create("CAT")
        for someone in [nobody, MakerSession(account: "other", mayStart: true)] {
            phone.signIn(someone)
            let kept = try await phone.titles()
            let deleted = try await phone.titles(.deleted)
            XCTAssertEqual(kept + deleted, [])
            guard case .notFound = await phone.puzzles.open(mine) else { return XCTFail() }
        }
        phone.online = true
        await wait()
        XCTAssertTrue(world.account.puzzles.isEmpty)
        XCTAssertEqual(try phone.database.rows().count, 1)
        phone.signIn(me)
        let titles = try await phone.titles()
        XCTAssertEqual(titles, [mine])
        await arrives(mine, "CAT")
        XCTAssertEqual(world.account.puzzles[mine]?.owner, "me")
    }

    func test_changesNothingForAMakerWithoutTheFeature_untilItIsOnForThem() async throws {
        let phone = world.phone(withoutFeature)
        let id = try await phone.create("CAT")
        await wait()
        XCTAssertTrue(world.account.puzzles.isEmpty)
        for someone in [withoutFeature, nobody] {
            phone.signIn(someone)
            let listed = try await phone.listed()
            XCTAssertEqual(listed.map(\.id), [id])
            XCTAssertFalse(listed[0].canSaveToAccount)
        }
        phone.signIn(me)
        let listed = try await phone.listed()
        XCTAssertTrue(listed[0].canSaveToAccount)
        await wait()
        XCTAssertTrue(world.account.puzzles.isEmpty)
    }

    func test_aCopyOfAPuzzleBelongsToWhoeverThePuzzleDoes_INVS10() async throws {
        let phone = world.phone()
        let id = try await phone.create("CAT")
        phone.signIn(withoutFeature)
        let copy = try await phone.create("CAT", copyOf: id)
        XCTAssertEqual(try phone.database.ownership(copy)?.owner, "me")
        phone.signIn(nobody)
        let titles = try await phone.titles()
        XCTAssertEqual(titles, [])
    }

    func test_aCopyIsNotGivenToSomeoneWhoSignedInSince_INVS10() async throws {
        let phone = world.phone()
        let id = try await phone.create("CAT")
        phone.signIn(MakerSession(account: "you", mayStart: true))
        let copy = try await phone.create("CAT", copyOf: id)
        XCTAssertEqual(try phone.database.ownership(copy)?.owner, "me")
        let titles = try await phone.titles()
        XCTAssertEqual(titles, [])
    }

    func test_whenTheFeatureGoes_newPuzzlesStayHere_andTheOnesThereStillSave() async throws {
        let phone = world.phone()
        let old = try await phone.create("CAT")
        await arrives(old, "CAT")
        phone.signIn(withoutFeature)
        let fresh = try await phone.create("CAT")
        try await phone.write(old, "DOG")
        await arrives(old, "DOG")
        XCTAssertNil(world.there(fresh))
        let listed = try await phone.listed()
        XCTAssertEqual(Set(listed.map(\.id)), [old, fresh])
        XCTAssertFalse(listed.contains { $0.canSaveToAccount })
    }

    // MARK: deleting a puzzle that is in the account

    func test_deletesItThereAndOnTheOtherDevices_andBringsItBackEverywhere() async throws {
        let (laptop, phone) = (world.phone(), world.phone())
        let id = try await laptop.create("CAT")
        await arrives(id, "CAT")
        _ = try await phone.row(id)
        laptop.online = false
        try await laptop.puzzles.remove(id)
        var titles = try await laptop.titles()
        XCTAssertEqual(titles, [])
        laptop.online = true
        laptop.puzzles.moment(.online)
        await world.until("deleted") { world.account.puzzles[id]?.deletedAt != nil }
        phone.puzzles.moment(.look)
        await wait()
        titles = try await phone.titles()
        XCTAssertEqual(titles, [])
        titles = try await phone.titles(.deleted)
        XCTAssertEqual(titles, [id])

        try await phone.puzzles.restore(id)
        await world.until("restored") { world.account.puzzles[id]?.deletedAt == nil }
        laptop.puzzles.moment(.look)
        await wait()
        titles = try await laptop.titles()
        XCTAssertEqual(titles, [id])
    }

    func test_deletesAndRestoresOneThatIsOnlyInTheAccount() async throws {
        let (laptop, phone) = (world.phone(), world.phone())
        let id = try await laptop.create("CAT")
        await arrives(id, "CAT")
        phone.puzzles.moment(.look)
        await wait()
        try await phone.puzzles.remove(id)
        var titles = try await phone.titles()
        XCTAssertEqual(titles, [])
        titles = try await phone.titles(.deleted)
        XCTAssertEqual(titles, [id])
        try await phone.puzzles.restore(id)
        titles = try await phone.titles()
        XCTAssertEqual(titles, [id])
        phone.online = false
        do {
            try await phone.puzzles.remove(id)
            XCTFail("said it was deleted")
        } catch { XCTAssertTrue(error is AccountUnreachable) }
    }

    func test_aPuzzleWithWorkTheAccountLacksIsNotDeletedHereWithIt_INVS6() async throws {
        let phone = world.phone()
        let id = try await phone.create("CAT")
        await arrives(id, "CAT")
        phone.online = false
        try await phone.write(id, "DOG")
        world.account.puzzles[id]?.deletedAt = world.time.now
        phone.online = true
        phone.puzzles.moment(.online)
        await wait()
        let titles = try await phone.titles()
        XCTAssertEqual(titles, [id])
        let row = try await phone.row(id)
        XCTAssertEqual(row, "DOG")
    }

    func test_aFullAccountThatTakesOnePuzzleNoMore_stillGetsTheOthers_INVS6() async throws {
        let phone = world.phone()
        let typedIn = try await phone.create("CAT")
        let trashed = try await phone.create("CAT")
        await arrives(typedIn, "CAT")
        await arrives(trashed, "CAT")
        try await phone.puzzles.remove(trashed)
        await world.until("deleted") { world.account.puzzles[trashed]?.deletedAt != nil }
        world.account.refusal = .tooMany
        phone.online = false
        try await phone.puzzles.restore(trashed)
        try await phone.write(typedIn, "DOG")
        await wait()
        // The last saved goes first, and it is the one that is refused.
        try await phone.write(trashed, "PIG")
        phone.online = true
        phone.puzzles.moment(.online)
        await arrives(typedIn, "DOG")
        XCTAssertNotNil(world.account.puzzles[trashed]?.deletedAt)
        world.account.refusal = nil
        phone.puzzles.moment(.online)
        await world.until("restored") { world.account.puzzles[trashed]?.deletedAt == nil }
        phone.puzzles.moment(.tick)
        await arrives(trashed, "PIG")
    }

    func test_saysTheAccountIsFull_whenThatIsWhyAPuzzleThereCannotBeRestored() async throws {
        let (laptop, phone) = (world.phone(), world.phone())
        let id = try await laptop.create("CAT")
        await arrives(id, "CAT")
        try await phone.puzzles.remove(id)
        world.account.refusal = .tooMany
        do {
            try await phone.puzzles.restore(id)
            XCTFail("said it was restored")
        } catch { XCTAssertTrue(error is AccountFull) }
    }

    func test_tellsADeletedPuzzleFromOneThereIsNot_whereverItIs_andToItsMakerAlone_INVS10()
        async throws
    {
        let (laptop, phone) = (world.phone(), world.phone())
        let id = try await laptop.create("CAT")
        await arrives(id, "CAT")
        for puzzles in [laptop.puzzles!, phone.puzzles!] {
            let isDeleted = try await puzzles.isDeleted(id)
            XCTAssertFalse(isDeleted)
        }
        try await laptop.puzzles.remove(id)
        await world.until("deleted") { world.account.puzzles[id]?.deletedAt != nil }
        // The phone has never had it, and has not read the list.
        for puzzles in [laptop.puzzles!, phone.puzzles!] {
            guard case .notFound = await puzzles.open(id) else { return XCTFail() }
            let isDeleted = try await puzzles.isDeleted(id)
            XCTAssertTrue(isDeleted)
            let isNowhere = try await puzzles.isDeleted("nowhere")
            XCTAssertFalse(isNowhere)
        }
        phone.online = false
        do {
            _ = try await phone.puzzles.isDeleted(id)
            XCTFail("said it knew")
        } catch { XCTAssertTrue(error is AccountUnreachable) }
        for someone in [nobody, MakerSession(account: "other", mayStart: true)] {
            laptop.signIn(someone)
            let isDeleted = try await laptop.puzzles.isDeleted(id)
            XCTAssertFalse(isDeleted)
        }
    }

    // MARK: a puzzle the account refuses

    func test_isSentOnce_andAgainOnlyWhenItHasChanged() async throws {
        world.account.refusal = .tooLarge
        let phone = world.phone()
        let id = try await phone.create("CAT")
        for moment in [Moment.tick, .look, .online] {
            await wait()
            phone.puzzles.moment(moment)
        }
        await wait()
        XCTAssertEqual(world.account.offered, [id])
        try await phone.write(id, "DOG")
        await wait()
        XCTAssertEqual(world.account.offered, [id, id])
    }

    func test_goesToAnAccountThatWasFull_onceAPuzzleThereIsDeleted_hereOrElsewhere_INVS6()
        async throws
    {
        let phone = world.phone()
        let kept = [try await phone.create("CAT"), try await phone.create("CAT")]
        await world.until("two") { world.account.puzzles.count == 2 }
        // Reads the account's list, so that a shorter one is news.
        phone.puzzles.moment(.look)
        await wait()
        world.account.refusal = .tooMany
        let id = try await phone.create("CAT")
        func offers() -> Int { world.account.offered.filter { $0 == id }.count }
        await wait()
        XCTAssertEqual(offers(), 1)
        try await phone.puzzles.remove(kept[0])
        await wait()
        XCTAssertEqual(offers(), 2)
        phone.puzzles.moment(.look)
        await wait()
        world.account.puzzles[kept[1]]?.deletedAt = world.time.now
        world.account.refusal = nil
        phone.puzzles.moment(.look)
        await arrives(id, "CAT")
    }

    func test_isSentWhenItsMakerAsksForItToBeSavedToTheirAccount() async throws {
        world.account.refusal = .tooLarge
        let phone = world.phone(nobody)
        let id = try await phone.create("CAT")
        phone.signIn(me)
        for times in 1...2 {
            try await phone.puzzles.saveToAccount(id)
            await wait()
            XCTAssertEqual(world.account.offered.count, times)
        }
    }

    // MARK: an account that is deleted

    func test_anAccountThatIsDeletedIsNotGivenItsPuzzlesBack() async throws {
        let phone = world.phone()
        let edited = try await phone.create("CAT")
        let trashed = try await phone.create("CAT")
        let still = try await phone.create("CAT")
        await world.until("three") { world.account.puzzles.count == 3 }
        try await phone.puzzles.remove(trashed)
        await world.until("deleted") { world.account.puzzles[trashed]?.deletedAt != nil }
        world.account.puzzles = [:]  // on another device
        try await phone.write(edited, "DOG")
        try await phone.puzzles.restore(trashed)
        for moment in [Moment.look, .online] {
            phone.puzzles.moment(moment)
            await wait()
        }
        XCTAssertTrue(world.account.puzzles.isEmpty)
        // They are all still here, and those that asked are in no account.
        let row = try await phone.row(edited)
        XCTAssertEqual(row, "DOG")
        let listed = try await phone.listed()
        XCTAssertEqual(Set(listed.map(\.id)), [edited, trashed, still])
        for puzzle in listed where puzzle.id != still {
            XCTAssertTrue(puzzle.canSaveToAccount)
            XCTAssertTrue(puzzle.isGoneFromAccount)
        }
        try await phone.puzzles.saveToAccount(edited)
        await arrives(edited, "DOG")
        XCTAssertEqual(world.account.puzzles.count, 1)
    }

    func test_hearsNothingMoreFromThisPhone_fromTheMomentItSignsOut_INVS10() async throws {
        let phone = world.phone()
        let ids = [try await phone.create("CAT"), try await phone.create("CAT")]
        await world.until("two") { world.account.puzzles.count == 2 }
        await wait()
        // A round is at its first puzzle, with another to go, when it happens.
        phone.hold()
        for id in ids { try await phone.write(id, "DOG") }
        await world.until("a call") { phone.held?.isEmpty == false }
        phone.signIn(nobody)
        phone.letGo()
        phone.puzzles.moment(.online)
        await wait()
        XCTAssertEqual(phone.held?.count, 0)
    }

    func test_hearsNothingMoreWhenTheSignOutComesWhileItsListIsBeingRead_INVS10() async throws {
        let phone = world.phone()
        phone.online = false
        _ = try await phone.create("CAT")
        await wait()
        phone.online = true
        phone.hold()
        phone.puzzles.moment(.look)
        await world.until("both lists") { phone.held?.count == 2 }
        phone.signIn(nobody)
        phone.letGo()
        await wait()
        XCTAssertEqual(phone.held?.count, 0)
        XCTAssertTrue(world.account.puzzles.isEmpty)
    }
}
