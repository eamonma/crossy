#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    // The finished room under a finger, whole (EndgameTail, StageStepsBack): the page goes on past Finished
    // board with the board as it was, the same finger goes back into the solve, what follows is pressed
    // where it is drawn, and everyone stands round the finished board and lights what they placed on it.

    @MainActor
    final class FinishedRoomTests: XCTestCase {
        private func crews() async -> (CrewsModel, RoomCrew) {
            let server = CrewsStandIn()
            UserDefaults.standard.removePersistentDomain(forName: "FinishedRoomTests")
            let crews = CrewsModel(
                port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "FinishedRoomTests")!))
            let people = EndgameFixtures.room("five").members.enumerated().map {
                Sample.person($0.element.userId, $0.element.name, slot: $0.offset)
            }
            let crew = Sample.crew("sun", name: "Sunday crew", people)
            server.crewList = .success([crew])
            crews.account(people[0].userId, features: ["crews"])
            await crews.reload()
            return (crews, RoomCrew(brief: crew.brief, canRemovePuzzle: false))
        }

        /// The last thing to press, at the end of the page: its own height over what the page keeps clear of
        /// the bar.
        private func last(_ rig: FinishedRoomRig) -> CGFloat {
            rig.page.height - rig.phone.safe.bottom - EndgamePaperNumbers.ios.transportLift
                - EndgamePaperNumbers.ios.transport - EndgamePaperPage.footFade - 22
        }

        func test_pastTheLastRowTheBoardStaysFinished_andTheSameFingerGoesBackIntoTheSolve() async throws {
            let (crews, crew) = await crews()
            let rig = await FinishedRoomRig(crews: crews, crew: crew).settled()
            let board = try rig.shot(of: rig.board)
            let page = try rig.shot(of: rig.page)

            await rig.drag(by: -110)
            let down = try rig.shot(of: rig.page)
            XCTAssertNotEqual(down, page, "the page went up")
            let after = try rig.shot(of: rig.board)
            XCTAssertEqual(after, board, "and the board is the finished one, square for square")

            await rig.drag(by: 190)
            let back = try rig.shot(of: rig.board)
            XCTAssertNotEqual(back, board, "the same finger, further up, is in the solve")

            await rig.drag(by: -190)
            let home = try rig.shot(of: rig.board)
            XCTAssertEqual(home, board)
        }

        func test_theNextPuzzleIsPressedWhereItIsDrawn() async throws {
            let (crews, crew) = await crews()
            let rig = await FinishedRoomRig(crews: crews, crew: crew).settled()
            await rig.drag(by: -200)
            XCTAssertEqual(rig.chosen, [])
            await rig.press(120, last(rig))
            XCTAssertEqual(rig.chosen.map(\.crewId), ["sun"])
        }

        /// The row over the next puzzle's. Its words are no press: whoever in the crew was not there will see who
        /// solved what.
        func test_thePuzzleIsAddedByItsButtonAlone_whereTheButtonIsDrawn() async throws {
            let server = CrewsStandIn()
            UserDefaults.standard.removePersistentDomain(forName: "FinishedRoomTests")
            let crews = CrewsModel(
                port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "FinishedRoomTests")!))
            let people = EndgameFixtures.room("five").members.enumerated().map {
                Sample.person($0.element.userId, $0.element.name, slot: $0.offset)
            }
            let crew = Sample.crew("sun", name: "Sunday crew", people)
            server.crewList = .success([crew])
            server.made = .success(crew)
            server.puzzleIn = .crew(RoomCrew(brief: crew.brief, canRemovePuzzle: true))
            crews.account(people[0].userId, features: ["crews"])
            await crews.reload()

            let rig = await FinishedRoomRig(crews: crews).settled()
            await rig.drag(by: -900)
            // A button over the next puzzle's button, its question and the space between the rows.
            let button = last(rig) - 100
            await rig.press(120, button - 44)
            XCTAssertEqual(server.calls("add"), [], "the question")
            await rig.press(330, button)
            XCTAssertEqual(server.calls("add"), [], "beside the button")
            await rig.press(120, button)
            XCTAssertEqual(server.calls("add"), ["add sun "])
            XCTAssertEqual(rig.chosen, [])
            await rig.press(100, button)
            await rig.rest()
            XCTAssertEqual(server.calls("takeOut"), ["takeOut g sun"], "Undo, where the button was")
        }

        /// The bar's own glass, and the page under it to the screen's edge.
        private func bar(_ rig: FinishedRoomRig) -> (glass: CGRect, under: CGRect) {
            let n = EndgamePaperNumbers.ios
            let foot = rig.page.maxY - rig.phone.safe.bottom - n.transportLift
            return (
                CGRect(x: 0, y: foot - n.transport, width: rig.page.width, height: n.transport),
                CGRect(x: 0, y: foot, width: rig.page.width, height: rig.page.maxY - foot)
            )
        }

        /// Words behind the glass would show through it, and move as the page does.
        func test_nothingOfThePageIsSeenBehindTheBarOrUnderIt_whereverThePageStands() async throws {
            let (crews, crew) = await crews()
            for phone in [FinishedRoomRig.Phone.proMax, .se] {
                let rig = await FinishedRoomRig(on: phone, crews: crews, crew: crew).settled()
                let (glass, under) = bar(rig)
                let atRest = (try rig.shot(of: glass), try rig.shot(of: under))
                for dy in [-37, -60, 230] as [CGFloat] {
                    await rig.drag(by: dy)
                    let now = (try rig.shot(of: glass), try rig.shot(of: under))
                    XCTAssertEqual(now.0, atRest.0, "\(phone.name): behind the bar, after \(dy)")
                    XCTAssertEqual(now.1, atRest.1, "\(phone.name): under the bar, after \(dy)")
                }
            }
        }

        /// At rest on the largest phone the last thing to press lies past the bar.
        func test_aPressBehindTheBarOrUnderItIsNotTheRowsThatLieThere() async throws {
            let (crews, crew) = await crews()
            let rig = await FinishedRoomRig(crews: crews, crew: crew).settled()
            let page = try rig.shot(of: rig.page)
            let glass = bar(rig).glass.minY - rig.page.minY
            for y in stride(from: glass - 6, through: rig.page.height - 2, by: 9) { await rig.press(120, y) }
            XCTAssertEqual(rig.chosen, [])
            let after = try rig.shot(of: rig.page)
            XCTAssertEqual(after, page)
        }

        /// Everyone, and back: the same page as before.
        func test_theWayBackFromEveryoneIsAtTheEndOfThem_andPutsThePageBack() async throws {
            let rig = await FinishedRoomRig().settled()
            let words = CGRect(x: 70, y: rig.page.minY + 60, width: 340, height: 220)
            await rig.press(100, 268)
            let open = try rig.shot(of: words)
            await rig.drag(by: -400)
            await rig.press(100, bar(rig).glass.minY - rig.page.minY - EndgamePaperPage.footFade - 11)
            let closed = try rig.shot(of: words)
            XCTAssertNotEqual(closed, open)
            await rig.drag(by: 30)
            let again = await FinishedRoomRig().settled()
            let first = try again.shot(of: words)
            let home = try rig.shot(of: words)
            XCTAssertEqual(home, first)
        }

        func test_aPersonsPartLightsTheirSquares_andAgainPutsTheBoardBack() async throws {
            let rig = await FinishedRoomRig().settled()
            let board = try rig.shot(of: rig.board)
            await rig.press(100, 168)
            let lit = try rig.shot(of: rig.board)
            XCTAssertNotEqual(lit, board)
            await rig.press(100, 168)
            let back = try rig.shot(of: rig.board)
            XCTAssertEqual(back, board)
        }

        /// The line about whoever is pressed comes under them as somebody else's goes from over them.
        func test_aPressedRowIsStillUnderTheFingerAfterwards() async throws {
            let (crews, crew) = await crews()
            let rig = await FinishedRoomRig(crews: crews, crew: crew).settled()
            await rig.press(100, 228)
            // The second of them, in ink before it is pressed and in ink after.
            let words = CGRect(x: 72, y: 743, width: 200, height: 20)
            let before = try rig.shot(of: words)
            let board = try rig.shot(of: rig.board)
            await rig.press(100, words.midY - rig.page.minY)
            let after = try rig.shot(of: words)
            let lit = try rig.shot(of: rig.board)
            XCTAssertNotEqual(lit, board)
            XCTAssertEqual(after, before)
        }

        func test_everyoneStandsRoundTheFinishedBoard_andAChairLightsWhatTheyPlaced() async throws {
            // Under Reduce Motion the page is a list, and the board fades out and in at its other size.
            for isStill in [false, true] { try await everyoneStandsRound(isStill: isStill) }
        }

        private func everyoneStandsRound(isStill: Bool) async throws {
            let rig = await FinishedRoomRig(isStill: isStill).settled()
            XCTAssertFalse(rig.around.isShown, "a finished room never opens stepped back")
            let board = try rig.shot(of: rig.board)
            rig.around.toggle()
            await rig.rest()
            XCTAssertTrue(rig.around.motion.isAway)
            let small = try rig.shot(of: rig.board)

            let ivo = rig.fixture.members[1].userId
            let chair = try XCTUnwrap(rig.chair(ivo))
            await rig.press(round: chair)
            XCTAssertEqual(rig.around.picked, ivo)
            let lit = try rig.shot(of: rig.board)
            XCTAssertNotEqual(lit, small)
            await rig.press(round: chair)
            XCTAssertNil(rig.around.picked)
            let dark = try rig.shot(of: rig.board)
            XCTAssertEqual(dark, small, "the board as it was")

            await rig.press(round: chair)
            await rig.press(round: CGPoint(x: rig.board.midX, y: rig.board.midY))
            await rig.rest()
            XCTAssertFalse(rig.around.isShown)
            let back = try rig.shot(of: rig.board)
            XCTAssertEqual(back, board, "back at its size with nobody lit")
        }

        func test_goingBackIntoTheSolveBringsTheBoardBack() async throws {
            let rig = await FinishedRoomRig().settled()
            rig.around.toggle()
            await rig.rest()
            await rig.drag(by: 190)
            await rig.rest()
            XCTAssertFalse(rig.around.isShown, "a board at another moment is not the finished one")
        }
    }
#endif
