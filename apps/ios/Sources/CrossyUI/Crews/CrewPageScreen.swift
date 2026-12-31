// A crew's page: the crew's picture over a system list, as a person's card is in Contacts. The link goes
// out by the system share sheet, the crew's settings are a menu, and a press on a person says who they are
// and, for whoever may, offers to take their place back.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

public struct CrewPageScreen: View {
    @State private var model: CrewPageModel
    private let zoom: RoomZoomSource?
    /// Into a room, growing out of the page's picture of the puzzle.
    private let onRoom: (String) -> Void
    /// Into a solved puzzle's room, by its game and when it was solved.
    private let onSolved: (_ gameId: String, _ completedAt: String) -> Void
    /// Into the waiting room of a puzzle being made for the crew.
    private let onWait: (String) -> Void
    private let onStart: (String) -> Void
    /// Shares the crew's link, once it is known. A new crew has none until somebody wants it.
    private let onShare: (_ link: @escaping () async -> URL?) -> Void
    private let onHome: () -> Void
    /// To the crew's solved puzzles where they lie round its table, and what for. Nil where nothing can draw them.
    private let onFloor: ((_ crewId: String, _ comesFor: CrewFloorVisit) -> Void)?
    @State private var isNaming = false
    @State private var typed = ""
    /// To iPhone Settings, for somebody who has notifications off. Nil for anybody else.
    private let onNotificationSettings: (() -> Void)?
    /// Asks the system for notifications, for somebody it has not asked. Nil for anybody else.
    private let onTurnOnNotifications: (() -> Void)?
    @State private var avatarCache = AvatarImageCache()
    /// The solved puzzles as they stand, and how tall each is, for one that is taken out.
    @State private var solvedOrder: [String] = []
    @State private var heights: [String: CGFloat] = [:]
    /// The list of all of them is shown. The row and the picture have the same puzzles.
    @State private var isListed = false
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scene
    @Environment(\.accessibilityVoiceOverEnabled) private var hearsScreen

    public init(
        crewId: String, crews: CrewsModel, zoom: RoomZoomSource? = nil, onRoom: @escaping (String) -> Void,
        onSolved: @escaping (_ gameId: String, _ completedAt: String) -> Void,
        onWait: @escaping (String) -> Void, onStart: @escaping (String) -> Void,
        onShare: @escaping (_ link: @escaping () async -> URL?) -> Void, onHome: @escaping () -> Void,
        onFloor: ((_ crewId: String, _ comesFor: CrewFloorVisit) -> Void)? = nil, onNotificationSettings: (() -> Void)? = nil, onTurnOnNotifications: (() -> Void)? = nil
    ) {
        _model = State(initialValue: CrewPageModel(crewId: crewId, crews: crews))
        self.zoom = zoom
        self.onRoom = onRoom
        self.onSolved = onSolved
        self.onWait = onWait
        self.onStart = onStart
        self.onShare = onShare
        self.onHome = onHome
        self.onFloor = onFloor
        self.onNotificationSettings = onNotificationSettings
        self.onTurnOnNotifications = onTurnOnNotifications
    }

    public var body: some View {
        content
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .environment(\.avatarImageCache, avatarCache)
            .toolbar { bar }
            .onAppear { model.opened() }
            .task(id: Reading(scene: scene, moves: model.crews.puzzleMoves)) {
                // Who is solving changes while the page is open. Nothing is asked from behind.
                while scene != .background, !Task.isCancelled {
                    await model.reload()
                    try? await Task.sleep(for: .seconds(30))
                }
            }
            .alert(renameTitle, isPresented: $isNaming) {
                renaming
            } message: {
                Text(verbatim: Copy.crews.settings.nameHint)
            }
            .confirmationDialog(
                model.question?.title ?? "", isPresented: asking, titleVisibility: .visible,
                presenting: model.question
            ) { question in
                Button(question.yes, role: question.act == .newLink ? nil : .destructive) {
                    Task { if await model.confirm(question) { onHome() } }
                }
                if let instead = question.instead {
                    Button(instead) { Task { await model.instead() } }
                }
            } message: { question in
                Text(verbatim: question.body)
            }
    }

    /// What the page starts reading again for: the app coming back, and a puzzle a press elsewhere has moved.
    private struct Reading: Equatable {
        let scene: ScenePhase
        let moves: Int
    }

    private var asking: Binding<Bool> {
        Binding(get: { model.question != nil }, set: { if !$0 { model.question = nil } })
    }

    @ViewBuilder private var content: some View {
        if model.load == .missing {
            CrewNothingHere(
                title: Copy.crews.page.missing.title, line: Copy.crews.page.missing.body,
                button: Copy.crews.page.missing.back, action: onHome)
        } else if let crew = model.crew {
            page(crew)
        } else if model.load == .failed {
            CrewNothingHere(
                title: Copy.crews.page.loadFailed, line: nil, button: Copy.crews.retry
            ) { Task { await model.reload() } }
        } else {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityLabel(Text(verbatim: Copy.crews.page.loading))
        }
    }

    private var places: Places { model.crews.places }

    // MARK: The page

    private func page(_ crew: Crew) -> some View {
        List {
            Section { head(crew) }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            if !crew.making.isEmpty { making(crew) }
            if crew.on.count > 1 { inProgress(crew) }
            solved(crew)
            // Not before the puzzles over it are there, which would push it down.
            if model.hasSwitch, model.load != .loading { switchSection(crew) }
        }
        #if os(iOS)
            .listStyle(.insetGrouped)
            .contentMargins(.top, 4, for: .scrollContent)
        #endif
        .scrollContentBackground(.hidden)
        .refreshable { await model.reload() }
        .pageHeading(places)
    }

    private func head(_ crew: Crew) -> some View {
        let on = crew.on.first
        return VStack(spacing: 6) {
            picture(crew, on)
            Text(verbatim: model.name)
                // Called by its people's names, a crew has a sentence for a title.
                .font(model.name.count > 48 ? .title3.bold() : model.name.count > 22 ? .title2.bold() : .title.bold())
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .accessibilityAddTraits(.isHeader)
                .pageTitle(places)
            if let line = CrewWords.pageLine(crew, you: model.you, chairsAreNamed: chairsAreNamed(crew)) {
                Text(verbatim: line).font(.subheadline).foregroundStyle(ground.crewQuiet)
            }
            if !chairsAreNamed(crew), crew.people.count > 1 { everyone(crew) }
            main(crew, on).padding(.top, 12)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .animation(CrewMotion.settle(reduceMotion), value: crew)
    }

    private func picture(_ crew: Crew, _ on: CrewPuzzleOn?) -> some View {
        // Once the crew has solved something the table makes room, so that their puzzles begin on the first screen.
        let size: CGFloat = type.isAccessibilitySize ? 220 : crew.lastSolvedAt == nil ? 318 : 240
        return CrewTable(
            chairs: CrewChair.of(crew.people, you: model.you, here: on?.here), you: model.you, size: size,
            showsNames: chairsAreNamed(crew), menu: model.isMade ? { details($0, crew) } : nil
        ) {
            if let on {
                CrewPuzzleFaceView(face: on.face).frame(width: size * 0.29, height: size * 0.29)
                    .modifier(CrewRoomSource(zoom: zoom, gameId: on.face.gameId))
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.crews.page.table))
    }

    /// Past seven people no name fits in the picture, and a name in the picture does not grow to the
    /// largest text. Then the names are words under it.
    private func chairsAreNamed(_ crew: Crew) -> Bool {
        crew.people.count <= CrewWords.namedChairs && !type.isAccessibilitySize
    }

    private func everyone(_ crew: Crew) -> some View {
        let names = CrewWords.people(
            crew.people.map(\.userId), CrewWords.calledAtTable(crew.people), you: model.you,
            max: CrewLimits.chairs)
        return Text(verbatim: names).font(.footnote).foregroundStyle(ground.crewQuiet)
    }

    @ViewBuilder
    private func main(_ crew: Crew, _ on: CrewPuzzleOn?) -> some View {
        if let on {
            CrewMainButton(CrewWords.enter(inRoom: on.inRoom), isBusy: model.isBusy) { enter(on) }
                .accessibilityHint(Text(verbatim: CrewWords.puzzle(on.face)))
                .says(.puzzle(on.face.gameId), in: places)
        } else if crew.people.count < 2 {
            // Alone, the link is the next thing to do, and a puzzle can wait there for whoever comes.
            VStack(spacing: 4) {
                CrewMainButton(Copy.crews.settings.shareLink, isBusy: model.isBusy, action: share)
                CrewOtherButton(crew.startTitle) { onStart(crew.crewId) }.disabled(model.isBusy)
            }
        } else {
            CrewMainButton(crew.startTitle) { onStart(crew.crewId) }
        }
    }

    private func share() {
        onShare { [model] in await model.linkToShare().flatMap(URL.init(string:)) }
    }

    private func enter(_ puzzle: CrewPuzzleOn) {
        Task { if let room = await model.enter(puzzle) { onRoom(room) } }
    }

    private func enter(_ making: CrewMaking) {
        Task {
            switch await model.enter(making) {
            case .waitingRoom(let roomId): onWait(roomId)
            case .room(let gameId): onRoom(gameId)
            case .crew, nil: break
            }
        }
    }

    // MARK: A person

    @ViewBuilder
    private func details(_ chair: CrewChair, _ crew: Crew) -> some View {
        if let person = crew.people.first(where: { $0.userId == chair.id }) {
            Section {
                if crew.canRemove(person, as: model.you) {
                    Button(Copy.crews.person.remove, systemImage: "person.badge.minus", role: .destructive) {
                        model.ask(to: .remove(person))
                    }
                }
                if crew.canTakeBack(person, as: model.you) {
                    Button(Copy.crews.person.takeBack, systemImage: "arrow.uturn.backward") {
                        model.ask(to: .remove(person))
                    }
                }
                // A menu with nothing to press would not open.
                Text(verbatim: facts(person, crew))
            } header: {
                Text(verbatim: PersonName.whole(person.name) ?? Copy.common.someone)
            }
        }
    }

    private func facts(_ person: CrewPerson, _ crew: Crew) -> String {
        if person.asked { return Copy.crews.person.notIn }
        if crew.madeBy == person.userId { return Copy.crews.person.madeCrew }
        return person.joinedAt.map { Copy.crews.person.joined(ago: CrewWords.ago($0, now: .now)) } ?? ""
    }

    // MARK: Sections

    /// Puzzles Slop is making for the crew, each with the way into its waiting room.
    private func making(_ crew: Crew) -> some View {
        Section(Copy.crews.page.making) {
            ForEach(crew.making, id: \.waitingRoomId) { puzzle in
                let said = CrewWords.say(making: puzzle, of: crew, you: model.you)
                let layout =
                    type.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                    : AnyLayout(HStackLayout(spacing: 12))
                layout {
                    CrewMakingMark(height: 44).frame(width: 44, height: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: said.title).font(.body.weight(.semibold))
                            .foregroundStyle(Color(rgb: ground.tokens.ink))
                        if let line = said.line {
                            Text(verbatim: line).font(.footnote).foregroundStyle(ground.crewQuiet)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .combine)
                    CrewMainButton(
                        CrewWords.enter(inRoom: puzzle.inRoom), isWide: false, isBusy: model.isBusy
                    ) { enter(puzzle) }
                    .fixedSize()
                    .accessibilityHint(Text(verbatim: said.title))
                }
                .says(.making(puzzle.waitingRoomId), in: places)
            }
        }
        .listRowBackground(Color(rgb: ground.tokens.cell))
    }

    private func inProgress(_ crew: Crew) -> some View {
        Section(Copy.crews.page.onNow) {
            ForEach(crew.on.dropFirst(), id: \.face.gameId) { puzzle in
                HStack(spacing: 12) {
                    CrewPuzzleFaceView(face: puzzle.face).frame(width: 44, height: 44)
                    Text(verbatim: CrewWords.puzzle(puzzle.face)).font(.body.weight(.semibold))
                    Spacer(minLength: 4)
                    CrewMainButton(
                        CrewWords.enter(inRoom: puzzle.inRoom), isWide: false, isBusy: model.isBusy
                    ) { enter(puzzle) }
                    .fixedSize()
                    .accessibilityHint(Text(verbatim: CrewWords.puzzle(puzzle.face)))
                }
                .says(.puzzle(puzzle.face.gameId), in: places)
            }
        }
        .listRowBackground(Color(rgb: ground.tokens.cell))
    }

    private func switchSection(_ crew: Crew) -> some View {
        Section {
            Toggle(
                Copy.crews.settings.invitations,
                isOn: Binding(
                    get: { model.invitationsAreOn },
                    set: { on in Task { await model.setInvitations(on: on) } }))
                .tint(.green)
                .says(.invitations(crew.crewId), in: places)
            if model.invitationsAreOn, let onTurnOnNotifications {
                Button(Copy.notifications.turnOn, action: onTurnOnNotifications)
                    .fontWeight(.semibold).foregroundStyle(Color(rgb: ground.tokens.ink))
            }
        } footer: {
            if let note = model.invitationsNote {
                Text(verbatim: note)
            } else if model.invitationsAreOn, let onNotificationSettings {
                VStack(alignment: .leading, spacing: 0) {
                    Text(verbatim: Copy.notifications.off)
                    Button(action: onNotificationSettings) {
                        Text(verbatim: Copy.notifications.openSettings).fontWeight(.semibold)
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).foregroundStyle(Color(rgb: ground.tokens.ink))
                }
                .font(.footnote)
            }
        }
        .listRowBackground(Color(rgb: ground.tokens.cell))
    }

    @ViewBuilder
    private func solved(_ crew: Crew) -> some View {
        let known = model.games?.games ?? []
        let order = Places.keeping(of: solvedOrder, in: known.map(\.face.gameId)) { places.isKept(.puzzle($0)) }
        if let games = model.games, !order.isEmpty {
            Section(Copy.crews.page.together.title) {
                latest(crew)
                way(crew)
                Button {
                    withAnimation(CrewMotion.settle(reduceMotion)) { isListed.toggle() }
                } label: {
                    HStack {
                        Text(verbatim: isListed ? Copy.crews.page.together.hide : Copy.crews.page.together.list)
                            .foregroundStyle(Color(rgb: ground.tokens.ink))
                        Spacer()
                        Image(systemName: "chevron.down").font(.footnote.weight(.semibold)).foregroundStyle(ground.crewQuiet)
                            .rotationEffect(.degrees(isListed ? 180 : 0)).accessibilityHidden(true)
                    }
                    .contentShape(Rectangle())
                }
                if isListed {
                    ForEach(order, id: \.self) { gameId in
                        if let game = known.first(where: { $0.face.gameId == gameId }) {
                            row(game, crew)
                        } else {
                            // Taken out, and its row says so until the page moves.
                            PlaceTurned(place: .puzzle(gameId), places: places, height: heights[gameId] ?? 60)
                                .listRowInsets(EdgeInsets(top: 4, leading: 8, bottom: 4, trailing: 8))
                        }
                    }
                    if games.nextBefore != nil {
                        Button(Copy.crews.page.together.more) { Task { await model.older() } }
                            .foregroundStyle(Color(rgb: ground.tokens.ink))
                            .disabled(model.isBusy)
                            .says(.older(crew.crewId), in: places)
                    }
                }
            }
            .listRowBackground(Color(rgb: ground.tokens.cell))
            .onChange(of: order, initial: true) { solvedOrder = order }
        }
    }

    /// The last ones solved. Where there is a floor a press takes one up there, and into its room where there is none.
    @ViewBuilder
    private func latest(_ crew: Crew) -> some View {
        let latest = model.latest
        if !latest.isEmpty {
            CrewLatestRow(latest: latest, people: crew.people, takesUp: onFloor != nil && model.floor != nil) { puzzle in
                if let onFloor, model.floor != nil {
                    onFloor(crew.crewId, .puzzle(gameId: puzzle.id))
                } else {
                    onSolved(puzzle.id, puzzle.completedAt)
                }
            }
            .listRowInsets(EdgeInsets())
            .listRowSeparator(.hidden)
        }
    }

    private func row(_ game: CrewPuzzleSolved, _ crew: Crew) -> some View {
        Group {
            if game.open {
                Button { onSolved(game.face.gameId, game.completedAt) } label: { CrewSolvedRow(game: game, people: crew.people) }
                    .buttonStyle(.plain)
            } else {
                CrewSolvedRow(game: game, people: crew.people)
            }
        }
        .modifier(CrewPuzzleWayOut(game: game, isBusy: model.isBusy) { model.ask(to: $0) })
        .says(.puzzle(game.face.gameId), in: places)
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heights[game.face.gameId] = $0 }
    }

    /// To the floor, and nothing at all from a server that has none.
    @ViewBuilder
    private func way(_ crew: Crew) -> some View {
        #if os(iOS)
            if let onFloor, let floor = model.floor {
                CrewFloorWay(floor: floor, chairs: FloorChair.of(crew.people, you: model.you)) { onFloor(floor.crewId, .puzzles) }
                    .listRowInsets(EdgeInsets())
            }
        #endif
    }

    // MARK: The bar

    @ToolbarContentBuilder private var bar: some ToolbarContent {
        ToolbarItemGroup(placement: BarPlacement.trailing) {
            if model.crew != nil, model.load != .missing {
                Button(Copy.crews.settings.shareLink, systemImage: "square.and.arrow.up", action: share)
                    .disabled(model.isBusy)
                Menu {
                    Button(renameTitle, systemImage: "pencil") {
                        typed = model.crew?.name ?? ""
                        isNaming = true
                    }
                    if model.isMade {
                        Button(Copy.crews.settings.newLink, systemImage: "arrow.triangle.2.circlepath") {
                            model.ask(to: .newLink)
                        }
                        hockeyRows
                        Divider()
                        Button(
                            Copy.crews.settings.leave, systemImage: "rectangle.portrait.and.arrow.right",
                            role: .destructive
                        ) { model.ask(to: .leave) }
                    }
                } label: {
                    Label(Copy.crews.settings.title, systemImage: "ellipsis")
                }
            }
        }
    }

    /// Air hockey, once the reader has found the mallets on the floor.
    @ViewBuilder private var hockeyRows: some View {
        #if os(iOS)
            let hockey = model.crews.hockey
            let rows = model.floor == nil || onFloor == nil ? [] : hockey.rows(isSpoken: hearsScreen)
            if !rows.isEmpty { Divider() }
            ForEach(rows, id: \.self) { row in
                switch row {
                case .play:
                    Button {
                        onFloor?(model.crewId, .hockey)
                    } label: {
                        Text(verbatim: Copy.crews.hockey.name)
                        // A menu says a second line and no hint.
                        if hearsScreen { Text(verbatim: Copy.crews.hockey.spoken) }
                        Image(systemName: "hockey.puck")
                    }
                case .turnOff: Button(Copy.crews.hockey.turnOff, systemImage: "circle.slash") { hockey.turn(on: false) }
                case .turnOn: Button(Copy.crews.hockey.turnOn, systemImage: "hockey.puck") { hockey.turn(on: true) }
                }
            }
        #endif
    }

    private var renameTitle: String {
        model.crew?.name == nil ? Copy.crews.settings.name : Copy.crews.settings.rename
    }

    @ViewBuilder private var renaming: some View {
        TextField(Copy.crews.settings.nameLabel, text: $typed)
        Button(Copy.crews.settings.cancel, role: .cancel) {}
        Button(Copy.crews.settings.nameSave) { Task { await model.rename(typed) } }
    }
}

/// A swipe on a solved puzzle, or holding it, offers to take it out of the crew, to whoever may. The question comes
/// first, so the button is not one that takes the row away.
private struct CrewPuzzleWayOut: ViewModifier {
    let game: CrewPuzzleSolved
    let isBusy: Bool
    let ask: (CrewQuestion.Act) -> Void

    func body(content: Content) -> some View {
        if game.canRemovePuzzle {
            content
                .swipeActions(edge: .trailing, allowsFullSwipe: false) { button.tint(.red) }
                .contextMenu { button }
        } else {
            content
        }
    }

    private var button: some View {
        let name = CrewWords.puzzle(game.face)
        return Button(Copy.crews.page.removePuzzle, systemImage: "minus.circle") {
            ask(.removePuzzle(gameId: game.face.gameId, puzzle: name))
        }
        .disabled(isBusy)
        .accessibilityLabel(Text(verbatim: Copy.crews.page.removePuzzleNamed(puzzle: name)))
    }
}

/// A page with nothing to show: what happened, and the one way on.
struct CrewNothingHere: View {
    let title: String
    let line: String?
    let button: String
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        VStack(spacing: 10) {
            Text(verbatim: title).font(.title2.bold()).foregroundStyle(Color(rgb: ground.tokens.ink))
                .accessibilityAddTraits(.isHeader)
            if let line { Text(verbatim: line).font(.subheadline).foregroundStyle(ground.crewQuiet) }
            CrewMainButton(button, isWide: false, action: action).padding(.top, 8)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
