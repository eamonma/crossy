// The offer at a finish, drawn: under the finished room's record, at the foot of the screen, with the
// record laid out in what is left, so nothing of the room is covered. And the form that makes a crew.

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
    /// The crew the room is of, for somebody in it.
    let crew: CrewBrief?
    let onNext: (NextGame) -> Void
    let onCrew: (String) -> Void

    public init(
        crews: CrewsModel, gameId: String, crew: CrewBrief?, onNext: @escaping (NextGame) -> Void,
        onCrew: @escaping (String) -> Void
    ) {
        self.crews = crews
        self.gameId = gameId
        self.crew = crew
        self.onNext = onNext
        self.onCrew = onCrew
    }

    @MainActor func finished(_ store: GameStore) -> FinishedRoom? {
        guard let completedAt = store.completedAt else { return nil }
        return FinishedRoom(
            gameId: gameId, completedAt: completedAt,
            people: store.participants.map { seat in
                NextGame.Person(
                    // The offline walk's room calls the reader by a name of its own.
                    userId: seat.userId == store.selfUserId ? crews.you : seat.userId, name: seat.displayName.isEmpty ? nil : seat.displayName,
                    avatarUrl: seat.avatarUrl,
                    slot: IdentityRoster.slot(forWireColor: seat.color) ?? IdentityRoster.slot(for: seat.userId),
                    role: seat.role)
            }, crew: crew)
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

struct FinishOfferCard: View {
    let room: FinishedRoom
    let finish: CrewFinishRoom
    let model: FinishOfferModel
    let offer: FinishOfferModel.Offer
    /// The page is short and says what everyone was like over this: the crew's table and the air round
    /// the words go, and every word stays.
    var isTight = false
    @State private var isMaking = false
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// Whether the offer stands tight in a room: only where it shares the page with what everyone was
    /// like, and the page is under the height that takes both at ease.
    static func isTight(page: EndgamePageFrame, says: Bool) -> Bool {
        says && page.frame.height - page.safeBottom < 340
    }

    /// The air over it, under the record.
    static func above(isTight: Bool) -> CGFloat { isTight ? 4 : 8 }

    var body: some View {
        let said = model.said(offer, at: room)
        VStack(alignment: .leading, spacing: isTight ? 8 : 10) {
            HStack(alignment: .center, spacing: 12) {
                if !type.isAccessibilitySize, !isTight {
                    CrewTable(
                        chairs: model.chairs(offer, at: room), you: model.crews.you, size: 56, isMark: true
                    ) {}
                    .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: said.title).font(isTight ? .subheadline.weight(.semibold) : .headline).foregroundStyle(Color(rgb: ground.tokens.ink))
                    if let line = model.problem ?? said.line {
                        Text(verbatim: line).font(.subheadline).foregroundStyle(ground.crewQuiet)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                .padding(.trailing, 28)
            }
            buttons
        }
        .padding(.horizontal, 12).padding(.vertical, isTight ? 9 : 12)
        .background(ground.crewBubble, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color(rgb: ground.tokens.gridLine)))
        .overlay(alignment: .topTrailing) {
            CrewCloseButton(label: Copy.crews.finish.close) { model.isHidden = true }
        }
        .animation(CrewMotion.settle(reduceMotion), value: offer)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .sheet(isPresented: $isMaking) {
            MakeCrewForm(room: room, crews: model.crews) { made in
                isMaking = false
                switch made {
                case .crew(let crewId): finish.onCrew(crewId)
                case .kept: model.say(CrewsFailure(.code(.crewKept)))
                case nil: break
                }
            }
        }
    }

    @ViewBuilder private var buttons: some View {
        if case .invitation(let row) = offer {
            CrewAnswers(row: row, crews: model.crews)
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { main.fixedSize(); other.fixedSize() }
                VStack(alignment: .leading, spacing: 8) { main; other }
            }
        }
    }

    private var main: some View {
        CrewMainButton(model.mainTitle(offer) ?? "", isWide: false, isBusy: model.isBusy) {
            switch offer {
            case .invitation: break
            case .make: isMaking = true
            case .crew(let crew, let toAdd):
                if toAdd.isEmpty {
                    finish.onNext(model.next(offer, at: room))
                } else {
                    Task { await model.add(toAdd, to: crew, at: room) }
                }
            }
        }
    }

    /// The next puzzle where that is not the main button, and a new crew where there is one already.
    @ViewBuilder private var other: some View {
        switch offer {
        case .invitation: EmptyView()
        case .make: next(Copy.crews.finish.pick)
        case .crew(_, let toAdd):
            if !toAdd.isEmpty {
                Menu {
                    Button(Copy.crews.finish.next) { finish.onNext(model.next(offer, at: room)) }
                    Button(Copy.crews.finish.newCrew) { isMaking = true }
                } label: {
                    Image(systemName: "ellipsis").font(.subheadline.weight(.semibold))
                        .frame(width: 44, height: 34)
                        .background(Color(rgb: ground.tokens.ink).opacity(0.08), in: Capsule())
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                }
                .accessibilityLabel(Text(verbatim: Copy.crews.finish.next))
            }
        }
    }

    private func next(_ title: String) -> some View {
        CrewOtherButton(title, isWide: false) { finish.onNext(model.next(offer, at: room)) }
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

    init(room: FinishedRoom, crews: CrewsModel, onDone: @escaping (MakeCrewModel.Made?) -> Void) {
        _model = State(initialValue: MakeCrewModel(room: room, crews: crews))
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
