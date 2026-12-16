// Show on a TV (PROTOCOL.md §12b), the sheet the share menu's row opens. The Join panel's grammar
// (JoinCodeScreen), reused: a camera window that scans the TV's QR, the code field under it, one
// line for the result, the button, and below them the room's TVs with Disconnect. Either way in
// works: a scan reads the QR's `/tv/{code}` link (ScreenCode), fills the field and sends, one try
// per scanned code; typing sends on the button. The field starts empty every time and is filled
// only by the member's own typing or this sheet's own scanner.
//
// The camera is the app target's (AD-2), handed in through RoomScreens.scanner. While the field is
// focused the window shrinks to a strip above the keyboard and keeps scanning, as Join's does. A
// refused or absent camera (the simulator has none) gives way to Join's one plain sentence, in a
// short window, the field still beneath. Without a scanner at all (the macOS host, previews) the
// sheet is the field alone.
//
// Chrome carries no colour of its own (DESIGN.md §3): ink and the ground's quiet tones. The result
// and each refusal are spoken as they land.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The sheet's pinned geometry.
enum ShowOnTVLayout {
    /// The camera window at rest, while typing, and when it only holds the denied sentence.
    static let viewportHeight: CGFloat = 240
    static let viewportCompactHeight: CGFloat = 120
    static let viewportDeniedHeight: CGFloat = 120
    static let cornerRadius: CGFloat = 24
    static let fieldHeight: CGFloat = 64
    /// The field's soft limit: a pasted QR link fits, a novel does not.
    static let fieldMaxLength = 64
}

@available(iOS 17.0, macOS 14.0, *)
struct ShowOnTVSheet: View {
    let screens: RoomScreens
    let ground: GridGround

    @State private var scanState: JoinScanState
    @State private var code = ""
    /// The last code a scan tried: a QR held in front of the lens is sent once.
    @State private var scanned: String?
    /// The sheet itself is emptying the field after an accepted code: not the member's edit, so
    /// the result stays.
    @State private var clearing = false
    @FocusState private var fieldFocused: Bool

    init(screens: RoomScreens, ground: GridGround) {
        self.screens = screens
        self.ground = ground
        _scanState = State(initialValue: screens.scanner == nil ? .none : .probing)
    }

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { Color(rgb: ground.tokens.number) }
    private var canSend: Bool {
        !code.unicodeScalars.allSatisfy { $0 == " " || $0 == "\n" || $0 == "\t" } && !screens.busy
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                Text(verbatim: Copy.remote.tv.show)
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(ink)
                    .accessibilityAddTraits(.isHeader)
                    .padding(.top, 30)

                Text(verbatim: Copy.remote.tv.codeHint)
                    .font(.system(size: 14))
                    .foregroundStyle(quiet)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 32)
                    .padding(.top, 6)

                if scanState != .none {
                    viewport
                        .padding(.horizontal, 24)
                        .padding(.top, 20)
                    if scanState == .live {
                        Text(verbatim: Copy.join.typeInstead)
                            .font(.system(size: 14))
                            .foregroundStyle(quiet)
                            .padding(.top, 14)
                    }
                }

                field
                    .padding(.horizontal, 24)
                    .padding(.top, scanState == .live ? 10 : 20)

                result
                    .padding(.horizontal, 24)
                    .padding(.top, 12)

                sendButton
                    .padding(.horizontal, 24)
                    .padding(.top, 12)

                if !screens.rows.isEmpty {
                    tvList
                        .padding(.horizontal, 24)
                        .padding(.top, 28)
                }
            }
            .padding(.bottom, 24)
            .animation(.crossyChrome, value: fieldFocused)
            .animation(.crossyChrome, value: screens.rows)
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        #if os(iOS)
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
        #endif
        .sensoryFeedback(.impact(weight: .medium), trigger: scanned)
        .sensoryFeedback(.success, trigger: screens.sent) { _, sent in sent }
        .onChange(of: screens.problem) { _, problem in
            if let problem { announce(problem.sentence) }
        }
        .onChange(of: screens.sent) { _, sent in
            if sent { announce(Copy.remote.tv.connected) }
        }
        .task {
            if let scanner = screens.scanner {
                scanState = await scanner.authority() ? .live : .denied
            }
        }
        .task { await screens.refresh() }
    }

    // MARK: The camera window

    private var viewportHeight: CGFloat {
        switch scanState {
        case .denied: ShowOnTVLayout.viewportDeniedHeight
        default:
            fieldFocused ? ShowOnTVLayout.viewportCompactHeight : ShowOnTVLayout.viewportHeight
        }
    }

    /// A dark pane on either ground (a window reads as a window, not paper), the live scanner
    /// edge to edge, or the one quiet denied sentence. Mounted throughout, so the session survives
    /// the resize and a scan still fills and sends the field mid-type.
    private var viewport: some View {
        ZStack {
            RoundedRectangle(cornerRadius: ShowOnTVLayout.cornerRadius, style: .continuous)
                .fill(Color(rgb: GridGround.observatory.tokens.canvas))
            switch scanState {
            case .live:
                screens.scanner?.view(intake)
            case .denied:
                Text(verbatim: Copy.join.scanDenied)
                    .font(.system(size: 14))
                    .foregroundStyle(Color(rgb: GridGround.observatory.tokens.number))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
            case .probing, .none:
                EmptyView()
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: viewportHeight)
        .clipShape(RoundedRectangle(cornerRadius: ShowOnTVLayout.cornerRadius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: ShowOnTVLayout.cornerRadius, style: .continuous)
                .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
    }

    /// A scanned payload takes the typed path: read, fill the field, send. Anything that reads as
    /// no TV code (a room's invite QR, a menu) is passed over without a word.
    private func intake(_ payload: String) {
        guard !screens.busy, let read = ScreenCode.read(payload), read != scanned else { return }
        scanned = read
        code = read
        Task { await send() }
    }

    // MARK: The field

    private var field: some View {
        TextField(
            "", text: $code,
            // Six quiet slots: the field reads as what it wants without inviting a sample code.
            prompt: Text(verbatim: String(repeating: "\u{00B7}", count: ScreenCodeRule.length))
                .foregroundStyle(quiet.opacity(0.5))
        )
        .font(.system(size: 28, weight: .semibold, design: .monospaced))
        .foregroundStyle(ink)
        .multilineTextAlignment(.center)
        .focused($fieldFocused)
        .autocorrectionDisabled()
        #if os(iOS)
            .textInputAutocapitalization(.characters)
            .keyboardType(.asciiCapable)
            .submitLabel(.go)
        #endif
        .onSubmit { Task { await send() } }
        .onChange(of: code) { _, raw in
            if clearing {
                clearing = false
                return
            }
            if raw.count > ShowOnTVLayout.fieldMaxLength {
                code = String(raw.prefix(ShowOnTVLayout.fieldMaxLength))
            }
            screens.edited()
        }
        .frame(height: ShowOnTVLayout.fieldHeight)
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color(rgb: ground.tokens.cell))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
        )
        .accessibilityLabel(Text(verbatim: Copy.remote.tv.codeLabel))
    }

    /// One line under the field: why the code did not go in, or that it did. It stands even when
    /// empty, so the button never jumps, and is hidden from VoiceOver until it has something to
    /// say (each word is also announced as it lands).
    private var result: some View {
        Text(verbatim: screens.problem?.sentence ?? (screens.sent ? Copy.remote.tv.connected : " "))
            .font(.system(size: 14))
            .foregroundStyle(screens.problem == nil ? ink.opacity(0.75) : quiet)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, minHeight: 20)
            .accessibilityHidden(screens.problem == nil && !screens.sent)
    }

    private var sendButton: some View {
        Button {
            Task { await send() }
        } label: {
            ZStack {
                Text(verbatim: Copy.remote.tv.connect)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(ink.opacity(canSend ? 1 : 0.4))
                    .opacity(screens.busy ? 0 : 1)
                if screens.busy {
                    ProgressView().tint(ink)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: ChromeLayout.barHeight)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .modifier(ChromeGlassSurface(cornerRadius: ChromeLayout.barCornerRadius))
        .disabled(!canSend)
        .accessibilityLabel(
            Text(verbatim: screens.busy ? Copy.remote.tv.connecting : Copy.remote.tv.connect))
    }

    private func send() async {
        guard canSend else { return }
        if await screens.pair(code) {
            clearing = true
            code = ""
            fieldFocused = false
        }
    }

    // MARK: The room's TVs

    private var tvList: some View {
        VStack(spacing: 0) {
            ForEach(Array(screens.rows.enumerated()), id: \.element.id) { index, row in
                if index > 0 {
                    Rectangle()
                        .fill(Color(rgb: ground.tokens.gridLine))
                        .frame(height: 1)
                        .padding(.leading, 52)
                }
                RoomScreenListRow(row: row, ground: ground) {
                    Task { await screens.disconnect(row.seatId) }
                }
            }
        }
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color(rgb: ground.tokens.cell))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
        )
        .transition(.opacity)
    }

    private func announce(_ sentence: String) {
        #if os(iOS)
            AccessibilityNotification.Announcement(sentence).post()
        #endif
    }
}

/// One TV in the sheet: the glyph, "TV" over who put the room on it, and Disconnect.
@available(iOS 17.0, macOS 14.0, *)
struct RoomScreenListRow: View {
    let row: RoomScreenRow
    let ground: GridGround
    let onDisconnect: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: RoomScreensMenu.connectedSymbol)
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .frame(width: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: row.title)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                Text(verbatim: row.byline)
                    .font(.system(size: 13))
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .lineLimit(1)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 8)
            Button(action: onDisconnect) {
                Text(verbatim: Copy.remote.tv.disconnect)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .padding(.horizontal, 14)
                    .frame(height: 34)
                    .background(Capsule().fill(Color(rgb: ground.tokens.ink).opacity(0.07)))
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: row.disconnectLabel))
        }
        .padding(.leading, 12)
        .padding(.trailing, 10)
        .frame(minHeight: 60)
    }
}
