//
//  EndgameLab.swift
//  Crossy
//
//  The endgame's review rig (ROADMAP 18.5): the surface mounted on the synthetic rooms of
//  EndgameFixtures with no backend, in the room's own layout (SolveLayout), so every state can
//  be looked at on a simulator. Evidence only: nothing in the app composes through this screen.
//
//  Launch arguments (simctl cannot tap, the DemoRoom precedent):
//    -endgameLab                  mount the lab
//    -endgameRoom seven           the room: four, solo, sittings, seven, big
//    -endgameState play           play (the default), list (a later joiner: picks, no
//                                 keystrokes), reduced (Reduce Motion's list), rest (neither
//                                 route answered), loading
//    -endgameAppearance dark      pin the ground (dark or light) for a capture
//    -endgameScript play@1.0      scripted intents, comma separated, each at a second after
//                                 launch: play, pause, next, previous, end, word:<cell>,
//                                 back, row:<n>, hold:<n> (the open word's replay
//                                 held at a step), hold and release (a finger holding the
//                                 board during play), freeze:caption|stamp|hold (stop drawing
//                                 on the first frame that shows it, for a capture under load)
//    -endgameLateRoster 4         the roster as a cold open has it: names and colours blank (the
//                                 REST seed, RoomMapping.roster) until this many seconds in, when
//                                 the welcome's roster lands and the endgame builds again
//
//  In the lab a menu in the bar switches room and state by hand.
//

import CrossyDesign
import CrossyProtocol
import CrossyUI
import SwiftUI

struct EndgameLab: View {
    enum LabState: String, CaseIterable, Identifiable {
        case play, list, reduced, rest, loading
        var id: String { rawValue }
    }

    @State private var roomKey: String = EndgameLab.argument("-endgameRoom") ?? "seven"
    @State private var state: LabState =
        EndgameLab.argument("-endgameState").flatMap(LabState.init(rawValue:)) ?? .play
    @State private var command: EndgameCommand?
    @Environment(\.colorScheme) private var colorScheme
    @State private var rosterLanded = EndgameLab.argument("-endgameLateRoster") == nil

    /// The roster the surface is handed: the fixture's, and before a late welcome the REST
    /// seed's, which knows who belongs and neither names nor colours.
    private var members: [EndgameMember] {
        guard rosterLanded else {
            return fixture.members.map { EndgameMember(userId: $0.userId, name: "", wireColor: "") }
        }
        return fixture.members
    }

    private var fixture: EndgameFixture { EndgameFixtures.room(roomKey) }

    private var data: EndgameData {
        switch state {
        case .play, .reduced: return .play(fixture.keystrokes, fixture.picks)
        case .list: return .list(fixture.picks)
        case .rest: return .rest
        case .loading: return .loading
        }
    }

    var body: some View {
        NavigationStack {
            GeometryReader { proxy in
                let insets = proxy.safeAreaInsets
                let layout = SolveLayout.make(
                    screen: CGSize(
                        width: proxy.size.width + insets.leading + insets.trailing,
                        height: proxy.size.height + insets.top + insets.bottom),
                    safeArea: SolveSafeArea(top: insets.top, bottom: insets.bottom))
                let ground: GridGround = colorScheme == .dark ? .observatory : .studio
                ZStack(alignment: .topLeading) {
                    Color(rgb: ground.tokens.canvas)
                    // The room's own finished board, as it stands under the surface until the
                    // endgame takes it (and for good when neither route answers).
                    EndgameRestBoard(
                        puzzle: fixture.puzzle, letters: fixture.letters, ground: ground,
                        viewport: layout.gridViewport,
                        occlusion: layout.gridOcclusion(rows: fixture.puzzle.rows, cols: fixture.puzzle.cols)
                    )
                    // As the room does: one board to read.
                    .accessibilityHidden(EndgameRoomReactions.stageHoldsBoard(data: data, takesBoard: true))
                    EndgameSurface(
                        data: data, puzzle: fixture.puzzle, words: fixture.words,
                        members: members, letters: fixture.letters, ground: ground,
                        viewport: layout.gridViewport,
                        occlusion: layout.gridOcclusion(
                            rows: fixture.puzzle.rows, cols: fixture.puzzle.cols),
                        bay: EndgameSurface.bay(in: layout),
                        page: EndgameSurface.page(in: layout),
                        reduceMotionOverride: state == .reduced ? true : nil,
                        command: command)
                    .id("\(roomKey)-\(state.rawValue)")
                }
                .frame(width: layout.screen.width, height: layout.screen.height)
                .ignoresSafeArea()
            }
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {} label: { Image(systemName: "chevron.left") }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Picker("Room", selection: $roomKey) {
                            ForEach(EndgameFixtures.all, id: \.key) { room in
                                Text(verbatim: room.note).tag(room.key)
                            }
                        }
                        Picker("State", selection: $state) {
                            ForEach(LabState.allCases) { s in Text(verbatim: s.rawValue).tag(s) }
                        }
                    } label: {
                        Text(verbatim: EndgameSentences.clockDigits(fixture.keystrokes.durationSeconds))
                            .font(.system(.subheadline, weight: .semibold).monospacedDigit())
                    }
                }
            }
        }
        .task { await runScript() }
        // -endgameLateRoster: the welcome lands.
        .task {
            guard let after = Self.argument("-endgameLateRoster").flatMap(Double.init) else { return }
            try? await Task.sleep(for: .seconds(after))
            rosterLanded = true
        }
        // -endgameAppearance dark|light: the simulator's own appearance switch did not reach the
        // app on the review runs, so the lab can pin one.
        .preferredColorScheme(
            Self.argument("-endgameAppearance") == "dark"
                ? .dark : Self.argument("-endgameAppearance") == "light" ? .light : nil)
    }

    private func runScript() async {
        guard let script = Self.argument("-endgameScript") else { return }
        var elapsed = 0.0
        var id = 0
        for item in script.split(separator: ",") {
            let parts = item.split(separator: "@")
            guard parts.count == 2, let at = Double(parts[1]) else { continue }
            let wait = at - elapsed
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            elapsed = at
            id += 1
            let name = String(parts[0])
            let action: EndgameCommand.Action?
            switch name {
            case "play": action = .toggle
            case "pause": action = .toggle
            case "next": action = .step(1)
            case "previous": action = .step(-1)
            case "back": action = .closeWord
            case "hold": action = .hold(true)
            case "release": action = .hold(false)
            default:
                if name.hasPrefix("word:"), let cell = Int(name.dropFirst(5)) {
                    action = .openWord(cell: cell)
                } else if name.hasPrefix("row:"), let row = Int(name.dropFirst(4)) {
                    action = .land(row: row)
                } else if name.hasPrefix("freeze:"),
                    let moment = EndgameMoment(rawValue: String(name.dropFirst(7)))
                {
                    action = .freeze(moment)
                } else if name.hasPrefix("hold:"), let step = Int(name.dropFirst(5)) {
                    action = .holdWord(step: step)
                } else {
                    action = nil
                }
            }
            if let action { command = EndgameCommand(id: id, action: action) }
        }
    }

    static func argument(_ name: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: name), arguments.indices.contains(index + 1)
        else { return nil }
        return arguments[index + 1]
    }
}
