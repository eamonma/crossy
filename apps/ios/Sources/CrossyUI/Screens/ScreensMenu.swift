// The room's TVs in the share menu (PROTOCOL.md §12b): each TV the room is on, named by who put it
// there, opening to Disconnect; then Show on a TV, which opens the sheet. A menu row cannot present
// its own sheet (the menu closes on the tap), so the row reports and the pill presents, the QR
// row's pattern next door (ShareMenuPill). Any member sees every TV and may disconnect it.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct ScreensMenu: View {
    /// Show on a TV's glyph, and a TV the room is on (filled: it is showing the room).
    static let showSymbol = "tv"
    static let connectedSymbol = "tv.fill"
    static let disconnectSymbol = "xmark"

    let screens: ScreensModel
    let onShow: () -> Void

    var body: some View {
        Section {
            ForEach(screens.rows) { row in
                Menu {
                    Button(role: .destructive) {
                        Task { await screens.disconnect(row.seatId) }
                    } label: {
                        Label(Copy.remote.tv.disconnect, systemImage: Self.disconnectSymbol)
                    }
                    .accessibilityLabel(Text(verbatim: row.disconnectLabel))
                } label: {
                    // A submenu's row drops a subtitle, and every TV is "TV", so the row reads
                    // as who put the room on it, beside the TV's glyph.
                    Label(row.byline, systemImage: Self.connectedSymbol)
                }
                .accessibilityLabel(Text(verbatim: row.title))
                .accessibilityValue(Text(verbatim: row.byline))
            }
            Button(action: onShow) {
                Label(Copy.remote.tv.show, systemImage: Self.showSymbol)
            }
        }
    }
}

/// Presents Show on a TV from the control that owns the menu. The sheet closes itself once a
/// code is accepted (CodeSheetModel); when it has gone, by itself or by hand, the room says the
/// TV is on its way (ScreensModel.sheetClosed), so the result outlives the sheet.
@available(iOS 17.0, macOS 14.0, *)
struct ScreensSheetHost: ViewModifier {
    let screens: ScreensModel?
    let ground: GridGround
    @Binding var presented: Bool

    func body(content: Content) -> some View {
        content.sheet(isPresented: $presented, onDismiss: dismissed) {
            if let screens {
                ShowOnTVSheet(screens: screens, ground: ground) { presented = false }
                    #if os(iOS)
                        .presentationDragIndicator(.visible)
                    #endif
            }
        }
    }

    private func dismissed() {
        screens?.sheetClosed()
    }
}
