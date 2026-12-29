// The whole room with everyone round its board, a frame at a time: alone, with outlines for a crew still to
// come, and with the free colours on their way. With AROUND_PICTURES a folder, what is seen is kept there.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AroundRoomTests: XCTestCase {
        private let you = AroundRoomRig.you

        func test_aloneTheBoardStepsBack_andElevenColoursComeOutFromYou() async throws {
            let rig = AroundRoomRig(1)
            await rig.away()
            XCTAssertEqual(rig.around.here, 1)
            XCTAssertEqual(rig.around.free.count, 11, "known before the press")
            rig.around.pick(you)
            await rig.until("they are out") { rig.around.fan.way(.init(walk: 0, after: 1, side: 1)).way == 1 }
            for _ in 0..<12 { await rig.frame() }
            try rig.save("se-n1-colours")
        }

        func test_anAnswerThatIsLateBringsThemWhenItComes() async {
            let rig = AroundRoomRig(2, answers: false)
            await rig.away()
            rig.around.pick(you)
            for _ in 0..<5 { await rig.frame() }
            XCTAssertTrue(rig.around.fan.isIn)
            XCTAssertEqual(rig.around.picked, you)
            rig.line.answers = true
            await rig.until("they are on their way") { !rig.around.fan.isIn && rig.around.offers }
        }

        func test_aCrewStillToComeStandsThere_andFillsAsTheyComeIn() async throws {
            let rig = AroundRoomRig(2, crew: 5)
            await rig.away()
            XCTAssertEqual(rig.around.people.map(\.stands), [.here, .here, .toCome, .toCome, .toCome])
            XCTAssertEqual(rig.around.free.count, 7)
            let was = rig.around.people.map { rig.around.motion.walk($0.id) }
            rig.around.pick("p2")
            for _ in 0..<30 { await rig.frame() }
            try rig.save("se-n2-of-5-outline-pressed")
            rig.arrive(2)
            await rig.until("they are in") { rig.around.here == 3 }
            XCTAssertEqual(rig.around.people.map { rig.around.motion.walk($0.id) }, was)
            XCTAssertEqual(rig.around.picked, "p2")
        }

        /// Every picture asked of this change, on the smallest phone and the others.
        func test_pictures() async throws {
            guard ProcessInfo.processInfo.environment["AROUND_PICTURES"] != nil else { throw XCTSkip("not asked for") }
            for phone in [FinishedRoomRig.Phone.se, AroundRoomRig.mini, AroundRoomRig.phone15, .proMax] {
                for ground in [GridGround.studio, .observatory] {
                    for (name, here, crew, pick) in [
                        ("alone-colours", 1, nil, you), ("two-colours", 2, nil, you), ("five-colours", 5, nil, you),
                        ("two-of-five", 2, 5, nil), ("two-of-five-colours", 2, 5, you), ("three-of-twelve", 3, 12, "p3"),
                    ] as [(String, Int, Int?, String?)] {
                        try await still("\(phone.name)-\(ground.isDark ? "dark" : "light")-\(name)", here, crew, pick, phone, ground)
                    }
                }
            }
            for (name, here, crew, pick) in [("alone-colours", 1, nil, you), ("three-of-twelve", 3, 12, "p3")]
                as [(String, Int, Int?, String?)]
            {
                try await still("se-largest-\(name)", here, crew, pick, .se, .studio, type: .accessibility5)
                try await still("17-pro-max-largest-\(name)", here, crew, pick, .proMax, .studio, type: .accessibility5)
            }
            try await film(5)
            try await film(1)
        }

        private func still(
            _ name: String, _ here: Int, _ crew: Int?, _ pick: String?, _ phone: FinishedRoomRig.Phone,
            _ ground: GridGround, type: DynamicTypeSize = .large
        ) async throws {
            let rig = AroundRoomRig(here, crew: crew, on: phone, ground: ground, type: type)
            await rig.away()
            if let pick { rig.around.pick(pick) }
            for _ in 0..<70 { await rig.frame() }
            try rig.save(name)
        }

        private func film(_ here: Int) async throws {
            let rig = AroundRoomRig(here)
            await rig.away()
            for leg in ["come", "gone"] {
                rig.around.pick(you)
                let from = Date()
                for i in 0..<36 {
                    await rig.frame()
                    let at = String(format: "%04d", Int(Date().timeIntervalSince(from) * 1000))
                    if i % 4 == 0 { try rig.save("film-n\(here)-\(leg)-\(at)", scale: 1) }
                }
                for _ in 0..<40 { await rig.frame() }
            }
        }
    }
#endif
