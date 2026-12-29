// The share surface (owner ruling 2026-07-11: ships as the native menu). The
// share pill is a system Menu label, so the open inherits the presentation
// system's own liquid-glass melt (WWDC25 session 323: menus flow out of the
// glass controls that present them). The custom morph card for share was
// explored and dropped: the native menu goo won, the same verdict the players
// pill already earned ("exactly what i want", RosterMenu). This is now the
// only share mechanism.
//
// The RosterMenu discipline, copied whole: the pill stands OUTSIDE any
// GlassEffectContainer (a Menu inside a container breaks its morph on 26.1,
// ecosystem finding); on 26 the label rides the system glass button style,
// below 26 the same Menu presents plainly from the pill's fallback material
// (the §4 one-fallback rule).
//
// The rows report their intents (AD-2: CrossyUI reports, the app target owns
// the pasteboard and UIActivityViewController). Copy link is primary; a menu
// cannot restyle a row live and closes on the tap, so the room's notice under
// the bar confirms the copy (RoomNotice). Share… hands to the system sheet.
// Show QR code stages a small SwiftUI sheet, because a menu cannot render a
// scannable code inline (the tile has a size floor); the sheet is pure SwiftUI, so the presentation stays wholly in
// CrossyUI. The titled section carries the invite code, so the read-aloud
// channel (the code's alphabet was designed to be spoken on a call,
// EXPERIENCE.md §5) stays visible in the menu form, and it is where copying
// the bare invite code now lives (the facts card's copy row retired with the
// morph card: the share surface owns invite copying).

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The menu's row set, pure and pinned (ShareMenuTests): three intents,
/// Copy link keeping the primary slot (the group chat is the product's honest
/// social space, docs/design/share-surface.md), then the system's catch-all,
/// then the QR's stage. The QR is one row like the others here (the morph
/// card's zero-tap body was the card's argument, and the card lost). Row order
/// is a one-line change here if the owner later swaps QR to second.
enum ShareMenuList {
    enum Row: CaseIterable, Hashable, Sendable {
        case copyLink
        case share
        case showQR
    }

    static let rows: [Row] = [.copyLink, .share, .showQR]

    static func title(_ row: Row) -> String {
        switch row {
        case .copyLink: return Copy.room.share.copyLink
        case .share: return Copy.room.share.send
        case .showQR: return Copy.room.share.showQR
        }
    }

    static func symbol(_ row: Row) -> String {
        switch row {
        case .copyLink: return "link"
        case .share: return "square.and.arrow.up"
        case .showQR: return "qrcode"
        }
    }

    /// The titled section's text: the invite code verbatim, the read-aloud
    /// headline the card carries (the code's alphabet was designed to be
    /// spoken on a call), so the spoken channel survives the menu form.
    static func sectionHeader(code: String) -> String { code }

    /// The QR's spoken label: in a solved room it is for the finished puzzle, not for joining.
    static func qrLabel(_ link: ShareMenuLink?) -> String {
        link?.solved == true ? Copy.room.share.solved.qr : Copy.room.share.qr
    }
}

/// The share card as the menu's first row in a completed room (ROADMAP 18.5.4, 18.5.6): the
/// action lives in the room's bar (ENDGAME.md section 9). The injected prepare runs with the
/// room's ground through the room's ShareCardModel, so the server renders the matching card.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct ShareMenuCard {
    let phase: ShareCardModel.Phase
    let act: () -> Void

    /// The row, or nil where the bar does not offer it: a room still solving or abandoned, and
    /// wherever nothing can mint a card (the offline demo, the labs), so the menu never carries
    /// a dead row. Every completed room offers it, the opted-out finished board too: no panel
    /// carries the card anymore (ROADMAP 18.5.6).
    static func make(
        surface: PostGameSurface, model: ShareCardModel, ground: GridGround,
        prepare: (@MainActor (GridGround) async -> Bool)?
    ) -> ShareMenuCard? {
        guard surface != .solving, let prepare else { return nil }
        return ShareMenuCard(phase: model.phase, act: { model.share { await prepare(ground) } })
    }

    /// A menu row speaks its title, so the title is the card's spoken label: the failure says
    /// what failed rather than a bare "Try again".
    nonisolated static func title(_ phase: ShareCardModel.Phase) -> String {
        PostGameCopy.shareCardSpokenLabel(phase)
    }

    nonisolated static var hint: String { Copy.share.card.hint }

    /// The card is an image: a photo, apart from the invite's Share… row. A failure carries
    /// a retry arrow.
    nonisolated static func symbol(_ phase: ShareCardModel.Phase) -> String {
        phase == .failed ? "arrow.clockwise" : "photo"
    }

    /// A tap while the card is being made does nothing, so the row stands disabled.
    nonisolated static func isEnabled(_ phase: ShareCardModel.Phase) -> Bool { phase != .busy }

    /// The menu has closed by the time the card is being made, so the pill shows the work.
    nonisolated static func pillShowsWork(_ phase: ShareCardModel.Phase) -> Bool {
        phase == .busy
    }

    /// The pill's spoken value while the card is made; nil otherwise.
    nonisolated static func pillValue(_ phase: ShareCardModel.Phase) -> String? {
        phase == .busy ? Copy.share.card.preparing : nil
    }
}

/// The QR tile's pure geometry (was the share card's, kept for the QR sheet):
/// a paper tile with a quiet zone, sized above the scannable floor. Dark
/// modules on a light tile in BOTH grounds, the projector's rule.
enum QRTileLayout {
    static let side: CGFloat = 164
    /// The tile's quiet zone (the spec asks for clear margin around the
    /// modules; the paper tile provides it, the matrix stays borderless).
    static let quietZone: CGFloat = 12
    static let cornerRadius: CGFloat = 12
}

/// The share pill as a Menu label (the RosterMenu mechanism). Standing
/// OUTSIDE the cluster's GlassEffectContainer is the caller's law (RoomBar
/// places it beside the players pill); this view only mirrors the label
/// discipline: bare content sized for the system glass button on 26, the
/// full pill geometry on the fallback.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct ShareMenuPill: View {
    let ground: GridGround
    /// The read-aloud code (the titled section) and the link every row
    /// carries (the QR's payload; the copy and share intents already close
    /// over it in the composition root).
    let code: String
    let urlString: String
    /// Write the link to the pasteboard (the app target owns the platform
    /// clipboard, AD-2; the row only reports the intent).
    let onCopyLink: () -> Void
    /// Hand the link to the system share surface (UIActivityViewController
    /// in the app target; the row only reports the intent).
    let onShare: () -> Void
    /// The share card as the first row, in a completed room (ShareMenuCard.make); nil keeps the
    /// menu the invite's alone.
    var card: ShareMenuCard? = nil
    /// The menu's one link (ShareMenuLink), which the QR holds as Copy link and Share… pass it
    /// on: a solved room's share link. Nil (a seeded bar before the room is known) holds
    /// `urlString`.
    var link: ShareMenuLink? = nil
    /// The reader's crews, while the puzzle is being solved (Crews/CrewInvite.swift).
    var crews: CrewInviteHere? = nil

    /// The QR's stage (the kickTarget pattern next door in RosterMenu): a
    /// Menu row cannot present its own sheet (the menu dismisses on tap), so
    /// the row stages the intent and the sheet fires on the pill itself.
    @State private var qrPresented = false
    /// The room's TVs (Screens/ScreensModel), where the composition root wires them: the menu's last
    /// section, and Show on a TV's sheet, staged like the QR's.
    @Environment(\.screens) private var screens
    @State private var tvPresented = false

    var body: some View {
        Group {
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    // The verified recipe (RosterMenu): a plain label in the
                    // system's glass button style; the menu morphs out of the
                    // control. The pill's own ChromeGlassSurface would stand
                    // glass the presentation does not know.
                    menu.buttonStyle(.glass)
                } else {
                    fallbackMenu
                }
            #else
                fallbackMenu
            #endif
        }
        .accessibilityLabel(Text(verbatim: Copy.room.share.action))
        .accessibilityValue(Text(verbatim: card.flatMap { ShareMenuCard.pillValue($0.phase) } ?? ""))
        // Pure SwiftUI, so the QR's presentation stays in CrossyUI (AD-2:
        // no UIKit here; the pasteboard and activity sheet still ride the
        // app target through the closures above).
        .sheet(isPresented: $qrPresented) {
            ShareQRSheet(ground: ground, code: code, urlString: urlString, link: link)
        }
        .modifier(CrewInviteQuestion(model: crews?.model))
        .modifier(ScreensSheetHost(screens: screens, ground: ground, presented: $tvPresented))
        // The menu lists the room's TVs: read them as the pill stands; the sheet reads them again.
        .task { await screens?.refresh() }
    }

    /// The system glass button pads and shapes its own capsule (RosterMenu's
    /// measured discipline, 26.5 sim): the bare glyph carries just enough
    /// frame that content plus the style's ~7 pt sides meets the register.
    private var menu: some View {
        Menu {
            rows
        } label: {
            glyph
                .frame(
                    width: ChromeLayout.pillHeight - 14,
                    height: ChromeLayout.pillHeight - 14)
        }
    }

    /// Below 26 (and the macOS test build) the same Menu presents the
    /// system's plain menu from the pill's fallback material: one mechanism,
    /// the §4 one-fallback rule. This branch draws its own circle, so the
    /// label carries the pill's full geometry (the share pill's own).
    private var fallbackMenu: some View {
        Menu {
            rows
        } label: {
            glyph
                .frame(width: ChromeLayout.pillHeight, height: ChromeLayout.pillHeight)
                .contentShape(Circle())
                .modifier(
                    ChromeGlassSurface(cornerRadius: ChromeLayout.pillCornerRadius))
        }
        .buttonStyle(.plain)
    }

    /// The share glyph exactly as the card variant's pill draws it: ink,
    /// never a color (§3), a hair of lift to center the boxed weight.
    /// While the share card is being made the menu has closed, so the glyph gives way to the
    /// system's small spinner until the share sheet takes over.
    @ViewBuilder
    private var glyph: some View {
        if let card, ShareMenuCard.pillShowsWork(card.phase) {
            ProgressView()
                .controlSize(.small)
                .tint(Color(rgb: ground.tokens.ink))
        } else {
            Image(systemName: "square.and.arrow.up")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .offset(y: -1)
        }
    }

    // MARK: The rows (the pinned list, the code as the section's title)

    @ViewBuilder
    private var rows: some View {
        // The endgame room's card leads, in its own section, apart from the invite's rows.
        if let card {
            Section {
                Button(action: card.act) {
                    Label(
                        ShareMenuCard.title(card.phase),
                        systemImage: ShareMenuCard.symbol(card.phase))
                }
                .disabled(!ShareMenuCard.isEnabled(card.phase))
                .accessibilityHint(Text(verbatim: ShareMenuCard.hint))
            }
        }
        Section {
            ForEach(ShareMenuList.rows, id: \.self) { row in
                Button {
                    act(on: row)
                } label: {
                    Label(
                        ShareMenuList.title(row),
                        systemImage: ShareMenuList.symbol(row))
                }
            }
        } header: {
            // The read-aloud channel (the card's headline): the titled
            // section keeps the code visible while the menu stands.
            Text(verbatim: ShareMenuList.sectionHeader(code: code))
        }
        // On what every menu has, so it is told of each opening.
        .onAppear { crews?.opened() }
        if let crews, let menu = crews.menu {
            CrewInviteRows(menu: menu, act: crews.act)
        }
        if let screens {
            ScreensMenu(screens: screens, onShow: { tvPresented = true })
        }
    }

    private func act(on row: ShareMenuList.Row) {
        switch row {
        case .copyLink: onCopyLink()
        case .share: onShare()
        case .showQR: qrPresented = true
        }
    }
}

/// The QR sheet's pure geometry (pinned in tests): the detent height is slot
/// arithmetic, never font metrics.
enum ShareQRSheetLayout {
    static let verticalPadding: CGFloat = 28
    /// The read-aloud code as the sheet's headline.
    static let codeFontSize: CGFloat = 28
    static let codeHeight: CGFloat = 36
    static let gap: CGFloat = 20

    static var height: CGFloat {
        verticalPadding * 2 + codeHeight + gap + QRTileLayout.side
    }
}

/// The QR's stage: a small system sheet carrying the paper tile (QRTile: the
/// pure InviteQR matrix, ink on Studio paper in BOTH grounds, quiet zone
/// intact), the code as its headline so the read-aloud channel rides along.
/// You show your phone; the sheet is the whole act. The tile holds the menu's
/// one link (ShareMenuLink): in a solved room the solve's share link, so it
/// stands blank for the moment that link is being made.
@available(iOS 17.0, macOS 14.0, *)
struct ShareQRSheet: View {
    let ground: GridGround
    let code: String
    let urlString: String
    var link: ShareMenuLink? = nil

    @State private var qr: QRMatrix?

    /// What the QR encodes: the menu's one link, or `fallback` where there is none.
    static func payload(link: ShareMenuLink?, fallback: String) async -> String {
        guard let link else { return fallback }
        return await link.url().absoluteString
    }

    var body: some View {
        sheetBody
            #if os(iOS)
                .presentationDetents([.height(ShareQRSheetLayout.height)])
                .presentationDragIndicator(.visible)
            #endif
    }

    private var sheetBody: some View {
        VStack(spacing: 0) {
            Text(verbatim: code)
                .font(
                    .system(
                        size: ShareQRSheetLayout.codeFontSize, weight: .semibold,
                        design: .monospaced)
                )
                .tracking(1.5)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(height: ShareQRSheetLayout.codeHeight)
            Color.clear.frame(height: ShareQRSheetLayout.gap)
            QRTile(matrix: qr, label: ShareMenuList.qrLabel(link))
        }
        .padding(.vertical, ShareQRSheetLayout.verticalPadding)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        // The matrix is pure math, computed once per link, never per frame.
        .task(id: urlString) {
            qr = InviteQR.matrix(for: await Self.payload(link: link, fallback: urlString))
        }
    }
}

/// The QR as paper (was the share card's, kept for the QR sheet): the pure
/// matrix drawn in a Canvas, dark modules on a light tile in BOTH grounds (a
/// scannable code is dark-on-light, the projector's rule, apps/web PartyView),
/// Studio's paper tokens fixed so Observatory never darkens it. Module edges
/// snap to pixels so adjacent modules tile without seams. Content, not chrome.
@available(iOS 17.0, macOS 14.0, *)
struct QRTile: View {
    let matrix: QRMatrix?
    var label: String = Copy.room.share.qr

    var body: some View {
        RoundedRectangle(cornerRadius: QRTileLayout.cornerRadius, style: .continuous)
            .fill(Color(rgb: GridGround.studio.tokens.cell))
            .frame(width: QRTileLayout.side, height: QRTileLayout.side)
            .overlay {
                if let matrix {
                    Canvas { context, size in
                        let count = matrix.size
                        guard count > 0 else { return }
                        let side = size.width
                        var path = Path()
                        for y in 0..<count {
                            for x in 0..<count where matrix.modules[y][x] {
                                let minX = (CGFloat(x) * side / CGFloat(count)).rounded()
                                let maxX = (CGFloat(x + 1) * side / CGFloat(count)).rounded()
                                let minY = (CGFloat(y) * side / CGFloat(count)).rounded()
                                let maxY = (CGFloat(y + 1) * side / CGFloat(count)).rounded()
                                path.addRect(
                                    CGRect(
                                        x: minX, y: minY,
                                        width: maxX - minX, height: maxY - minY))
                            }
                        }
                        context.fill(
                            path, with: .color(Color(rgb: GridGround.studio.tokens.ink)))
                    }
                    .padding(QRTileLayout.quietZone)
                }
            }
            .accessibilityLabel(Text(verbatim: label))
    }
}
