// What stands round the prompt: the foot of the whole poster with its menus, and the one line that may stand
// over the keyboard.

#if os(iOS)
    import CrossyCopy
    import CrossyCrews
    import CrossyProtocol
    import SwiftUI

    extension Color {
        /// The wall a poster hangs on.
        static let slopWall = Color(red: 0.42, green: 0.055, blue: 0.165)
        static let slopWallDark = Color(red: 0.255, green: 0.03, blue: 0.10)
        static let slopEngraved = Color(red: 0.20, green: 0.10, blue: 0.01)
    }

    /// Brass, lit from above, with a dark edge.
    struct SlopBrass: View {
        var corner: CGFloat = 13
        @Environment(\.colorScheme) private var scheme

        var body: some View {
            let shape = RoundedRectangle(cornerRadius: corner, style: .continuous)
            shape.fill(
                LinearGradient(
                    stops: [
                        .init(color: Color(red: 0.965, green: 0.87, blue: 0.58), location: 0),
                        .init(color: Color(red: 0.85, green: 0.66, blue: 0.26), location: 0.5),
                        .init(color: Color(red: 0.77, green: 0.55, blue: 0.17), location: 0.58),
                        .init(color: Color(red: 0.90, green: 0.74, blue: 0.38), location: 1),
                    ], startPoint: .top, endPoint: .bottom)
            )
            .overlay { shape.strokeBorder(Color(red: 1, green: 0.96, blue: 0.78).opacity(0.9), lineWidth: 1).padding(1) }
            .overlay { shape.strokeBorder(Color(red: 0.44, green: 0.26, blue: 0.03), lineWidth: 1) }
            .overlay { if scheme == .dark { shape.fill(Color.black.opacity(0.16)) } }
            .shadow(color: .black.opacity(0.45), radius: 7, y: 3)
        }
    }

    // MARK: The choices, as menus

    /// Whom for: the crews, each with its table, and just this person. Whether they see the prompt is the switch
    /// under the plate, and only there.
    struct SlopCrewItems: View {
        let model: SlopPosterModel
        @Environment(\.colorScheme) private var scheme

        var body: some View {
            Picker(Copy.slop.ask.who, selection: Binding(get: { model.crew?.crewId }, set: { model.choose($0) })) {
                ForEach(model.crews, id: \.crewId) { crew in
                    Label {
                        Text(verbatim: model.name(crew))
                    } icon: {
                        if let mark = mark(crew.people) { Image(uiImage: mark) }
                    }
                    .tag(Optional(crew.crewId))
                }
                Button {} label: {
                    Text(verbatim: Copy.slop.ask.justMe)
                    Text(verbatim: Copy.slop.ask.justMeNote)
                    if let mark = mark(you) { Image(uiImage: mark) }
                }
                .tag(String?.none)
            }
            .pickerStyle(.inline)
        }

        private var you: [CrewPerson] {
            (model.crews.lazy.flatMap(\.people).first { $0.userId == model.you }).map { [$0] } ?? []
        }
        private func mark(_ people: [CrewPerson]) -> UIImage? {
            let view = CrewTable(
                chairs: CrewChair.of(people, you: model.you, here: nil), you: model.you, size: 30, isMark: true
            ) {}
            .environment(\.colorScheme, scheme)
            let drawing = ImageRenderer(content: view)
            drawing.scale = 3
            return drawing.uiImage?.withRenderingMode(.alwaysOriginal)
        }
    }

    struct SlopSizeItems: View {
        @Bindable var ask: SlopAskModel
        var body: some View {
            Picker(Copy.slop.ask.size, selection: $ask.size) {
                ForEach([9, 15], id: \.self) { Text(verbatim: Copy.common.geometry(cols: $0, rows: $0)).tag($0) }
            }
            .pickerStyle(.inline)
        }
    }
    struct SlopLevelItems: View {
        @Bindable var ask: SlopAskModel
        var body: some View {
            Picker(Copy.slop.ask.level, selection: $ask.level) {
                ForEach(SlopLevel.allCases, id: \.self) { Text(verbatim: $0.said).tag($0) }
            }
            .pickerStyle(.inline)
        }
    }
    extension SlopLevel {
        var said: String {
            switch self {
            case .easy: Copy.slop.ask.easy
            case .medium: Copy.slop.ask.medium
            case .hard: Copy.slop.ask.hard
            }
        }
    }

    // MARK: At the foot of the poster

    /// Why nothing was asked, on paper over the poster, with the way to the plan where that would help.
    struct SlopSlip: View {
        let words: String
        var onPlan: (() -> Void)?
        @Environment(\.dynamicTypeSize) private var text

        var body: some View {
            let layout = text.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
            layout {
                said.frame(maxWidth: .infinity, alignment: .leading)
                button.fixedSize()
            }
            .padding(.leading, 14).padding(.trailing, onPlan == nil ? 14 : 8).padding(.vertical, 9)
            .background {
                RoundedRectangle(cornerRadius: 11, style: .continuous).fill(Color(red: 0.99, green: 0.965, blue: 0.90))
                    .shadow(color: .black.opacity(0.4), radius: 8, y: 3)
            }
            .padding(.horizontal, 10)
            .accessibilityElement(children: .contain)
        }
        private var said: some View {
            Text(verbatim: words).font(.subheadline.weight(.medium)).foregroundStyle(Color.slopEngraved)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("slop-problem")
        }
        @ViewBuilder private var button: some View {
            if let onPlan {
                Button(action: onPlan) {
                    Text(verbatim: Copy.plan.title).font(.subheadline.weight(.semibold)).foregroundStyle(Color.slopGold0)
                        .padding(.horizontal, 14).frame(minHeight: 36)
                        .background(Color.slopOx, in: Capsule())
                }
                .buttonStyle(CrewPressStyle())
                .accessibilityIdentifier("slop-plan")
            }
        }
    }

    /// How many more they can ask for, with the way to the plan after it where there is a plan to show.
    struct SlopLeft: View {
        let words: String
        var onPlan: (() -> Void)?

        var body: some View {
            if let onPlan {
                Button(action: onPlan) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) { said; way }
                        VStack(spacing: 4) { said; way }
                    }
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(words) \(Copy.plan.title)")
                .accessibilityIdentifier("slop-plan")
            } else {
                said
            }
        }
        private var said: some View { Text(verbatim: words).multilineTextAlignment(.center) }
        private var way: some View {
            HStack(spacing: 3) {
                Text(verbatim: Copy.plan.title).fontWeight(.semibold)
                Image(systemName: "chevron.right").imageScale(.small).fontWeight(.semibold)
            }
        }
    }

    /// Ways to say more about one or two words.
    struct SlopMore: View {
        let words: String
        let add: (String) -> Void

        var body: some View {
            ViewThatFits(in: .horizontal) {
                row
                ScrollView(.horizontal) { row }.scrollIndicators(.hidden)
            }
        }
        private var row: some View {
            HStack(spacing: 8) {
                tag("with", Copy.slop.ask.vagueWith(words: words))
                tag("in", Copy.slop.ask.vagueIn(words: words))
                tag("but", Copy.slop.ask.vagueBut(words: words))
            }
            .padding(.horizontal, 10).padding(.vertical, 2)
        }
        private func tag(_ word: String, _ title: String) -> some View {
            Button { add(word) } label: {
                Text(verbatim: title).font(.subheadline.weight(.semibold)).lineLimit(1)
                    .foregroundStyle(Color.slopEngraved)
                    .padding(.horizontal, 14).frame(minHeight: 38)
                    .background {
                        Capsule().fill(Color(red: 0.99, green: 0.965, blue: 0.90))
                            .shadow(color: .black.opacity(0.4), radius: 6, y: 2)
                    }
            }
            .buttonStyle(CrewPressStyle())
        }
    }

    // MARK: The foot of the whole poster

    /// Under the whole poster, once the prompt is typed: whom for and what on the plate on the frame, the switch and Make.
    struct SlopPosterFoot: View {
        let model: SlopPosterModel
        var onPlan: (() -> Void)?
        let onMake: () -> Void
        @Environment(\.colorScheme) private var scheme
        @Environment(\.dynamicTypeSize) private var text

        private var ask: SlopAskModel { model.ask }

        var body: some View {
            VStack(spacing: 14) {
                VStack(spacing: 16) {
                    plate
                    Toggle(isOn: Binding(get: { ask.showsWords }, set: { ask.showsWords = $0 })) {
                        Text(verbatim: model.crewName.map { Copy.slop.ask.showTo(crew: $0) } ?? Copy.slop.ask.show).font(.callout.weight(.medium))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .tint(Color.slopGold2)
                    .accessibilityIdentifier("slop-show")
                    make
                }
                .disabled(ask.isBlocked || ask.isOpening)
                VStack(spacing: 6) {
                    if let left = ask.left { SlopLeft(words: left, onPlan: onPlan) }
                    Text(verbatim: Copy.slop.ask.about).opacity(0.86).multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .font(.footnote)
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            }
            .padding(.horizontal, 18).padding(.bottom, 10)
            .foregroundStyle(Color.slopGold0)
            .background(alignment: .top) {
                VStack(spacing: 0) {
                    LinearGradient(
                        colors: [.slopGold3, .slopGold1, .slopGold2, .slopGold0, .slopGold3], startPoint: .leading,
                        endPoint: .trailing
                    )
                    .frame(height: 9)
                    (scheme == .dark ? Color.slopWallDark : Color.slopWall)
                }
                .padding(.top, 22)
                .ignoresSafeArea(edges: .bottom)
            }
        }

        private var make: some View {
            Button(action: onMake) {
                Text(verbatim: ask.isOpening ? Copy.slop.ask.making : Copy.slop.ask.make).font(.title3.weight(.semibold))
                    .lineLimit(1).minimumScaleFactor(0.7).padding(.horizontal, 18)
                    .foregroundStyle(Color.slopWallDark)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(Color(red: 0.99, green: 0.955, blue: 0.87).opacity(ask.canMake ? 1 : 0.5), in: Capsule())
            }
            .buttonStyle(CrewPressStyle())
            .accessibilityIdentifier("slop-make")
        }

        private var plate: some View {
            let hasCrews = !model.crews.isEmpty
            let crew = model.crewName ?? Copy.slop.ask.justMe
            let isWide = text.isAccessibilitySize || (hasCrews && crew.count > 16)
            let layout = isWide ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
            return layout {
                if hasCrews {
                    Menu { SlopCrewItems(model: model) } label: { part(crew, side: 13, isName: true) }
                        .accessibilityLabel(Copy.slop.ask.who)
                        .accessibilityValue(crew)
                        .accessibilityIdentifier("slop-crew")
                    rule.frame(width: isWide ? nil : 1, height: isWide ? 1 : nil)
                }
                HStack(spacing: 0) {
                    Menu { SlopSizeItems(ask: ask) } label: { part(geometry, side: hasCrews ? 13 : 22) }
                        .accessibilityLabel(Copy.slop.ask.size)
                        .accessibilityValue(geometry)
                        .accessibilityIdentifier("slop-size")
                    rule.frame(width: 1)
                    Menu { SlopLevelItems(ask: ask) } label: { part(ask.level.said, side: hasCrews ? 13 : 22) }
                        .accessibilityLabel(Copy.slop.ask.level)
                        .accessibilityValue(ask.level.said)
                        .accessibilityIdentifier("slop-level")
                }
            }
            // The smaller and the easier first, whichever way the menu opens.
            .menuOrder(.fixed)
            .buttonStyle(.plain)
            .font(.callout.weight(.semibold))
            .foregroundStyle(Color.slopEngraved)
            .fixedSize(horizontal: !isWide, vertical: true)
            .background { SlopBrass(corner: 9) }
        }
        private var geometry: String { Copy.common.geometry(cols: ask.size, rows: ask.size) }
        private var rule: some View { Rectangle().fill(Color.slopEngraved.opacity(0.35)) }
        /// A crew's name can take two lines, or three at the largest text. The other two are a word each.
        private func part(_ words: String, side: CGFloat, isName: Bool = false) -> some View {
            HStack(spacing: 5) {
                Text(verbatim: words).lineLimit(isName ? (text.isAccessibilitySize ? 3 : 2) : 1)
                    .minimumScaleFactor(isName ? 1 : 0.6).multilineTextAlignment(.center)
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 9, weight: .bold)).opacity(0.6)
            }
            .padding(.horizontal, side).padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: 48)
            .contentShape(Rectangle())
        }
    }
#endif
