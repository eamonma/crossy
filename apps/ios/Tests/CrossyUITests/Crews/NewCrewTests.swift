import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// A new crew is made once there is something in it to keep: a name, its link, or a puzzle
// (design/crews/ARCHITECTURE.md section 8). The twin of the web's keeping.test.tsx. The puzzle Slop makes
// for one is SlopModelsTests'.

@MainActor
final class NewCrewTests: XCTestCase {
    private let server = CrewsStandIn()
    private let link = "https://crossy.party/crew/a"
    private let made = Sample.crew("made", name: nil, [Sample.maya])
    private var open: [CrewsModel] = []

    override func tearDown() async throws { for crews in open { crews.forget() } }

    private var madePage: CrewsAnswer<CrewPage> {
        .success(CrewPage(crew: made, link: CrewLink(address: link), games: [], nextBefore: nil))
    }

    private func crews(_ known: Crew...) async -> CrewsModel {
        server.crewList = .success(known)
        server.made = .success(made)
        server.page = madePage
        UserDefaults.standard.removePersistentDomain(forName: "NewCrewTests")
        let crews = CrewsModel(port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "NewCrewTests")!))
        open.append(crews)
        crews.account("maya", features: ["crews"], name: "Maya Lindqvist", avatarUrl: "a.png")
        await settle()
        return crews
    }

    private func settle() async { for _ in 0..<200 { await Task.yield() } }
    private func page(_ crews: CrewsModel) -> CrewPageModel { CrewPageModel(crewId: NewCrew.id, crews: crews) }
    private var sent: [String] {
        server.calls.filter { call in !["crews", "crew ", "invitations"].contains { call.hasPrefix($0) } }
    }

    func test_aNewCrew_isAPageWithTheReaderAlone_andGoingBackLeavesNothingAnywhere() async throws {
        let crews = await crews()
        var went: [CrewDestination] = []
        crews.onGo = { to, _ in went.append(to) }
        crews.newCrew()
        XCTAssertEqual(went, [.crew(crewId: NewCrew.id)])
        let page = page(crews)
        await page.reload()
        XCTAssertEqual(page.load, .ready)
        XCTAssertEqual(page.name, Copy.crews.new)
        XCTAssertEqual(page.crew?.people.count, 1)
        let you = try XCTUnwrap(page.crew?.people.first)
        XCTAssertEqual([you.userId, you.name, you.avatarUrl], ["maya", "Maya Lindqvist", "a.png"])
        XCTAssertFalse(page.isMade)
        XCTAssertEqual(sent, [])
        XCTAssertEqual(server.calls("crew "), [])
        XCTAssertEqual(crews.known, [])
    }

    func test_askingForTheLink_makesTheCrewOnce_andThePageIsThatCrewsFromThenOn() async {
        let crews = await crews()
        let page = page(crews)
        async let one = page.linkToShare()
        async let two = page.linkToShare()
        let asked = await [one, two]
        XCTAssertEqual(asked, [link, link])
        let again = await page.linkToShare()
        XCTAssertEqual(again, link)
        XCTAssertEqual(sent, ["make alone"])
        XCTAssertTrue(page.isMade)
        XCTAssertEqual(page.crewId, "made")
        // Going back to the page New crew opened finds the crew it became.
        XCTAssertEqual(self.page(crews).crewId, "made")
        // And another New crew is another.
        crews.newCrew()
        XCTAssertFalse(self.page(crews).isMade)
    }

    func test_aSavedName_makesTheCrewUnderThatName_andNoNameKeepsNothing() async {
        let page = page(await crews())
        await page.rename("  ")
        XCTAssertEqual(sent, [])
        await page.rename(" Book club ")
        XCTAssertEqual(sent, ["make Book club"])
        XCTAssertTrue(page.isMade)
    }

    func test_aNameSavedWhileTheLinkWasOnItsWay_isGivenToTheSameCrew() async {
        let crews = await crews()
        let page = page(crews)
        let share = Task { await page.linkToShare() }
        await Task.yield()
        _ = await crews.keepNewCrew(named: "Book club")
        _ = await share.value
        XCTAssertEqual(sent, ["make alone", "name Book club"])
    }

    func test_whyThereIsNoCrew_isSaid_andAnotherPressCanMakeOne() async {
        let page = page(await crews())
        server.made = .failure(CrewsFailure(.code(.crewLimit)))
        let none = await page.linkToShare()
        XCTAssertNil(none)
        XCTAssertEqual(page.crews.message?.text, Copy.crews.error.limit)
        XCTAssertFalse(page.isMade)
        XCTAssertFalse(page.isBusy)
        server.made = .success(made)
        let some = await page.linkToShare()
        XCTAssertEqual(some, link)
        XCTAssertNil(page.crews.message?.text)
    }

    func test_aLinkThatCouldNotBeRead_isSaid_andTheNextPressAsksForItAgain() async {
        let page = page(await crews())
        server.page = .failure(CrewsFailure(.offline))
        let none = await page.linkToShare()
        XCTAssertNil(none)
        XCTAssertEqual(page.crews.message?.text, Copy.common.errors.network)
        // The crew is there all the same.
        XCTAssertTrue(page.isMade)
        server.page = madePage
        let some = await page.linkToShare()
        XCTAssertEqual(some, link)
        XCTAssertEqual(sent, ["make alone"])
    }

    func test_whoeverGoesBackBeforeTheServerHasAnswered_findsTheCrewOnRooms() async {
        let crews = await crews()
        server.beforeMade = { for _ in 0..<50 { await Task.yield() } }
        let page = page(crews)
        let press = Task { await page.linkToShare() }
        for _ in 0..<5 { await Task.yield() }
        // The page has gone, and its press with it.
        press.cancel()
        server.crewList = .success([made])
        _ = await press.value
        await settle()
        XCTAssertEqual(crews.known.map(\.crewId), ["made"])
    }

    // MARK: With a puzzle

    func test_aGameStartedWithTheNewCrew_makesTheCrew_andASecondTryIsForTheSameOne() async throws {
        let crews = await crews(Sample.crew("a"))
        let next = NextGame(crewId: NewCrew.id)
        let game = NewGameModel(puzzleId: "p", crews: crews, next: next)
        XCTAssertEqual(game.choices.map(\.whom), [.crew(NewCrew.id), .crew("a")])
        XCTAssertEqual(game.choices.first?.title, Copy.crews.new)
        XCTAssertNil(game.line)
        XCTAssertEqual(sent, [])
        server.started = .failure(CrewsFailure(.offline))
        var room = await game.start(with: .crew(NewCrew.id))
        XCTAssertNil(room)
        XCTAssertEqual(game.problem, Copy.common.errors.network)
        XCTAssertEqual(sent, ["make alone", "start p made"])
        server.started = .success("game")
        XCTAssertEqual(game.choices.first?.whom, .crew("made"))
        room = await game.start(with: .crew("made"))
        XCTAssertEqual(room, "game")
        XCTAssertEqual(sent, ["make alone", "start p made", "start p made"])
    }

    /// Their first crew: there is somebody to choose, though no crew of theirs is on the server yet.
    func test_somebodyInNoCrew_choosesTheNewOne() async {
        let crews = await crews()
        XCTAssertTrue(crews.hasChoice(for: NextGame(crewId: NewCrew.id)))
        XCTAssertFalse(crews.hasChoice(for: nil))
    }

    func test_noCrew_noGame_andWhy() async {
        let crews = await crews()
        server.made = .failure(CrewsFailure(.notOpen))
        let game = NewGameModel(puzzleId: "p", crews: crews, next: NextGame(crewId: NewCrew.id))
        let room = await game.start(with: .crew(NewCrew.id))
        XCTAssertNil(room)
        XCTAssertEqual(game.problem, Copy.crews.error.notYet)
        XCTAssertNil(game.starting)
        XCTAssertEqual(sent, ["make alone"])
    }

    func test_nothingOfANewCrew_isLeftForWhoeverSignsInNext() async {
        let crews = await crews()
        _ = await page(crews).linkToShare()
        crews.forget()
        crews.account("theo", features: ["crews"], name: "Theo")
        XCTAssertFalse(page(crews).isMade)
        XCTAssertEqual(page(crews).crew?.people.map(\.userId), ["theo"])
    }
}
