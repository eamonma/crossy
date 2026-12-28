// What a room needs to offer its people something at its finish, and the form that makes a crew. The offer
// itself is a row of the finished room's timeline (FinishNext.swift).

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import CrossyStore
import SwiftUI

/// What a room needs to offer its people something at its finish. Injected by the composition root, and
/// nil where the account has no crews.
public struct CrewFinishRoom {
    let crews: CrewsModel
    let gameId: String
    /// The puzzle's title, where it has one.
    let title: String?
    let room: CrewRoom
    let onNext: (NextGame) -> Void
    let onCrew: (String) -> Void

    public init(
        crews: CrewsModel, gameId: String, title: String?, room: CrewRoom, onNext: @escaping (NextGame) -> Void,
        onCrew: @escaping (String) -> Void
    ) {
        self.crews = crews
        self.gameId = gameId
        self.title = title
        self.room = room
        self.onNext = onNext
        self.onCrew = onCrew
    }

    @MainActor func finished(_ store: GameStore, _ puzzle: GridPuzzle) -> FinishedRoom? {
        guard let completedAt = store.completedAt else { return nil }
        return FinishedRoom(
            gameId: gameId, completedAt: completedAt,
            puzzle: CrewWords.puzzle(title, cols: puzzle.cols, rows: puzzle.rows),
            people: store.participants.map { seat in
                NextGame.Person(
                    // The offline walk's room calls the reader by a name of its own.
                    userId: seat.userId == store.selfUserId ? crews.you : seat.userId, name: seat.displayName.isEmpty ? nil : seat.displayName,
                    avatarUrl: seat.avatarUrl,
                    slot: IdentityRoster.slot(forWireColor: seat.color) ?? IdentityRoster.slot(for: seat.userId),
                    role: seat.role)
            }, room: room)
    }
}

private struct CrewFinishKey: EnvironmentKey {
    static var defaultValue: CrewFinishRoom? { nil }
}

extension EnvironmentValues {
    /// The room's crews, for its finish.
    public var crewFinish: CrewFinishRoom? {
        get { self[CrewFinishKey.self] }
        set { self[CrewFinishKey.self] = newValue }
    }
}

// MARK: - Make a crew

struct MakeCrewForm: View {
    @State private var model: MakeCrewModel
    /// What became of the form: the crew, that somebody else was first, or nothing.
    let onDone: (MakeCrewModel.Made?) -> Void
    @State private var avatarCache = AvatarImageCache()
    @FocusState private var isWriting: Bool
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(_ model: MakeCrewModel, onDone: @escaping (MakeCrewModel.Made?) -> Void) {
        _model = State(initialValue: model)
        self.onDone = onDone
    }

    var body: some View {
        NavigationStack {
            Form {
                VStack(spacing: 4) {
                    table
                    if let purpose = model.purpose {
                        Text(verbatim: purpose).font(.subheadline).foregroundStyle(ground.crewQuiet)
                            .multilineTextAlignment(.center).padding(.horizontal, 16)
                    }
                }
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                nameSection
                peopleSection
            }
            #if os(iOS)
                .contentMargins(.top, 0, for: .scrollContent)
                .scrollDismissesKeyboard(.interactively)
                .navigationBarTitleDisplayMode(.inline)
            #endif
            .formStyle(.grouped)
            .scrollContentBackground(.hidden)
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .toolbar { bar }
        }
        .environment(\.avatarImageCache, avatarCache)
        .sensoryFeedback(.selection, trigger: model.out)
    }

    private var chairs: [CrewChair] {
        CrewChair.of(model.people.map { $0.inCrew() }, you: model.crews.you, here: nil).map { chair in
            guard model.out.contains(chair.id) else { return chair }
            var chair = chair
            chair.stands = .asked
            chair.note = Copy.crews.finish.name.leftOut
            return chair
        }
    }

    private var table: some View {
        CrewTable(
            chairs: chairs, you: model.crews.you, size: type.isAccessibilitySize ? 200 : 252,
            showsNames: model.people.count <= 7, press: press
        ) {}
        .animation(CrewMotion.settle(reduceMotion), value: model.out)
    }

    private func press(_ chair: CrewChair) -> (label: String, act: () -> Void)? {
        guard chair.id != model.crews.you else { return nil }
        let words = Copy.crews.finish.name.self
        let label =
            model.out.contains(chair.id) ? words.bringBack(name: chair.name) : words.leaveOut(name: chair.name)
        return (label, { model.toggle(chair.id) })
    }

    private var nameSection: some View {
        Section {
            // What the crew is called without a name stands where the name would go.
            TextField(
                Copy.crews.settings.nameLabel, text: $model.name, prompt: Text(verbatim: model.unnamed)
            )
            .focused($isWriting)
            .submitLabel(.done)
        } header: {
            Text(verbatim: Copy.crews.settings.nameLabel)
        } footer: {
            if let line = model.problem ?? model.line { Text(verbatim: line) }
        }
        .listRowBackground(Color(rgb: ground.tokens.cell))
    }

    private var peopleSection: some View {
        Section {
            ForEach(chairs.filter { $0.id != model.crews.you }) { chair in
                row(chair)
            }
        } footer: {
            Text(verbatim: Copy.crews.finish.name.body)
        }
        .listRowBackground(Color(rgb: ground.tokens.cell))
    }

    private func row(_ chair: CrewChair) -> some View {
        let isIn = !model.out.contains(chair.id)
        return Button { model.toggle(chair.id) } label: {
            HStack(spacing: 12) {
                CrewFace(initial: chair.initial, avatarUrl: chair.avatarUrl, slot: chair.slot, size: 32)
                    .opacity(isIn ? 1 : 0.4)
                Text(verbatim: chair.name)
                    .foregroundStyle(isIn ? Color(rgb: ground.tokens.ink) : ground.crewQuiet)
                Spacer()
                Image(systemName: isIn ? "checkmark.circle.fill" : "circle").font(.title3)
                    .foregroundStyle(isIn ? Color(rgb: ground.tokens.ink) : ground.crewQuiet)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: chair.name))
        .accessibilityAddTraits(isIn ? [.isButton, .isSelected] : .isButton)
    }

    @ToolbarContentBuilder private var bar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(Copy.crews.settings.cancel) { onDone(nil) }.tint(Color(rgb: ground.tokens.ink))
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(action: make) {
                Text(verbatim: Copy.crews.finish.keep).fontWeight(.semibold)
                    .foregroundStyle(Color(rgb: ground.tokens.canvas))
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
            .tint(Color(rgb: ground.tokens.ink))
            .disabled(!model.canMake)
        }
    }

    private func make() {
        isWriting = false
        Task { if let made = await model.make() { onDone(made) } }
    }
}
