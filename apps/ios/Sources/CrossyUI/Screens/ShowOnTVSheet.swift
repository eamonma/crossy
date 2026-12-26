// Show on a TV (PROTOCOL.md §12b), the sheet the share menu's row opens: the camera sheet
// (CodeSheet) with the TV's words and its code's six squares, the same sheet Join a room is.
// Either way in works: a scan reads the QR's `/tv/{code}` link (ScreenCode) and fills the
// squares, one try per scanned code; a hand writes them. The sixth square sends. The squares
// start empty every time and are filled only by the member's own typing or this sheet's own
// camera.
//
// Once the code is accepted the sheet shows it for a beat and closes itself; the room then says
// the TV is on its way in its own notice (ScreensSheetHost). The room's TVs, each with
// Disconnect, are the share menu's (ScreensMenu), so the sheet holds nothing but the one act.
//
// The camera is the app target's (AD-2), handed in through ScreensModel.camera.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct ShowOnTVSheet: View {
    let screens: ScreensModel
    let ground: GridGround
    /// Close the sheet, after an accepted code's beat.
    let onDone: @MainActor () -> Void

    /// Where a TV's browser opens Crossy; the web's TV_ADDRESS.
    static let address = "tv.crossy.party"

    var body: some View {
        CodeSheet(
            words: CodeSheetWords(
                title: Copy.remote.tv.show,
                hint: Copy.remote.tv.openOnTv(address: Self.address),
                fieldLabel: Copy.remote.tv.codeLabel,
                typeInstead: Copy.join.typeInstead,
                sending: Copy.remote.tv.connecting,
                done: Copy.remote.tv.connected,
                cameraOff: Copy.join.scanDenied,
                openSettings: Copy.join.openSettings,
                other: { $0.whereShowingOnTV }),
            rule: .screen,
            ground: ground,
            cursor: screens.cursor,
            camera: screens.camera,
            incomplete: Copy.remote.tv.malformed,
            doneHold: CodeSheetLayout.hold(CodeSheetLayout.doneHold),
            send: { code in
                if await screens.pair(code) { return .accepted }
                return .refused(
                    sentence: (screens.problem ?? .failed).sentence, final: false)
            },
            onDone: onDone)
    }
}
