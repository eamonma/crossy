import CrossyFloor
import XCTest

@testable import CrossyUI

/// What the phone keeps of air hockey: whose it is, for how long, and what the crew's menu has of it.
@MainActor
final class CrewHockeyTests: XCTestCase {
    private var defaults: UserDefaults!
    private var time = 1000.0

    override func setUp() async throws {
        let name = "CrewHockeyTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: name)
        addTeardownBlock { UserDefaults().removePersistentDomain(forName: name) }
    }
    private func hockey(_ userId: String = "ada") -> CrewHockey {
        let made = CrewHockey(shelf: HockeyShelf(defaults), now: { [weak self] in self?.time ?? 0 })
        made.belongs(to: userId)
        return made
    }
    private func match() -> HockeyStopped {
        HockeyStopped(kind: "sprinter", match: HockeyMatch(rink: HockeyRink(), style: .of("sprinter"), seed: 3))
    }

    func test_untilTheMalletsAreFound_theMenuHasNothing_butForSomebodyWhoListens() {
        let hockey = hockey()
        XCTAssertEqual(hockey.rows(isSpoken: false), [])
        XCTAssertEqual(hockey.rows(isSpoken: true), [.play, .turnOff])
        hockey.find()
        XCTAssertEqual(hockey.rows(isSpoken: false), [.play, .turnOff])
        XCTAssertTrue(self.hockey().hasFound, "and for good")
    }

    func test_turnedOff_theOnlyRowTurnsItOnAgain_whoeverListens() {
        let hockey = hockey()
        hockey.find()
        hockey.turn(on: false)
        for isSpoken in [false, true] { XCTAssertEqual(hockey.rows(isSpoken: isSpoken), [.turnOn]) }
        XCTAssertFalse(self.hockey().isOn)
        hockey.turn(on: true)
        XCTAssertEqual(self.hockey().rows(isSpoken: false), [.play, .turnOff], "and what was found stays found")
    }

    func test_whatOnePersonFindsOrTurnsOff_isNotAnothers() {
        let hockey = hockey("ada")
        hockey.find()
        hockey.turn(on: false)
        hockey.keep(match(), in: "crew")
        hockey.belongs(to: "ben")
        XCTAssertFalse(hockey.hasFound)
        XCTAssertTrue(hockey.isOn)
        XCTAssertNil(hockey.stopped(in: "crew"))
        hockey.belongs(to: "ada")
        XCTAssertTrue(hockey.hasFound)
        XCTAssertFalse(hockey.isOn)
        XCTAssertNotNil(hockey.stopped(in: "crew"))
    }

    func test_aMatchGoesOnForADay_andAtItsOwnTable() {
        hockey().keep(match(), in: "crew")
        time += 86_399
        XCTAssertEqual(hockey().stopped(in: "crew")?.kind, "sprinter")
        XCTAssertNil(hockey().stopped(in: "another"))
        time += 1
        XCTAssertNil(hockey().stopped(in: "crew"))
        time -= 90_000
        XCTAssertNil(hockey().stopped(in: "crew"), "nor from a time that has not come")
    }

    func test_aMatchThisBuildCannotRead_isNoMatch() {
        defaults.set(Data("{\"crewId\":\"crew\",\"at\":1000,\"match\":{}}".utf8), forKey: "hockey.match.ada")
        XCTAssertNil(hockey().stopped(in: "crew"))
    }

    func test_howEachEnded_isKept_andNotForEver() {
        let shelf = HockeyShelf(defaults)
        for k in 0..<HockeyShelf.most + 5 {
            time = Double(k)
            hockey().ended(HockeyScore(mine: 5, theirs: k % 5), against: "closer", in: "crew")
        }
        let results = shelf.results("ada")
        XCTAssertEqual(results.count, HockeyShelf.most)
        XCTAssertEqual(results.last?.endedAt, Double(HockeyShelf.most + 4))
    }

    func test_theAccountIsDeleted_andNothingIsLeft() {
        let hockey = hockey()
        hockey.find()
        hockey.turn(on: false)
        hockey.keep(match(), in: "crew")
        hockey.ended(HockeyScore(mine: 5, theirs: 1), against: nil, in: "crew")
        hockey.forget("ada")
        XCTAssertTrue(defaults.dictionaryRepresentation().keys.filter { $0.hasPrefix("hockey.") }.isEmpty)
        hockey.belongs(to: "ada")
        XCTAssertFalse(hockey.hasFound)
        XCTAssertTrue(hockey.isOn)
    }
}
