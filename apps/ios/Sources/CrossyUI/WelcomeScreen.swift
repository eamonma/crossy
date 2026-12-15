// The cold open (EXPERIENCE.md §2 moment 1, §3 Welcome): no tour, no carousel. Crosstopher opens
// it, the Porthole (docs/design/brand.md, 2026-12-14): his portrait crop behind a round window in
// the middle of the page, the gold seat a lit column at the rim beside him. He is asleep when the
// screen appears, wakes once and looks at the gold, then watches it and blinks now and then
// (WelcomeWake). He is live to touch (CrosstopherTouch): his eyes follow a finger anywhere, so a
// finger on a key makes him watch you choose; a tap on him gets eyes only; the phone's tilt drifts
// his gaze. Body still, always. The ways in are round keys set into the window's lower rim, Apple
// at the foot; the name, once, as the brand wordmark under them; Privacy and Terms at the foot.
// Reduce Motion shows him awake and still. Auth failure returns here with a plain retry, and the
// unconfigured build states itself in one sentence, never a crash, never a dead end (the fixture
// path is how a keyless build still walks the journey).

import CrossyCopy
import CrossyDesign
import SwiftUI

#if os(iOS)
    import UIKit
#endif

/// What the Welcome screen can be showing, plain data the composition root maps
/// from the auth session's phase.
public enum WelcomeState: Equatable, Sendable {
    /// Signed out, ready to continue.
    case ready
    /// The web sheet is up (or the exchange is in flight): the frame stays quiet.
    case authenticating
    /// The plain retry (EXPERIENCE.md §3): one sentence, the same button.
    case failed
    /// The config slots are empty in this build: one honest sentence.
    case unconfigured
}

/// How the "Continue another way" sheet answers the session landing in `.failed`. A magic
/// link tapped in Mail completes behind the sheet, and Welcome's own failed line sits under
/// the medium detent, so the sheet must surface the failure where the person is: inline on
/// the email step (the code there is the link's own), or by stepping aside from its root list
/// so Welcome's line shows. The sheet's own code verify already writes the same inline line,
/// so the inline answer is idempotent for it.
enum AnotherWayFailure: Equatable {
    case none
    case inline
    case dismiss

    static func reaction(to state: WelcomeState, sheetAtRoot: Bool) -> AnotherWayFailure {
        guard state == .failed else { return .none }
        return sheetAtRoot ? .dismiss : .inline
    }
}

public struct WelcomeScreen: View {
    private let state: WelcomeState
    private let onContinueApple: () -> Void
    private let onContinueDiscord: () -> Void
    private let onContinueHisbaan: () -> Void
    private let sendEmailOTP: (String) async throws -> Void
    private let verifyEmailOTP: (String, String) async throws -> Void
    private let onOpenLegal: (LegalPage) -> Void
    /// The hidden captcha web view, built by the composition root (WebKit lives in the
    /// app target, AD-2: the CameraScan/SafariSheet precedent). It renders nothing in the
    /// calm case (invisible Turnstile) and reveals itself in place only on a forced
    /// interactive challenge. Type-erased to keep WelcomeScreen non-generic (it holds a
    /// static wordmark; a generic type could not). Placed inside the code pane so a
    /// revealed challenge appears where the person is looking; the fixture and previews
    /// pass an empty view (no captcha).
    private let captchaView: () -> AnyView

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    /// Where his wake stands (WelcomeWake): asleep when the screen appears.
    @State private var liveMoment: WelcomeWake.Moment = .asleep
    /// Holds his wake at one moment (the Crosstopher lab's stills); nil runs it live.
    private let heldMoment: WelcomeWake.Moment?
    /// Which provider button the person tapped, so the spinner shows on that one alone
    /// while both disable (the other button was not the one that started the sheet). Reset
    /// when the phase leaves authenticating (a canceled or failed leg returns here, and the
    /// spinner must not linger on the wrong button).
    @State private var pending: AccountProvider?
    /// The "Continue another way" sheet's presentation. Sign-in completion is observed
    /// through the phase (the shell swaps away from Welcome), so this only needs to fall
    /// on a hand dismiss or a hisbaan hand-off (the sheet dismisses itself, then the web
    /// leg raises).
    @State private var showAnotherWay = false
    /// His touch: a finger followed, a poke answered, the phone's tilt (CrosstopherTouch).
    @State private var engine = CrosstopherTouchEngine()
    #if os(iOS)
        @State private var haptic = UIImpactFeedbackGenerator(style: .light)
    #endif
    @Environment(\.scenePhase) private var scenePhase
    /// Apple's key grows with Dynamic Type, to PortholeLayout's cap.
    @ScaledMetric(relativeTo: .body) private var keySize: CGFloat = PortholeLayout.baseKey
    @ScaledMetric(relativeTo: .footnote) private var quietSize: CGFloat = 14
    @ScaledMetric(relativeTo: .caption) private var legalSize: CGFloat = 12

    public init(
        state: WelcomeState,
        onContinueApple: @escaping () -> Void,
        onContinueDiscord: @escaping () -> Void,
        onContinueHisbaan: @escaping () -> Void = {},
        sendEmailOTP: @escaping (String) async throws -> Void = { _ in },
        verifyEmailOTP: @escaping (String, String) async throws -> Void = { _, _ in },
        onOpenLegal: @escaping (LegalPage) -> Void,
        captchaView: @escaping () -> AnyView = { AnyView(EmptyView()) },
        heldMoment: WelcomeWake.Moment? = nil
    ) {
        self.heldMoment = heldMoment
        self.state = state
        self.onContinueApple = onContinueApple
        self.onContinueDiscord = onContinueDiscord
        self.onContinueHisbaan = onContinueHisbaan
        self.sendEmailOTP = sendEmailOTP
        self.verifyEmailOTP = verifyEmailOTP
        self.onOpenLegal = onOpenLegal
        self.captchaView = captchaView
    }

    private var ground: GridGround {
        colorScheme == .dark ? .observatory : .studio
    }

    public var body: some View {
        GeometryReader { geo in
            let layout = PortholeLayout.make(
                size: geo.size, top: geo.safeAreaInsets.top, bottom: geo.safeAreaInsets.bottom,
                key: keySize)
            ZStack(alignment: .topLeading) {
                window(layout)
                    .frame(width: layout.window.width, height: layout.window.height)
                    .position(x: layout.window.midX, y: layout.window.midY)
                if state == .unconfigured {
                    Text(verbatim: Copy.arrival.welcome.unconfigured)
                        .font(.system(size: quietSize))
                        .foregroundStyle(Color(rgb: ground.tokens.number))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 32)
                        .frame(width: geo.size.width)
                        .position(x: layout.window.midX, y: layout.centre(.apple).y + layout.key)
                } else {
                    ForEach(PortholeLayout.Key.allCases, id: \.self) { key in
                        keyButton(key, layout: layout)
                            .position(layout.centre(key))
                    }
                }
                wordmark
                    .position(
                        x: layout.window.midX,
                        y: layout.wordmarkTop + BrandWordmark.size.height * wordmarkScale / 2)
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            .overlay(alignment: .bottom) {
                footer
                    .padding(.horizontal, 32)
                    .padding(.bottom, geo.safeAreaInsets.bottom + 20)
            }
        }
        .ignoresSafeArea(.container)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        // VoiceOver: the name (a heading), then the keys, Apple first, then the legal links.
        .accessibilityElement(children: .contain)
        // A finger anywhere is something for him to look at; a quick tap on him is a poke.
        .simultaneousGesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .global)
                .onChanged { value in
                    #if os(iOS)
                        haptic.prepare()
                    #endif
                    engine.touch(at: value.location, now: Self.now)
                }
                .onEnded { value in
                    if engine.lift(at: value.location, now: Self.now) {
                        #if os(iOS)
                            haptic.impactOccurred(intensity: engine.tuning.haptic)
                        #endif
                    }
                }
        )
        .onChange(of: stillOrReduced, initial: true) { _, still in engine.reduce = still }
        .onChange(of: moment, initial: true) { _, m in engine.moment = m }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { engine.stopMotion() }
        }
        .onDisappear { engine.stopMotion() }
        // Once per appearance: asleep, a beat, he wakes and looks at the gold. The rig eases
        // between the moments; this only says when each begins.
        .task {
            guard heldMoment == nil, !systemReduceMotion else { return }
            var clock: TimeInterval = 0
            for (moment, at) in WelcomeWake.beats {
                try? await Task.sleep(for: .seconds(at - clock))
                if Task.isCancelled { return }
                clock = at
                liveMoment = moment
            }
        }
        // The secondary methods (roadmap I3b): a native sheet, medium detent, its own
        // NavigationStack. Sign-in completion is observed from the phase (the shell
        // swaps this whole screen away), so nothing here dismisses on success; the
        // sheet only closes on a hand dismiss or when hisbaan hands off to the web leg.
        .sheet(isPresented: $showAnotherWay) {
            ContinueAnotherWaySheet(
                ground: ground,
                state: state,
                onContinueHisbaan: {
                    // Dismiss first, then raise the web leg: the same read as a
                    // primary button, and the spinner shows on the Welcome frame the
                    // sheet melts back to (state drives to .authenticating).
                    showAnotherWay = false
                    onContinueHisbaan()
                },
                sendEmailOTP: sendEmailOTP,
                verifyEmailOTP: verifyEmailOTP,
                captchaView: captchaView)
                .presentationDetents([.medium])
                .presentationDragIndicator(.visible)
        }
        .onChange(of: state) { _, newState in
            if newState != .authenticating { pending = nil }
        }
    }

    private static var now: Double { Date().timeIntervalSinceReferenceDate }

    /// Where his wake stands: held (stills), awake at once under Reduce Motion, else live.
    private var moment: WelcomeWake.Moment {
        heldMoment ?? (systemReduceMotion ? .watching : liveMoment)
    }

    /// Stills and Reduce Motion hold him still: no following, no tilt, no blinks.
    private var stillOrReduced: Bool { heldMoment != nil || systemReduceMotion }

    private var wordmarkScale: CGFloat { PortholeLayout.wordmarkType / BrandWordmark.typeSize }

    // MARK: - The window

    /// His portrait crop (`scene-tall`) behind a round window: the plate at the window's width,
    /// his face just above its centre, the gold column cut by the rim at his right. A hairline
    /// where glass meets wall, and a soft shadow, so the window reads as set into the page.
    private func window(_ layout: PortholeLayout) -> some View {
        let dark = colorScheme == .dark
        return CrosstopherTouchView(
            setName: WelcomeWake.plateSet, engine: engine,
            place: { size in
                let w = size.width * 1.04
                let h = w / 0.8
                return CGRect(x: -size.width * 0.06, y: -h * 0.17, width: w, height: h)
            }
        )
        .background(Color(rgb: CrosstopherView.grout[dark ? .dark : .light]!))
        .clipShape(Circle())
        .overlay(
            Circle().strokeBorder(
                Color(rgb: ground.tokens.ink).opacity(dark ? 0.5 : 0.14), lineWidth: 1)
        )
        .shadow(color: .black.opacity(dark ? 0.5 : 0.10), radius: 24, y: 14)
    }

    // MARK: - The name

    /// The name, once: the brand wordmark (BrandWordmark, Harfang outlined) at 40 pt type, in the
    /// ground's ink by its image set's appearance. Never scaled by Dynamic Type: it is the logo.
    /// VoiceOver reads it as the name, a heading, first.
    private var wordmark: some View {
        Image(BrandWordmark.assetName, bundle: BrandWordmark.bundle)
            .resizable()
            .frame(
                width: BrandWordmark.size.width * wordmarkScale,
                height: BrandWordmark.size.height * wordmarkScale)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(BrandWordmark.accessibilityLabel)
            .accessibilityAddTraits(.isHeader)
            .accessibilitySortPriority(PortholeLayout.headingPriority)
    }

    // MARK: - The keys

    /// One key set into the rim: a circle on a ring of the page's own colour. Apple is black on a
    /// light ground and white on a dark one (HIG, Sign in with Apple: a logo-only button may be
    /// circular; its logo and background black or white), Discord is Blurple with Discord's
    /// symbol in white (discord.com/branding), another way a keyline with an envelope. Logo-only,
    /// so each carries its full title for VoiceOver. A leg in flight spins on its key and stills
    /// the rest.
    private func keyButton(_ key: PortholeLayout.Key, layout: PortholeLayout) -> some View {
        let size = layout.size(key)
        let dark = colorScheme == .dark
        let provider: AccountProvider? =
            switch key {
            case .apple: .apple
            case .discord: .discord
            case .anotherWay: nil
            }
        let spinning = provider.map { showsSpinner(for: $0) } ?? false
        let fill: Color =
            switch key {
            case .apple: dark ? .white : .black
            case .discord: Self.blurple
            case .anotherWay: Color(rgb: ground.tokens.canvas)
            }
        let glyph: Color =
            switch key {
            case .apple: dark ? .black : .white
            case .discord: .white
            case .anotherWay: Color(rgb: ground.tokens.ink)
            }
        return Button {
            switch key {
            case .apple:
                pending = .apple
                onContinueApple()
            case .discord:
                pending = .discord
                onContinueDiscord()
            case .anotherWay:
                showAnotherWay = true
            }
        } label: {
            ZStack {
                Circle().fill(fill)
                if key == .anotherWay {
                    Circle().strokeBorder(Color(rgb: ground.tokens.ink).opacity(0.22), lineWidth: 1)
                }
                if spinning {
                    ProgressView().tint(glyph)
                } else {
                    switch key {
                    case .apple:
                        // Stands in for Apple's logo-only artwork (Apple Design Resources), which
                        // replaces it before release.
                        Image(systemName: "apple.logo")
                            .font(.system(size: size * 0.4, weight: .medium))
                            .offset(y: -size * 0.02)
                    case .discord:
                        Image(Self.discordSymbol, bundle: .module)
                            .resizable()
                            .scaledToFit()
                            .frame(height: size * 0.3)
                    case .anotherWay:
                        Image(systemName: "envelope")
                            .font(.system(size: size * 0.3))
                    }
                }
            }
            .foregroundStyle(glyph)
            .frame(width: size, height: size)
            .padding(PortholeLayout.ring)
            .background(Circle().fill(Color(rgb: ground.tokens.canvas)))
            .shadow(color: .black.opacity(dark ? 0.4 : 0.12), radius: 6, y: 3)
            .contentShape(Circle())
        }
        .buttonStyle(KeyPressStyle())
        .opacity(state == .authenticating && !spinning ? 0.45 : 1)
        .disabled(state == .authenticating)
        .accessibilityLabel(Text(verbatim: key.label))
        .accessibilitySortPriority(key.readingPriority)
    }

    static let blurple = Color(rgb: CrossyDesign.RGBColor(0x5865F2))
    /// Discord's symbol, white, Discord's own file unedited (Resources/Brand.xcassets).
    static let discordSymbol = "DiscordSymbol"

    // MARK: - The foot

    /// The plain retry after a failed leg, then Privacy and Terms, at the foot.
    private var footer: some View {
        VStack(spacing: 10) {
            if state == .failed {
                Text(verbatim: Copy.arrival.welcome.signInFailed)
                    .font(.system(size: quietSize))
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            legalFooter
        }
        .accessibilitySortPriority(PortholeLayout.legalPriority)
    }

    /// The quiet legal pair, visible before any sign-in intent. Buttons, not Links:
    /// each reports its page through onOpenLegal and the composition root presents
    /// an in-app Safari sheet, which keeps the person in the flow (App Review
    /// guideline 5.1.1 expects the policy reachable without leaving the app) and is
    /// no dead end (the system sheet carries its own Done button and Safari chrome).
    private var legalFooter: some View {
        HStack(spacing: 6) {
            legalButton(Copy.common.legal.privacy, page: .privacy)
            Text(verbatim: Copy.arrival.welcome.legalSeparator)
                .font(.system(size: legalSize))
                .foregroundStyle(Color(rgb: ground.tokens.number).opacity(0.7))
                .accessibilityHidden(true)
            legalButton(Copy.common.legal.terms, page: .terms)
        }
    }

    private func legalButton(_ label: String, page: LegalPage) -> some View {
        Button {
            onOpenLegal(page)
        } label: {
            Text(verbatim: label)
                .font(.system(size: legalSize))
                .foregroundStyle(Color(rgb: ground.tokens.number).opacity(0.7))
                .frame(minHeight: 32)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func showsSpinner(for provider: AccountProvider) -> Bool {
        state == .authenticating && pending == provider
    }
}

/// A key's press: 0.97 and back, 150 ms ease-out.
private struct KeyPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

// MARK: - Continue another way (roadmap I3b)

/// The secondary-methods sheet: a small NavigationStack behind the "Continue another
/// way" affordance. Root is two rows (Email, Hisbaan); Email pushes the address step,
/// then the code step. Hisbaan hands off to the web leg (the parent dismisses this
/// sheet, then raises ASWebAuth, so the read matches a primary button). Sign-in
/// COMPLETION is not this sheet's job: the phase flips to signed in and the whole
/// Welcome screen (this sheet with it) swaps to the shell, exactly as Apple and
/// Discord do. This holds only the local send/verify sub-state.
private struct ContinueAnotherWaySheet: View {
    let ground: GridGround
    /// Welcome's state, so a magic-link failure behind the sheet surfaces here
    /// (AnotherWayFailure).
    let state: WelcomeState
    let onContinueHisbaan: () -> Void
    let sendEmailOTP: (String) async throws -> Void
    let verifyEmailOTP: (String, String) async throws -> Void
    /// The hidden captcha web view, forwarded to the email leg (only the email step
    /// mints a token). Opaque to CrossyUI (WebKit lives in the app target).
    let captchaView: () -> AnyView

    /// The one thing this stack can push: the email leg. The address-then-code
    /// transition lives inside that view (one view keeps the address in hand across a
    /// resend), so the route needs no payload.
    private enum Step: Hashable {
        case email
    }

    @State private var path: [Step] = []
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack(path: $path) {
            List {
                NavigationLink(value: Step.email) {
                    Label(
                        Copy.arrival.welcome.continueWith(provider: AccountProvider.email.code),
                        systemImage: "envelope")
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                }
                Button {
                    onContinueHisbaan()
                } label: {
                    Label(
                        Copy.arrival.welcome.continueWith(provider: AccountProvider.hisbaan.code),
                        systemImage: "person.badge.key")
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                }
            }
            .navigationTitle(Copy.arrival.welcome.anotherWayTitle)
            #if os(iOS)
                .listStyle(.insetGrouped)
                .navigationBarTitleDisplayMode(.inline)
            #endif
            .navigationDestination(for: Step.self) { _ in
                EmailFlowView(
                    ground: ground,
                    state: state,
                    sendEmailOTP: sendEmailOTP,
                    verifyEmailOTP: verifyEmailOTP,
                    captchaView: captchaView)
            }
        }
        .tint(Color(rgb: ground.tokens.ink))
        .onChange(of: state) { _, newState in
            if AnotherWayFailure.reaction(to: newState, sheetAtRoot: path.isEmpty) == .dismiss {
                dismiss()
            }
        }
    }
}

/// The email leg inside the sheet: address then code, one view owning the two
/// sub-states so a resend keeps the same email in hand. Send and verify are the
/// injected closures (they reach AuthSession through the composition root); this view
/// owns only the calm in-flight and error states. Verify is disabled while a verify is
/// in flight (the flag in the brief: a double verify silently no-ops in the state
/// machine, so re-entrancy is prevented here, not detected by a throw).
private struct EmailFlowView: View {
    let ground: GridGround
    /// Welcome's state: a magic link failing behind the sheet shows on this step.
    let state: WelcomeState
    let sendEmailOTP: (String) async throws -> Void
    let verifyEmailOTP: (String, String) async throws -> Void
    /// The hidden Turnstile web view (app-target owned), type-erased. It sits in the code
    /// pane from the first send onward so a forced interactive challenge can reveal itself
    /// in place; in the calm case it renders nothing and takes no space. sendEmailOTP
    /// mints the token behind this closure, so this view stays token-blind.
    let captchaView: () -> AnyView

    /// The digits the OTP carries. Supabase is configured for an 8-digit code, so the
    /// field caps and the verify gate both count to this (a stale 6 would reject valid
    /// codes and mislead the copy). Sourced from the one public constant so the field,
    /// the gate, and the copy never drift apart.
    static var codeLength: Int { ArrivalCopy.emailOTPCodeLength }

    /// Where the email leg stands. `codeSent` carries no data (the email lives in its
    /// own field), it just gates which pane shows.
    private enum Phase: Equatable {
        case address
        case sending
        case codeSent
        case verifying
    }

    /// The resend cooldown, so a person can retry a lost code without spamming the send.
    private static let resendCooldown = 30

    @State private var email = ""
    @State private var code = ""
    @State private var phase: Phase = .address
    @State private var errorText: String?
    @State private var resendRemaining = 0
    /// The wall-clock deadline the cooldown counts down to (see startResendCooldown).
    @State private var resendUntil: Date?
    /// True from the instant Resend is tapped until its send leg settles, so the
    /// control disables and shows feedback right away (the token fetch plus the send
    /// take a beat, and a filled cooldown then takes over).
    @State private var resending = false
    @FocusState private var focus: Field?
    @Environment(\.scenePhase) private var scenePhase

    private enum Field {
        case email
        case code
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            if phase == .codeSent || phase == .verifying {
                codePane
            } else {
                addressPane
            }
            // The hidden captcha web view lives at the pane level (not inside either
            // pane) so it stays mounted across the address to code switch: a send fired
            // from the address pane can still reveal a challenge here, and a resend from
            // the code pane reuses the same widget. It renders nothing and takes no space
            // in the calm case; on a forced challenge it reveals itself and grows. The
            // fixture and previews pass an empty view, so this is inert there.
            captchaView()
            Spacer()
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        .navigationTitle(
            phase == .codeSent || phase == .verifying
                ? Copy.arrival.code.title : Copy.arrival.email.title)
        #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
        #endif
        .onChange(of: scenePhase) { _, newPhase in
            // The cooldown deadline is wall-clock, so recompute on foreground: a
            // countdown that elapsed while the app was backgrounded shows as cleared
            // right away instead of resuming from where it froze.
            if newPhase == .active { refreshResendRemaining() }
        }
        .onChange(of: state) { _, newState in
            if AnotherWayFailure.reaction(to: newState, sheetAtRoot: false) == .inline {
                if phase == .verifying { phase = .codeSent }
                errorText = Copy.arrival.code.error.verifyFailed
            }
        }
    }

    // MARK: - Address pane

    private var addressPane: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(verbatim: Copy.arrival.email.hint)
                .font(.system(size: 14))
                .foregroundStyle(Color(rgb: ground.tokens.number))
            TextField(Copy.arrival.email.placeholder, text: $email)
                .textFieldStyle(.plain)
                .font(.system(size: 16))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .autocorrectionDisabled()
                .submitLabel(.send)
                .focused($focus, equals: .email)
                .onSubmit { Task { await send() } }
                #if os(iOS)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .textContentType(.emailAddress)
                #endif
                .padding(.vertical, 16)
                .padding(.horizontal, 18)
                .modifier(ChromeGlassSurface(cornerRadius: ChromeLayout.barCornerRadius))
            if let errorText {
                errorLine(errorText)
            }
            actionButton(
                title: Copy.arrival.email.send,
                inFlight: phase == .sending,
                enabled: canSend
            ) {
                Task { await send() }
            }
        }
        .onAppear { focus = .email }
    }

    // MARK: - Code pane

    private var codePane: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(verbatim: Copy.arrival.code.hint(email: email))
                .font(.system(size: 14))
                .foregroundStyle(Color(rgb: ground.tokens.number))
            TextField(Copy.arrival.code.placeholder, text: $code)
                .textFieldStyle(.plain)
                .font(.system(size: 20, weight: .medium, design: .monospaced))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .multilineTextAlignment(.center)
                .focused($focus, equals: .code)
                .onChange(of: code) { _, new in
                    // Numeric only, capped at the OTP length (Supabase's 8 digits): the
                    // field stays a clean OTP field without a custom keypad (native
                    // numberPad, plain filtering).
                    let digits = new.filter { $0.isNumber }
                    code = String(digits.prefix(Self.codeLength))
                }
                #if os(iOS)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                #endif
                .padding(.vertical, 16)
                .padding(.horizontal, 18)
                .modifier(ChromeGlassSurface(cornerRadius: ChromeLayout.barCornerRadius))
            if let errorText {
                errorLine(errorText)
            }
            actionButton(
                title: Copy.arrival.code.verify,
                inFlight: phase == .verifying,
                enabled: canVerify
            ) {
                Task { await verify() }
            }
            resendControl
        }
        .onAppear { focus = .code }
    }

    /// Resend with a cooldown: live while counting down (a plain caption), a button once
    /// it clears. A resend just runs the send leg again with the same address.
    @ViewBuilder
    private var resendControl: some View {
        if resending {
            HStack(spacing: 6) {
                ProgressView().controlSize(.small)
                Text(verbatim: Copy.arrival.code.resending)
            }
            .font(.system(size: 13))
            .foregroundStyle(Color(rgb: ground.tokens.number).opacity(0.8))
        } else if resendRemaining > 0 {
            Text(verbatim: Copy.arrival.code.resendIn(seconds: resendRemaining))
                .font(.system(size: 13))
                .foregroundStyle(Color(rgb: ground.tokens.number).opacity(0.8))
        } else {
            Button(Copy.arrival.code.resend) {
                Task { await resend() }
            }
            .font(.system(size: 13))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .disabled(phase == .verifying)
        }
    }

    // MARK: - Pieces

    private func errorLine(_ text: String) -> some View {
        Text(verbatim: text)
            .font(.system(size: 13))
            .foregroundStyle(Color(rgb: ground.tokens.number))
    }

    /// One filled action button, calm and consistent across the two steps: the label,
    /// or a spinner while its leg is in flight. Disabled state carries the same reasons
    /// the two panes gate on.
    private func actionButton(
        title: String,
        inFlight: Bool,
        enabled: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            ZStack {
                Text(verbatim: title)
                    .font(.system(size: 16, weight: .semibold))
                    .opacity(inFlight ? 0 : 1)
                if inFlight {
                    ProgressView().tint(Color(rgb: ground.tokens.ink))
                }
            }
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .frame(maxWidth: .infinity)
            .frame(height: ChromeLayout.barHeight)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        // Liquid Glass, the same material as the Apple and Discord capsules. Glass
        // carries no fill, so a disabled step dims the whole capsule.
        .modifier(ChromeGlassSurface(cornerRadius: ChromeLayout.barCornerRadius))
        .opacity(enabled ? 1 : 0.4)
        .disabled(!enabled)
    }

    // MARK: - Gating

    private var canSend: Bool {
        phase != .sending && email.contains("@") && !email.hasSuffix("@")
    }

    private var canVerify: Bool {
        // Disabled while a verify is in flight (the re-entrancy flag: a second verify
        // no-ops in the state machine, so it must be blocked here, not caught later).
        // The code is complete at the OTP length (Supabase's 8 digits).
        phase != .verifying && code.count == Self.codeLength
    }

    // MARK: - Legs

    private func send() async {
        guard canSend else { return }
        errorText = nil
        phase = .sending
        do {
            try await sendEmailOTP(email)
            phase = .codeSent
            focus = .code
            startResendCooldown()
        } catch {
            phase = .address
            errorText = Copy.arrival.email.error.sendFailed
        }
    }

    private func resend() async {
        // Disable and show feedback the instant it is tapped: the guard blocks a second
        // run, and resending stays true across the token fetch and the send.
        guard !resending else { return }
        resending = true
        errorText = nil
        defer { resending = false }
        do {
            try await sendEmailOTP(email)
            startResendCooldown()
        } catch {
            errorText = Copy.arrival.email.error.sendFailed
        }
    }

    private func verify() async {
        guard canVerify else { return }
        errorText = nil
        phase = .verifying
        do {
            try await verifyEmailOTP(email, code)
            // Success flips the phase to signed in; the sheet swaps away with the
            // whole Welcome screen, so nothing here dismisses. Stay in .verifying so
            // the button keeps its spinner through that swap.
        } catch {
            phase = .codeSent
            errorText = Copy.arrival.code.error.verifyFailed
        }
    }

    /// Anchor the cooldown to a wall-clock deadline so backgrounding the app never
    /// freezes it: the per-second tick and a return to the foreground both recompute
    /// the remaining seconds from `resendUntil` rather than decrementing a counter.
    private func startResendCooldown() {
        resendUntil = Date().addingTimeInterval(Double(Self.resendCooldown))
        refreshResendRemaining()
        Task {
            while resendRemaining > 0 {
                try? await Task.sleep(for: .seconds(1))
                refreshResendRemaining()
            }
        }
    }

    private func refreshResendRemaining() {
        guard let until = resendUntil else {
            resendRemaining = 0
            return
        }
        resendRemaining = max(0, Int(until.timeIntervalSinceNow.rounded(.up)))
    }
}

#Preview("Welcome, Studio") {
    WelcomeScreen(
        state: .ready, onContinueApple: {}, onContinueDiscord: {}, onOpenLegal: { _ in })
}

#Preview("Welcome, authenticating, Studio") {
    WelcomeScreen(
        state: .authenticating, onContinueApple: {}, onContinueDiscord: {},
        onOpenLegal: { _ in })
}

#Preview("Welcome, failed, Observatory") {
    WelcomeScreen(
        state: .failed, onContinueApple: {}, onContinueDiscord: {}, onOpenLegal: { _ in }
    )
    .preferredColorScheme(.dark)
}

// The secondary-methods sheet in isolation (the two rows, then the email leg). The
// stubbed send always succeeds so the code pane is reachable on device; verify always
// fails so the calm error copy is judgeable without a live server.
#Preview("Continue another way, Studio") {
    Color(rgb: GridGround.studio.tokens.canvas)
        .ignoresSafeArea()
        .sheet(isPresented: .constant(true)) {
            ContinueAnotherWaySheet(
                ground: .studio,
                state: .ready,
                onContinueHisbaan: {},
                sendEmailOTP: { _ in },
                verifyEmailOTP: { _, _ in throw CancellationError() },
                captchaView: { AnyView(EmptyView()) })
                .presentationDetents([.medium])
                .presentationDragIndicator(.visible)
        }
}
