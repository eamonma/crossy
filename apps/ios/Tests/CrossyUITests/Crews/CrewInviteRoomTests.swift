// Inviting a crew, in a room as the app draws it: what the room tells the model of itself. And pictures for a
// person to look at, drawn only where CREW_INVITE_PICTURES names a folder.

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyCrews
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class CrewInviteRoomTests: XCTestCase {
        private let server = CrewsStandIn()
        private var crews: CrewsModel!
        private var rig: AskRoomRig!
        private var model: CrewInviteModel!

        override func tearDown() async throws { crews?.forget() }

        private static func seat(_ id: String) -> CrewPerson {
            let one = AskRoomRig.people.first { $0.id == id }!
            return Sample.person(id, one.name, slot: one.slot)
        }
        private static let priya = Sample.person("priya", "Priya Raman", slot: 9)
        private static let sun = Sample.crew("sun", name: "Sunday crew", [seat("me"), seat("leon"), priya])
        private static let film = Sample.crew("film", name: nil, [seat("me"), seat("mara"), priya])
        private static let lunch = Sample.crew("lunch", name: "Lunch minis", [seat("me"), priya])
        private static let long = Sample.crew(
            "long", name: "The Thursday Night Crossword Association", [seat("me"), seat("ana"), priya])
        private static let office = Sample.crew("office", name: "Office", [seat("leon"), priya])

        private func open(
            _ list: [Crew], on phone: AskRoomRig.Phone = .proMax, ground: GridGround = .studio,
            type: DynamicTypeSize = .large, stands: @escaping (Double) -> Duration = { _ in .seconds(600) }
        ) async {
            server.crewList = .success(list)
            UserDefaults.standard.removePersistentDomain(forName: "CrewInviteRoomTests")
            crews = CrewsModel(
                port: server, stands: stands, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewInviteRoomTests")!))
            crews.inFront(true)
            crews.account("me", features: ["crews"])
            await crews.reload()
            model = CrewInviteModel(gameId: "g")
            let finish = CrewFinishRoom(
                crews: crews, gameId: "g", title: "Tuesday Mini", room: CrewRoom(isOver: false), onNext: { _ in },
                onCrew: { _ in })
            rig = AskRoomRig(on: phone, ground: ground, type: type, finish: finish, invite: model)
            model.stand(in: rig.notice)
            _ = await rig.settled()
        }

        private var place: RoomToInviteTo {
            CrewFinishRoom(
                crews: crews, gameId: "g", title: "Tuesday Mini", room: CrewRoom(isOver: false), onNext: { _ in },
                onCrew: { _ in }
            ).inviting(rig.store, rig.puzzle)
        }
        private func has(_ crew: Crew) -> PuzzleIn { .crew(RoomCrew(brief: crew.brief, canRemovePuzzle: true)) }

        private var shown: PlaceMessage? { rig.notice.places.heading(inRoom: "rig")?.said }

        // MARK: What the room says

        func test_theRoomsOwnPeople_sayWhichCrewsAreOffered() async {
            await open([Self.sun, Self.office])
            XCTAssertEqual(place.puzzle, "Tuesday Mini")
            XCTAssertFalse(place.isOver)
            XCTAssertEqual(model.menu(in: place)?.rows.map(\.act), [.invite("sun")])
        }

        func test_thePuzzleSolvedInTheRoom_dropsAPressNobodyHasHeard() async {
            await open([Self.sun])
            model.act(.invite("sun"), in: place)
            XCTAssertNotNil(shown)
            let was = rig.last!
            rig.store.receive(
                .welcome(
                    WelcomeMessage(
                        protocolVersion: 1, selfIdentity: was.selfIdentity,
                        board: Board(
                            seq: 1, status: .completed, firstFillAt: was.board.firstFillAt,
                            completedAt: "2026-12-27T19:30:00Z", abandonedAt: nil, cells: was.board.cells,
                            participants: was.board.participants, cursors: [], recentCommandIds: [], stats: nil))))
            await rig.until("the press is dropped") { shown == nil }
            XCTAssertNil(model.menu(in: place))
            XCTAssertEqual(server.calls("invite"), [])
        }

        func test_outOfTheRoom_theServerHearsAtOnce() async {
            server.invited = .success(has(Self.sun))
            await open([Self.sun])
            model.act(.invite("sun"), in: place)
            rig.leave()
            await rig.until("the server hears") { !server.calls("invite").isEmpty }
            await rig.until("it is said in the heading of the page they are on") {
                crews.said()?.text == Copy.crews.invite.invited(crew: "Sunday crew")
            }
        }

        // MARK: Pictures

        private var folder: URL? {
            ProcessInfo.processInfo.environment["CREW_INVITE_PICTURES"].map { URL(fileURLWithPath: $0) }
        }

        private func save(_ image: NSBitmapImageRep, _ name: String) throws {
            guard let folder else { return }
            try XCTUnwrap(image.representation(using: .png, properties: [:]))
                .write(to: folder.appendingPathComponent("\(name).png"))
        }

        private func room(_ name: String) async throws {
            try await Task.sleep(for: .milliseconds(500))
            _ = await rig.settled()
            try save(rig.pixels(), name)
        }

        /// The menu is the system's, which the Mac does not draw as a phone does. This is a drawing of it by hand
        /// over the room, with the rows the app gives the system.
        private func menu(_ name: String, _ phone: AskRoomRig.Phone, _ ground: GridGround, _ type: DynamicTypeSize)
            async throws
        {
            try await Task.sleep(for: .milliseconds(300))
            _ = await rig.settled()
            let back = NSImage(size: phone.size)
            back.addRepresentation(rig.pixels())
            let view = ZStack(alignment: .topTrailing) {
                Image(nsImage: back).resizable()
                Color.black.opacity(ground.isDark ? 0.25 : 0.08)
                MenuDrawing(menu: model.menu(in: place), type: type)
                    .frame(maxHeight: phone.size.height - phone.safe.top + 20, alignment: .top)
                    .clipped()
                    .padding(.top, phone.safe.top - 44).padding(.trailing, 16)
            }
            .frame(width: phone.size.width, height: phone.size.height)
            .environment(\.dynamicTypeSize, type)
            .environment(\.colorScheme, ground.isDark ? .dark : .light)
            try save(picture(of: view, phone.size, ground), name)
        }

        private func picture(of view: some View, _ size: CGSize, _ ground: GridGround) -> NSBitmapImageRep {
            let host = NSHostingView(rootView: view)
            host.frame = CGRect(origin: .zero, size: size)
            let window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: ground.isDark ? .darkAqua : .aqua)
            window.contentView = host
            host.layoutSubtreeIfNeeded()
            let image = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width * 2), pixelsHigh: Int(size.height * 2),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                bytesPerRow: 0, bitsPerPixel: 0)!
            image.size = size
            host.cacheDisplay(in: host.bounds, to: image)
            return image
        }

        private static let looks: [(AskRoomRig.Phone, GridGround, String)] = [
            (.proMax, .studio, "tall-light"), (.proMax, .observatory, "tall-dark"), (.se, .studio, "small-light"),
            (.se, .observatory, "small-dark"),
        ]

        /// The five things an invitation comes to, in the clue bar.
        func test_pictures_ofTheMessages() async throws {
            try XCTSkipUnless(folder != nil)
            for (phone, ground, look) in Self.looks {
                func press(_ name: String, _ answer: CrewsAnswer<PuzzleIn>, _ list: [Crew] = [Self.sun]) async throws {
                    await open(list, on: phone, ground: ground)
                    server.invited = answer
                    model.act(.invite(list[0].crewId), in: place)
                    if name == "inviting" { return try await room("invite-1-inviting-\(look)") }
                    if name == "undone" {
                        rig.notice.places.pressUndo(.inviting("rig"))
                    } else {
                        await model.sendNow()?.value
                    }
                    try await room("invite-\(name == "undone" ? "3-undone" : name)-\(look)")
                }
                try await press("inviting", .success(has(Self.sun)))
                try await press("2-invited", .success(has(Self.sun)))
                try await press("undone", .success(has(Self.sun)))
                try await press("4-failed", .failure(CrewsFailure(.unknown)))
                try await press("5-first", .success(has(Self.film)), [Self.sun, Self.film])
            }
            for (phone, ground, look) in Self.looks {
                await open([Self.sun, Self.long], on: phone, ground: ground, type: .accessibility5)
                server.invited = .success(has(Self.long))
                model.act(.invite("sun"), in: place)
                await model.sendNow()?.value
                try await room("invite-6-first-long-name-largest-text-\(look)")
            }
        }

        func test_pictures_ofTheRoom() async throws {
            try XCTSkipUnless(folder != nil)
            for (phone, ground, look) in Self.looks {
                for (size, type) in [("", DynamicTypeSize.large), ("-largest-text", .accessibility5)] {
                    let end = "\(size)-\(look)"
                    await open([Self.sun, Self.film, Self.lunch], on: phone, ground: ground, type: type)
                    try await menu("02-three-crews\(end)", phone, ground, type)
                    await open([Self.long], on: phone, ground: ground, type: type)
                    try await menu("03-long-name\(end)", phone, ground, type)
                    model.act(.invite("long"), in: place)
                    try await room("04-long-name-pressed\(end)")
                    await open([Self.office], on: phone, ground: ground, type: type)
                    try await menu("00-no-crew\(end)", phone, ground, type)

                    await open([Self.sun], on: phone, ground: ground, type: type)
                    try await menu("01-one-crew\(end)", phone, ground, type)
                    model.act(.invite("sun"), in: place)
                    try await room("05-pressed\(end)")
                    try await menu("06-pressed-menu\(end)", phone, ground, type)
                    rig.notice.places.pressUndo(.inviting("rig"))
                    try await room("07-undone\(end)")
                    server.invited = .failure(CrewsFailure(.unknown))
                    model.act(.invite("sun"), in: place)
                    await model.sendNow()?.value
                    try await room("08-failed\(end)")
                    server.invited = .success(has(Self.sun))
                    let gate = Gate()
                    server.beforeInvited = { while !gate.isOpen { await Task.yield() } }
                    model.act(.invite("sun"), in: place)
                    let sent = model.sendNow()
                    try await room("09-sending\(end)")
                    gate.isOpen = true
                    await sent?.value
                    server.beforeInvited = {}
                    try await room("10-invited\(end)")
                    try await menu("11-invited-menu\(end)", phone, ground, type)
                }
            }
        }

        func test_pictures_ofTheCard() async throws {
            try XCTSkipUnless(folder != nil)
            server.crewList = .success([])
            crews = CrewsModel(port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewInviteRoomTests")!))
            crews.account("priya", features: ["crews"])
            let parts: [FilledPart?] = [nil] + FilledPart.allCases
            for (phone, ground, look) in Self.looks {
                for (size, type) in [("", DynamicTypeSize.large), ("-largest-text", .accessibility5)] {
                    let steps = size.isEmpty ? parts : [.threeQuarters]
                    let page = VStack(spacing: 16) {
                        ForEach(steps, id: \.self) { part in
                            CrewInvitationBubble(
                                row: .waiting(Sample.waiting(Sample.puzzle("p", here: ["maya"], filled: part))),
                                crews: self.crews)
                        }
                    }
                    .padding(16)
                    .frame(width: phone.size.width)
                    .background(Color(rgb: ground.tokens.canvas))
                    .environment(\.dynamicTypeSize, type)
                    .environment(\.colorScheme, ground.isDark ? .dark : .light)
                    let height = NSHostingController(rootView: page).sizeThatFits(
                        in: CGSize(width: phone.size.width, height: 20_000)
                    ).height
                    try save(
                        picture(of: page, CGSize(width: phone.size.width, height: height), ground),
                        "12-the-card\(size)-\(look)")
                }
            }
        }
    }

    /// A phone's menu, drawn by hand, with a phone's sizes.
    private struct MenuDrawing: View {
        let menu: CrewInviteMenu?
        let type: DynamicTypeSize

        private var isLargest: Bool { type == .accessibility5 }
        private var body17: Font { .system(size: isLargest ? 53 : 17) }
        private var small13: Font { .system(size: isLargest ? 44 : 13) }

        var body: some View {
            VStack(alignment: .leading, spacing: 0) {
                header("HKXKHXNK")
                ForEach(ShareMenuList.rows, id: \.self) { one in
                    row(ShareMenuList.title(one), nil, ShareMenuList.symbol(one), true)
                }
                if let menu {
                    line
                    if let said = menu.header { header(said) }
                    ForEach(menu.rows) { row($0.title, $0.line, $0.symbol, $0.act != nil) }
                }
                line
                row(Copy.remote.tv.show, nil, "tv", true)
            }
            .padding(.vertical, 10)
            .frame(width: isLargest ? 343 : 260)
            .background(.background, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
            .shadow(color: .black.opacity(0.2), radius: 24, y: 8)
        }

        private var line: some View { Divider().padding(.horizontal, 20).padding(.vertical, 8) }

        private func header(_ text: String) -> some View {
            Text(verbatim: text).font(small13).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 24).padding(.vertical, 6)
        }

        private func row(_ title: String, _ under: String?, _ symbol: String?, _ isOn: Bool) -> some View {
            HStack(spacing: 14) {
                Group { if let symbol { Image(systemName: symbol).font(body17) } }.frame(width: isLargest ? 96 : 26)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: title).font(body17)
                    if let under { Text(verbatim: under).font(small13).foregroundStyle(.secondary) }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .opacity(isOn ? 1 : 0.4)
            .padding(.horizontal, 20).padding(.vertical, 10)
        }
    }
#endif
