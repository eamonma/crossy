// Pictures for a person to look at, drawn only where ASK_PICTURES names a folder.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AskPicturesTests: XCTestCase {
        private func save(_ rig: AskRoomRig, _ name: String) throws {
            guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { return }
            let png = try XCTUnwrap(rig.pixels().representation(using: .png, properties: [:]))
            try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        private var isAsked: Bool { ProcessInfo.processInfo.environment["ASK_PICTURES"] != nil }

        private let crews = [
            AskSample.crew("c", ["me", "Ivo Hartmann", "Sena Okafor", "Bea"].map { AskSample.person($0) })
        ]

        private func open(_ rig: AskRoomRig, clue: Int = 3) async {
            rig.hold(rig.clues.across[clue])
            await rig.until("the menu is up") { !rig.menu.frames.isEmpty }
            _ = await rig.settled()
        }

        func test_menu() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                for phone in [FinishedRoomRig.Phone.proMax, .se] {
                    let rig = await AskRoomRig(on: phone, ground: ground, crews: crews).settled()
                    await open(rig)
                    try save(rig, "menu-\(phone.name)-\(light)")
                }
            }
            let rig = await AskRoomRig(crews: crews).settled()
            await open(rig, clue: 4)
            try save(rig, "menu-long-clue")
            _ = rig.menu.choose(.crews, of: AskPeople(everyone: false, room: [], crews: []))
            _ = await rig.settled()
            try save(rig, "menu-crews")
        }

        func test_menuSizes() async throws {
            try XCTSkipUnless(isAsked)
            let two = AskRoomRig.roster().filter { ["me", "leon"].contains($0.userId) }
            let pair = await AskRoomRig(roster: two).settled()
            await open(pair)
            try save(pair, "menu-one-person")
            let big = await AskRoomRig(type: .accessibility2, crews: crews).settled()
            await open(big)
            try save(big, "menu-largest-text")
            let many = (0..<14).map { i in
                Participant(
                    userId: "p\(i)", displayName: ["Leon", "Mara Lindqvist", "Greg Olsen", "Ana"][i % 4], avatarUrl: nil,
                    color: IdentityRoster.wire(slot: i % 12), role: .solver, connected: i % 3 == 0)
            }
            let full = await AskRoomRig(on: .se, roster: AskRoomRig.roster().prefix(1) + many, crews: crews).settled()
            await open(full)
            try save(full, "menu-fifteen-people-se")
        }

        func test_asked() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let first = AskRoomRig().clues
                let waits = [
                    AskSample.ask(first.across[0].number, .across, by: "leon", at: 1),
                    AskSample.ask(first.across[4].number, .across, by: "greg", at: 2),
                    AskSample.ask(first.across[4].number, .across, by: "mara", at: 1),
                ]
                let rig = AskRoomRig(ground: ground, waits: waits)
                _ = await rig.settled()
                rig.selection.jump(to: GridSelection(cell: first.across[0].cells[0], isAcross: true))
                _ = await rig.settled()
                try save(rig, "mark-on-the-clue-bar-\(light)")
                rig.chrome.meltProgress = 1
                _ = await rig.settled()
                try save(rig, "marks-in-the-list-\(light)")
                rig.chrome.meltProgress = 0
                rig.store.receive(
                    .asked(
                        AskedNotice(by: "greg", clue: first.across[4].ref, askedAt: AskSample.time(9))))
                await rig.until("the line is up") { rig.asks.line.showing != nil }
                for _ in 0..<20 { await rig.until("") { true }; try await Task.sleep(for: .milliseconds(20)) }
                try save(rig, "line-asked-\(light)")
            }
        }

        func test_called() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let rig = await AskRoomRig(ground: ground).settled()
                let roster = AskRoomRig.people.filter { ["leon", "greg", "mara"].contains($0.id) }
                let away = roster.map { AskSample.member($0.id, $0.name, slot: $0.slot) }
                let clue = rig.clues.across[3]
                rig.notice.post(.roomCalled(label: clue.spokenName, clue: clue.ref, away: away))
                rig.notice.hold(true)
                _ = await rig.settled()
                try save(rig, "called-with-faces-\(light)")
                rig.notice.post(.asked(name: "Leon Fischer", label: clue.spokenName))
                try await Task.sleep(for: .milliseconds(400))
                _ = rig.pixels()
                try save(rig, "asked-line-\(light)")
            }
        }
    }
#endif
