// A finished room as the app draws it, whole, in a window of a phone's size: the real
// SolveScreen over the synthetic rooms, its two reads answering as a server's would. No network and no app.

#if canImport(AppKit)
    import AppKit
    import CrossyCrews
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FinishedRoomRig {
        struct Phone {
            let name: String
            let size: CGSize
            let safe: SolveSafeArea

            static let proMax = Phone(
                name: "17-pro-max", size: CGSize(width: 440, height: 956), safe: SolveSafeArea(top: 106, bottom: 34))
            static let se = Phone(
                name: "se", size: CGSize(width: 375, height: 667), safe: SolveSafeArea(top: 64, bottom: 0))
        }

        let phone: Phone
        let fixture: EndgameFixture
        let around = AroundModel()
        private let chrome = RoomChromeModel()
        let layout: SolveLayout
        /// Where the timeline's last row sent somebody.
        private(set) var chosen: [NextGame] = []
        private let window: NSWindow
        private let host: NSView

        init(
            _ key: String = "five", on phone: Phone = .proMax, ground: GridGround = .studio, crews: CrewsModel? = nil,
            crew: CrewBrief? = nil, stands: Int = .max, type: DynamicTypeSize = .large, isLater: Bool = false
        ) {
            self.phone = phone
            let fixture = EndgameFixtures.room(key)
            self.fixture = fixture
            layout = SolveLayout.make(screen: phone.size, safeArea: phone.safe, textSize: SlotTextSize(type))
            let store = GameStore()
            store.receive(.welcome(Self.welcome(fixture, here: stands)))
            var send: (NextGame) -> Void = { _ in }
            let finish = crews.map {
                CrewFinishRoom(crews: $0, gameId: "g", crew: crew, onNext: { send($0) }, onCrew: { _ in })
            }
            let keystrokes = Self.json(fixture.keystrokes)
            let picks = Self.json(fixture.picks, titles: fixture.titles, people: fixture.personalities)
            let room = SolveScreen(
                store: store, puzzle: fixture.puzzle, clues: .empty, roomName: fixture.name, chrome: chrome,
                endgame: EndgameSource(
                    keystrokes: { isLater ? .forbidden : .ok(keystrokes) }, picks: { .ok(picks) })
            )
            .around(around)
            .environment(\.crewFinish, finish)
            .environment(\.dynamicTypeSize, type)
            .environment(\.colorScheme, ground.isDark ? .dark : .light)
            .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: phone.safe.top) }
            .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: phone.safe.bottom) }
            .frame(width: phone.size.width, height: phone.size.height)
            let host = NSHostingView(rootView: room)
            host.frame = CGRect(origin: .zero, size: phone.size)
            window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: ground.isDark ? .darkAqua : .aqua)
            window.contentView = host
            self.host = host
            send = { [weak self] in self?.chosen.append($0) }
        }

        /// The room up and at rest.
        func settled() async -> FinishedRoomRig {
            await wait(1)
            await rest()
            return self
        }

        func wait(_ seconds: TimeInterval) async {
            let end = Date().addingTimeInterval(seconds)
            repeat {
                host.layoutSubtreeIfNeeded()
                host.displayIfNeeded()
                try? await Task.sleep(for: .milliseconds(10))
            } while Date() < end
        }

        /// Until nothing on the screen moves.
        func rest() async {
            var was: Data?
            for _ in 0..<40 {
                await wait(0.12)
                let now = try? await pixels(scale: 0.5).tiffRepresentation
                if now == was { return }
                was = now
            }
        }

        // MARK: - A finger, as the room's own script moves one (RoomChromeModel.scriptEndgame)

        /// Press the page `y` points under its top.
        func press(_ x: CGFloat, _ y: CGFloat) async {
            chrome.scriptEndgame(.touchPage(x: Int(x), y: Int(y)))
            await wait(0.15)
            await rest()
        }

        /// Draw the page along, and let go of it standing still.
        func drag(by dy: CGFloat) async {
            chrome.scriptEndgame(.dragPage(Int(dy)))
            await wait(0.15)
            await rest()
        }

        /// Press somebody's place round the board, or beside everybody.
        func press(round point: CGPoint) async {
            if let picture = around.picture(camera, fixture.puzzle) {
                AroundBoard(model: around, people: [], selfUserId: nil, free: [], take: { _ in }).press(point, in: picture)
            }
            await wait(0.15)
            await rest()
        }

        // MARK: - What is on the screen

        /// The screen, or a part of it.
        func pixels(_ part: CGRect? = nil, scale: CGFloat = 1) async throws -> NSBitmapImageRep {
            await wait(0.05)
            let size = CGSize(width: phone.size.width * scale, height: phone.size.height * scale)
            let image = try XCTUnwrap(
                NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8,
                    samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0,
                    bitsPerPixel: 0))
            image.size = phone.size
            host.cacheDisplay(in: host.bounds, to: image)
            guard let part, let cut = image.cgImage?.cropping(
                to: part.applying(CGAffineTransform(scaleX: scale, y: scale)))
            else { return image }
            return NSBitmapImageRep(cgImage: cut)
        }

        /// The board's own squares.
        var board: CGRect { layout.boardFrame(rows: fixture.puzzle.rows, cols: fixture.puzzle.cols) }
        var page: CGRect { EndgameSurface.page(in: layout).frame }

        private var camera: GridCamera {
            EndgameRoomReactions.stageCamera(layout: layout, rows: fixture.puzzle.rows, cols: fixture.puzzle.cols)
        }

        /// The middle of somebody's place round the board.
        func chair(_ userId: String) -> CGPoint? {
            guard let one = around.standing.first(where: { $0.id == userId }) else { return nil }
            return around.picture(camera, fixture.puzzle)?.spot(one).map { CGPoint(x: $0.x, y: $0.y) }
        }

        func shot(of part: CGRect) async throws -> Data {
            let image = try await pixels(part)
            return try XCTUnwrap(image.tiffRepresentation)
        }

        // MARK: - What a server sends

        private static func welcome(_ fixture: EndgameFixture, here: Int) -> WelcomeMessage {
            let byCell = Dictionary(
                fixture.keystrokes.events.map { ($0.cell, $0.userId) }, uniquingKeysWith: { $1 })
            return WelcomeMessage(
                protocolVersion: 1, selfIdentity: .init(userId: fixture.members.first?.userId ?? "you", role: .host),
                board: Board(
                    seq: fixture.letters.count, status: .completed, firstFillAt: "2026-07-07T19:02:11Z",
                    completedAt: "2026-07-07T19:32:11Z", abandonedAt: nil,
                    cells: (0..<fixture.puzzle.cellCount).map { Cell(v: fixture.letters[$0], by: byCell[$0]) },
                    participants: fixture.members.enumerated().map { i, m in
                        Participant(
                            userId: m.userId, displayName: m.name, avatarUrl: nil, color: m.wireColor,
                            role: i == 0 ? .host : .solver, connected: i < here)
                    }, cursors: [], recentCommandIds: [], stats: nil))
        }

        private static func json(_ k: EndgameKeystrokes) -> Data {
            let body: [String: Any] = [
                "durationSeconds": k.durationSeconds,
                "events": k.events.map { e -> [String: Any] in
                    [
                        "cell": e.cell, "userId": e.userId, "value": e.value ?? NSNull(), "atSeconds": e.atSeconds,
                        "correct": e.correct, "first": e.first,
                    ]
                },
                "rows": k.rows.map { r -> [String: Any] in
                    ["event": r.event, "clues": r.clues.map { ["number": $0.number, "direction": $0.direction.rawValue] }]
                },
            ]
            return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
        }

        private static func json(_ picks: [EndgamePick], titles: [EndgameTitle], people: [EndgamePersonality]) -> Data {
            func value(_ json: EndgameJSON) -> Any {
                switch json {
                case .string(let s): return s
                case .number(let n): return n
                case .bool(let b): return b
                case .null: return NSNull()
                case .array(let a): return a.map(value)
                case .object(let o): return o.mapValues(value)
                }
            }
            func sentence(_ s: EndgameSentence) -> [String: Any] { ["key": s.key, "args": s.args.mapValues(value)] }
            let body: [String: Any] = [
                "pickerVersion": 0,
                "picks": picks.map { p -> [String: Any] in
                    [
                        "slot": p.slot, "kind": p.kind, "atSeconds": p.atSeconds, "playFromSeconds": p.playFromSeconds,
                        "cells": p.cells, "sentences": p.sentences.map(sentence),
                    ]
                },
                "personalities": people.map { p -> [String: Any] in
                    ["userId": p.userId, "kind": p.kind, "name": sentence(p.name), "line": sentence(p.line)]
                },
                "titles": [
                    "reveal": titles.map { t -> [String: Any] in
                        [
                            "kind": t.kind, "userIds": t.userIds, "atSeconds": t.atSeconds, "cells": t.cells,
                            "name": sentence(t.name), "line": sentence(t.line),
                        ]
                    }
                ],
            ]
            return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
        }
    }
#endif
