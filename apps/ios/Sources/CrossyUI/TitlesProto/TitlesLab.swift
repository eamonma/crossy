#if DEBUG
// PROTOTYPE, debug builds only. The titles lab: one surface at a time, full screen, with a lab
// button that picks the direction, the room, the surface, who is holding the phone, and Reduce
// Motion.
//
// Open it with the link crossy://debug?titlesLab=1 (=0, or Close the lab, goes back), or the
// launch argument -titlesLab. For stills, launch arguments set each choice and hide the button:
//   -titlesDirection curtain|cards|bow  -titlesRoom <key>  -titlesSurface log|party|rooms|share
//   -titlesViewer <userId>  -titlesStill 1  -titlesAt <seconds>  -titlesDelay <seconds>
//   -titlesClean 1  -appearance dark (a flag takes a value, or it swallows the next argument)
// The reveal's Anvil: -titlesSurface anvil -titlesScene tv|remote|later|solo -titlesFaces 1, and
// -titlesStill 1 for Reduce Motion. Glaze's porcelain tiles are on; -titlesGlaze 0 shows Anvil's
// flat squares. Solo plays the solo daily; the other scenes a group room.

import CrossyDesign
import SwiftUI

public enum TitlesLabSwitch {
    public static let key = "debug.titlesLab"
    private static let parameter = "titlesLab"

    public static var launched: Bool { ProcessInfo.processInfo.arguments.contains("-titlesLab") }

    /// `crossy://debug?titlesLab=1` turns the lab on, `=0` off. Other links pass by.
    public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return }
        switch items.last(where: { $0.name == parameter })?.value {
        case "1": defaults.set(true, forKey: key)
        case "0": defaults.removeObject(forKey: key)
        default: break
        }
    }
}

public struct TitlesLab: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage(TitlesLabSwitch.key) private var on = false

    @State private var direction: TitlesDirection
    @State private var roomKey: String
    @State private var surface: TitlesSurface
    @State private var viewer: String
    @State private var forceStill: Bool
    @State private var scene: TitlesAnvil.Scene
    @State private var faces: Bool
    @State private var glaze: Bool
    @State private var controls = false
    @State private var replay = 0
    private let frozenAt: Double?
    private let clean: Bool

    public init() {
        let d = UserDefaults.standard
        let rooms = TitlesProtoFixtures.rooms
        let key = d.string(forKey: "titlesRoom").flatMap { k in rooms.first { $0.key == k }?.key }
            ?? rooms.first?.key ?? ""
        _direction = State(
            initialValue: d.string(forKey: "titlesDirection").flatMap(TitlesDirection.init) ?? .curtain)
        _roomKey = State(initialValue: key)
        _surface = State(
            initialValue: d.string(forKey: "titlesSurface").flatMap(TitlesSurface.init) ?? .log)
        _viewer = State(
            initialValue: d.string(forKey: "titlesViewer")
                ?? TitlesLab.defaultViewer(TitlesProtoFixtures.room(key)))
        let args = ProcessInfo.processInfo.arguments
        _forceStill = State(initialValue: args.contains("-titlesStill"))
        frozenAt = d.object(forKey: "titlesAt") != nil ? d.double(forKey: "titlesAt") : nil
        clean = args.contains("-titlesClean")
        let anvil = TitlesAnvil.Options.read(d)
        _scene = State(initialValue: anvil.scene)
        _faces = State(initialValue: anvil.faces)
        _glaze = State(initialValue: anvil.tiles == .glaze)
    }

    /// Whose phone it is by default: the last person with a credit, so a bow lands late in the reel.
    static func defaultViewer(_ room: TitlesProto.Room?) -> String {
        guard let room else { return "" }
        let credited = room.cards(.bow).filter { $0.kind == .credit }
        return credited.last?.people.first?.userId ?? room.people.first?.userId ?? ""
    }

    private var ground: GridGround { colorScheme == .dark ? .observatory : .studio }
    private var still: Bool { forceStill || reduceMotion }
    private var room: TitlesProto.Room? { TitlesProtoFixtures.room(roomKey) }

    public var body: some View {
        ZStack(alignment: .topTrailing) {
            if let room {
                surfaceView(room)
                    .id("\(direction)-\(roomKey)-\(surface)-\(viewer)-\(still)-\(scene)-\(faces)-\(glaze)-\(replay)")
            }
            if !clean {
                Button {
                    controls = true
                } label: {
                    Text(verbatim: "Lab")
                        .font(.system(size: 13, weight: .bold))
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(.thinMaterial, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.trailing, 72)
                .padding(.top, 10)
            }
        }
        .sheet(isPresented: $controls) { panel.presentationDetents([.medium, .large]) }
    }

    @ViewBuilder private func surfaceView(_ room: TitlesProto.Room) -> some View {
        switch surface {
        case .log:
            TitlesProtoLogEnd(
                room: room, direction: direction, ground: ground, still: still, viewer: viewer)
        case .party:
            TitlesProtoParty(
                room: room, direction: direction, ground: ground, still: still, viewer: viewer,
                frozenAt: frozenAt, delay: UserDefaults.standard.double(forKey: "titlesDelay"))
        case .rooms:
            TitlesProtoRooms(
                room: room,
                other: TitlesProtoFixtures.rooms.first { $0.titles.room == nil && $0.key != room.key }
                    ?? room,
                direction: direction, ground: ground)
        case .share:
            TitlesProtoShare(room: room, direction: direction, ground: ground)
        case .anvil:
            let staged = anvilRoom(room)
            TitlesAnvilStage(
                room: staged, scene: scene,
                viewer: staged.person(viewer) != nil ? viewer : TitlesLab.defaultViewer(staged),
                ground: ground, reduced: still, faces: faces, tiles: glaze ? .glaze : .flat,
                frozenAt: frozenAt,
                delay: UserDefaults.standard.double(forKey: "titlesDelay"))
        }
    }

    /// Solo plays the solo daily; every other scene a room of several.
    private func anvilRoom(_ room: TitlesProto.Room) -> TitlesProto.Room {
        if scene == .solo { return room.isSolo ? room : TitlesProtoFixtures.room("solo-daily") ?? room }
        return room.isSolo ? TitlesProtoFixtures.room("five-quick") ?? room : room
    }

    private var panel: some View {
        NavigationStack {
            Form {
                Section("Direction") {
                    Picker("Direction", selection: $direction) {
                        ForEach(TitlesDirection.allCases) { Text(verbatim: $0.label).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section("Surface") {
                    Picker("Surface", selection: $surface) {
                        ForEach(TitlesSurface.allCases) { Text(verbatim: $0.label).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                if surface == .anvil {
                    Section("Anvil") {
                        Picker("Scene", selection: $scene) {
                            ForEach(TitlesAnvil.Scene.allCases) { Text(verbatim: $0.label).tag($0) }
                        }
                        Toggle("Faces", isOn: $faces)
                        Toggle("Glaze", isOn: $glaze)
                    }
                }
                Section("Room") {
                    Picker("Room", selection: $roomKey) {
                        ForEach(TitlesProtoFixtures.rooms, id: \.key) {
                            Text(verbatim: $0.label).tag($0.key)
                        }
                    }
                    .onChange(of: roomKey) { _, key in
                        viewer = TitlesLab.defaultViewer(TitlesProtoFixtures.room(key))
                    }
                    if let room {
                        Picker("Phone of", selection: $viewer) {
                            ForEach(room.people, id: \.userId) { Text(verbatim: $0.name).tag($0.userId) }
                        }
                    }
                }
                Section {
                    Toggle("Reduce Motion (still variant)", isOn: $forceStill)
                    Button("Play the finale again") {
                        replay += 1
                        controls = false
                    }
                    Button("Close the lab", role: .destructive) { on = false }
                }
            }
            .navigationTitle("Titles lab")
            #if os(iOS)
                .navigationBarTitleDisplayMode(.inline)
            #endif
        }
    }
}
#endif
