// What a crew's link opens in the app: a sheet over whatever is on screen, with the crew's people and a
// place in gold for the reader, as an invitation opens in Apple Invites. Somebody signed out reads the
// same thing and signs in from the sheet, which then has Join in place of the sign-in buttons.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The ways to sign in from a crew's link, while nobody is signed in.
public struct CrewLinkSignIn {
    let isBusy: Bool
    let onApple: () -> Void
    let onDiscord: () -> Void
    /// Every other way is on Welcome, under the sheet.
    let onOther: () -> Void

    public init(
        isBusy: Bool, onApple: @escaping () -> Void, onDiscord: @escaping () -> Void,
        onOther: @escaping () -> Void
    ) {
        self.isBusy = isBusy
        self.onApple = onApple
        self.onDiscord = onDiscord
        self.onOther = onOther
    }
}

public struct CrewLinkSheet: View {
    @State private var model: CrewLinkModel
    private let signIn: CrewLinkSignIn?
    /// They are in: go to the crew's page.
    private let onJoined: (String) -> Void
    private let onClose: () -> Void
    @State private var joins = 0
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    public init(
        token: CrewToken, crews: CrewsModel, signIn: CrewLinkSignIn?, onJoined: @escaping (String) -> Void,
        onClose: @escaping () -> Void
    ) {
        _model = State(initialValue: CrewLinkModel(token: token, crews: crews))
        self.signIn = signIn
        self.onJoined = onJoined
        self.onClose = onClose
    }

    public var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .task { await model.load() }
            .sensoryFeedback(.success, trigger: joins)
            #if os(iOS)
                .presentationDetents([isShort ? .medium : .large])
                .presentationDragIndicator(.visible)
            #endif
    }

    /// Two lines and a button do not need the whole screen.
    private var isShort: Bool {
        if type.isAccessibilitySize { return false }
        switch model.link {
        case .replaced, .notFound, .denied, .failed: return true
        case .loading, .open: return false
        }
    }

    @ViewBuilder private var content: some View {
        let words = Copy.crews.link.self
        switch model.link {
        case .loading:
            ProgressView().accessibilityLabel(Text(verbatim: words.loading))
        case .open(let view): invitation(view)
        case .replaced: ending(words.replaced.title, words.replaced.body)
        case .notFound: ending(words.notFound.title, words.notFound.body)
        case .denied: ending(words.denied.title, words.denied.body)
        case .failed(let failure):
            CrewNothingHere(
                title: words.failed.title, line: CrewWords.whyNot(failure), button: Copy.crews.retry
            ) { Task { await model.load() } }
        }
    }

    private func ending(_ title: String, _ line: String) -> some View {
        CrewNothingHere(title: title, line: line, button: Copy.crews.link.home, action: onClose)
    }

    private func invitation(_ view: CrewLinkView) -> some View {
        let words = Copy.crews.link.self
        return ScrollView {
            VStack(spacing: 14) {
                CrewTable(
                    chairs: CrewLinkModel.chairs(view), you: view.full ? nil : CrewLinkModel.you,
                    size: type.isAccessibilitySize ? 200 : 300, showsNames: view.people.count < 7
                ) {}
                .accessibilityHidden(true)
                .padding(.top, 22)
                Text(verbatim: view.full ? words.full.title : words.title).font(.title2.bold())
                    .accessibilityAddTraits(.isHeader)
                Text(verbatim: CrewLinkModel.line(view)).font(.body)
                Text(verbatim: view.full ? words.full.body : words.reach).font(.footnote)
                    .foregroundStyle(ground.crewQuiet)
            }
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .multilineTextAlignment(.center)
            .padding(.horizontal, 24).padding(.bottom, 12)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) { answers(view) }
    }

    private func answers(_ view: CrewLinkView) -> some View {
        let words = Copy.crews.link.self
        return VStack(spacing: 10) {
            if let problem = model.problem {
                Text(verbatim: problem).font(.subheadline.weight(.medium)).multilineTextAlignment(.center)
                    .foregroundStyle(Color(rgb: ground.tokens.ink)).onAppear { AccessibilityNotification.Announcement(problem).post() }
            }
            if signIn == nil {
                CrewMainButton(view.full ? words.full.goIn : words.join, isBusy: model.isJoining) {
                    Task {
                        guard let crewId = await model.join() else { return }
                        joins += 1
                        onJoined(crewId)
                    }
                }
                CrewOtherButton(words.notNow, action: onClose)
            } else if let signIn {
                Text(verbatim: view.full ? words.full.signIn : words.needsAccount).font(.subheadline)
                    .multilineTextAlignment(.center).foregroundStyle(Color(rgb: ground.tokens.ink))
                let ways = Copy.arrival.welcome.self
                CrewMainButton(
                    ways.continueWith(provider: "apple"), isBusy: signIn.isBusy, action: signIn.onApple)
                CrewMainButton(
                    ways.continueWith(provider: "discord"), isBusy: signIn.isBusy, action: signIn.onDiscord)
                CrewOtherButton(ways.anotherWay, action: signIn.onOther)
            }
        }
        .padding(.horizontal, 24).padding(.vertical, 12)
        .background(Color(rgb: ground.tokens.canvas))
    }
}
