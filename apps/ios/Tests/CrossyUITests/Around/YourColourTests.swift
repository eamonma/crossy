import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Your colour, once your own place is pressed (PROTOCOL.md section 12g):
// apps/web/src/around/useYourColour.test.tsx.

/// The two routes, answering in turn.
@MainActor
private final class Server {
    var asks: [RoomColour?] = []
    var answers: [RoomColourChange] = []
    var sent: [Int] = []
    var asked = 0

    func ask() -> RoomColour? {
        asked += 1
        return asks.isEmpty ? nil : asks.removeFirst()
    }

    func change(_ slot: Int) -> RoomColourChange {
        sent.append(slot)
        return answers.isEmpty ? .failed : answers.removeFirst()
    }
}

@MainActor
final class YourColourTests: XCTestCase {
    private var slot = 3
    private let server = Server()

    private func crew(_ people: Int) -> CrewBrief {
        CrewBrief(
            crewId: "c", name: "Tuesday crew",
            people: (0..<people).map {
                CrewPerson(userId: "u\($0)", name: "P\($0)", avatarUrl: nil, slot: $0, joinedAt: nil, asked: true)
            })
    }

    private func model(crew: CrewBrief? = nil) -> YourColour {
        let model = YourColour()
        let server = server
        model.port = RoomColours(
            crew: crew, ask: { await server.ask() }, change: { await server.change($0) })
        return model
    }

    private func said(_ model: YourColour) -> String { model.says(slot: slot, you: "me") }

    private func take(_ model: YourColour, _ next: Int) async {
        await model.take(next, from: slot) { [self] in slot = $0 }
    }

    func test_asksWhatIsFree_andSaysYourColour() async {
        server.asks = [RoomColour(slot: 3, free: [2, 9])]
        let m = model()
        XCTAssertEqual(server.asked, 0)
        await m.open()
        XCTAssertEqual(m.free.sorted(), [2, 9])
        XCTAssertEqual(said(m), "Pink")
        m.close()
        XCTAssertEqual(m.free, [])
    }

    /// What is free is asked as the board steps back, and a press asks again only where nobody could say.
    func test_aPressFindsTheAnswerThere_andAsksAgainWhereThereWasNone() async {
        let m = model()
        await m.open()
        XCTAssertEqual(m.free, [])
        server.asks = [RoomColour(slot: 3, free: [2, 9])]
        await m.press()
        XCTAssertEqual(m.free.sorted(), [2, 9])
        let asked = server.asked
        await m.press()
        XCTAssertEqual(server.asked, asked)
        // Nor does an answer that fails take away what was free a moment ago.
        await m.open()
        XCTAssertEqual(m.free.sorted(), [2, 9])
    }

    func test_itChangesAtOnce_andTheOldColourStandsWhereTheNewOneStood() async {
        server.asks = [RoomColour(slot: 3, free: [2, 9])]
        let m = model()
        await m.open()
        let stood = m.free
        server.answers = [.changed(RoomColour(slot: 9, free: [2, 3]))]
        await take(m, 9)
        XCTAssertEqual(slot, 9)
        XCTAssertEqual(server.sent, [9])
        XCTAssertEqual(m.free, stood.map { $0 == 9 ? 3 : $0 })
        XCTAssertEqual(said(m), "Sky blue")
        XCTAssertEqual(m.heard, "Your colour is sky blue")
    }

    func test_itGoesBackWhenSomebodyHasIt_saysSo_andShowsWhatIsFreeFromThatAnswer() async {
        server.asks = [RoomColour(slot: 3, free: [2, 9])]
        let m = model()
        await m.open()
        server.answers = [.taken(RoomColour(slot: 3, free: [2]))]
        await take(m, 9)
        XCTAssertEqual(slot, 3)
        XCTAssertEqual(said(m), "Somebody else has sky blue now")
        XCTAssertEqual(m.free, [2])
        XCTAssertEqual(server.asked, 1, "its own answer is enough")
    }

    func test_itGoesBackWhenNobodyHeard_andSaysToTryAgain() async {
        server.asks = [RoomColour(slot: 3, free: [2, 9]), RoomColour(slot: 3, free: [2, 9])]
        let m = model()
        await m.open()
        await take(m, 9)
        XCTAssertEqual(slot, 3)
        XCTAssertEqual(said(m), "Your colour did not change. Try again.")
        XCTAssertEqual(m.free.sorted(), [2, 9])
    }

    func test_aChangeIsTheCrewsToo_andAFullRoomSaysWhyNothingIsOffered() async {
        server.asks = [RoomColour(slot: 3, free: [2])]
        let m = model(crew: crew(4))
        await m.open()
        XCTAssertEqual(said(m), "Pink, in Tuesday crew too")

        server.asks = [RoomColour(slot: 3, free: [])]
        let full = model(crew: crew(12))
        await full.open()
        XCTAssertEqual(said(full), "Every colour is taken until somebody leaves Tuesday crew")

        server.asks = [RoomColour(slot: 3, free: [])]
        let byLink = model()
        await byLink.open()
        XCTAssertEqual(said(byLink), "Every colour is taken")
    }

    func test_aServerFromBeforeOffersNothing_andTheColourIsSaidAlone() async {
        server.asks = [nil]
        let m = model()
        await m.open()
        XCTAssertEqual(m.free, [])
        XCTAssertEqual(said(m), "Pink")
        let none = YourColour()
        await none.open()
        XCTAssertEqual(none.says(slot: 3, you: "me"), "Pink")
    }

    func test_everyColourHasItsNames() {
        XCTAssertEqual(
            (0..<12).map(ColourWords.name),
            [
                "violet", "orange", "teal", "pink", "gold", "blue", "green", "brown", "plum", "sky blue", "red",
                "slate",
            ])
        XCTAssertEqual(ColourWords.title(9), "Sky blue")
        for slot in 0..<12 {
            XCTAssertEqual(IdentityRoster.slot(forWireColor: RoomColour.wire(slot)), slot)
        }
    }
}
