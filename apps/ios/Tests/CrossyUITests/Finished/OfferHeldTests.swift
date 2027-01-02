// When a room that was solved while this phone watched offers its people the next puzzle (PROTOCOL.md section 12d, "At
// a finish").

#if canImport(AppKit)
    import CrossyCrews
    import CrossyProtocol
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class OfferHeldTests: XCTestCase {
        private let server = CrewsStandIn()

        private func crews() async -> (CrewsModel, RoomCrew) {
            UserDefaults.standard.removePersistentDomain(forName: "OfferHeldTests")
            let crews = CrewsModel(port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "OfferHeldTests")!))
            let people = EndgameFixtures.room("five").members.enumerated().map {
                Sample.person($0.element.userId, $0.element.name, slot: $0.offset)
            }
            let crew = Sample.crew("sun", name: "Sunday crew", people)
            server.crewList = .success([crew])
            crews.account(people[0].userId, features: ["crews"])
            await crews.reload()
            return (crews, RoomCrew(brief: crew.brief, canRemovePuzzle: false))
        }

        /// The titles are the finish's own moment: nothing is offered under them, or before them.
        func test_theNextPuzzleStands_onceTheTitlesAreGiven_andFromThenOn() async {
            let rig = LiveFinishRig(hasEnding: false, crews: await crews())
            await rig.reads.open()
            for _ in 0..<10 { await rig.frame() }
            XCTAssertFalse(rig.hasOffer)
            rig.finish()
            await rig.until("the titles") { rig.hasCeremony || rig.hasOffer }
            XCTAssertFalse(rig.hasOffer, "before the titles")
            await rig.until("the titles are over, or something is offered under them") { !rig.hasCeremony || rig.hasOffer }
            XCTAssertFalse(rig.hasCeremony)
            await rig.until("offered") { rig.hasOffer }
            XCTAssertNotNil(rig.credits)
            XCTAssertTrue(rig.isFired)
            rig.close()
        }
    }
#endif
