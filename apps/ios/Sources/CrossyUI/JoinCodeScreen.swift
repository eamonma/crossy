// Join a room (EXPERIENCE.md §3): the camera sheet (CodeSheet) with Join's words and the invite
// code's eight squares. The window scans an invite QR, the projector's share link, the §12
// unfurl link or a bare code, all digested by InviteScan, and a hit fills the squares and sends,
// so a scan is legible as the same act as typing. The squares keep the read-aloud alphabet
// honest through InviteCodeEntry (uppercase as typed, alphabet-only, eight characters), and the
// eighth sends. Failures arrive keyed on the stable code and read as one sentence (ArrivalCopy).
// DENIED is honest and final: the sentence stands and the same code is never asked again,
// scanned or typed.
//
// AD-2: the camera and its permission live in the app target, handed in as CodeCamera. Success
// is the parent's navigation (a full account lands in the room as a solver, owner decision
// 2026-07-10): the sheet shows the accepted code for a short beat and asks to be closed.
//
// A tapped invite link that failed opens this sheet with its code standing and the reason under
// it (`standing`): no camera, so a link never raises a camera prompt.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// Join's pinned timing.
public enum JoinSheetPresentation {
    /// How long a joined code is shown before the sheet closes: the room is the confirmation,
    /// so the beat is only long enough to see the mark close.
    public static let doneHold: Duration = .milliseconds(450)
}

@available(iOS 17.0, macOS 14.0, *)
public struct JoinCodeScreen: View {
    private let camera: CodeCamera?
    private let cursor: IdentityColor?
    private let standing: CodeSheetModel.Standing?
    /// Attempt the join; nil means success.
    private let onJoin: @MainActor (String) async -> ArrivalFailure?
    private let onDone: @MainActor () -> Void

    @Environment(\.colorScheme) private var colorScheme

    /// - Parameters:
    ///   - camera: the scanner, or nil where there is none (the macOS host, previews).
    ///   - cursor: the person's own colour, worn by the squares' cursor.
    ///   - standing: a code that arrives already refused, with its failure.
    ///   - onDone: close the sheet, after a joined code's beat.
    public init(
        camera: CodeCamera?,
        cursor: IdentityColor? = nil,
        standing: (code: String, failure: ArrivalFailure)? = nil,
        onJoin: @escaping @MainActor (String) async -> ArrivalFailure?,
        onDone: @escaping @MainActor () -> Void
    ) {
        self.camera = camera
        self.cursor = cursor
        self.standing = standing.map {
            .init(code: $0.code, sentence: $0.failure.sentence, final: $0.failure.isFinal)
        }
        self.onJoin = onJoin
        self.onDone = onDone
    }

    public var body: some View {
        CodeSheet(
            words: CodeSheetWords(
                title: Copy.join.title,
                hint: nil,
                fieldLabel: Copy.join.field,
                typeInstead: Copy.join.typeInstead,
                sending: Copy.join.joining,
                done: nil,
                cameraOff: Copy.join.scanDenied,
                openSettings: Copy.join.openSettings),
            rule: .invite,
            ground: colorScheme == .dark ? .observatory : .studio,
            cursor: cursor,
            camera: camera,
            standing: standing,
            doneHold: CodeSheetLayout.hold(JoinSheetPresentation.doneHold),
            send: { code in
                guard let failure = await onJoin(code) else { return .accepted }
                return .refused(sentence: failure.sentence, final: failure.isFinal)
            },
            onDone: onDone)
    }
}

#Preview("Join, the squares alone, Studio") {
    JoinCodeScreen(camera: nil, onJoin: { _ in ArrivalFailure(code: "GAME_NOT_FOUND") }, onDone: {})
}

#Preview("Join, a link that failed, Observatory") {
    JoinCodeScreen(
        camera: nil,
        standing: (code: "AB23CD45", failure: ArrivalFailure(code: "GAME_NOT_FOUND")),
        onJoin: { _ in nil }, onDone: {}
    )
    .preferredColorScheme(.dark)
}
