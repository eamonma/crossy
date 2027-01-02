// The Account page (design/settings/UX.md, "Account"): who you are signed in as, a plain
// Sign out row with its consequence in the group footer, and Delete account… in its
// own group at the bottom as destructive red text, never a filled button or a capsule.
// Delete opens the system confirmationDialog (the tap-opened-panel grammar, DESIGN.md
// §4), which names what this account has (DeleteAccountBody). In flight the row shows a spinner beside an unchanged label; a failure renders
// inline under the row, retryable, never silent, and never claims nothing changed (the
// API commits the tombstone before the vendor call, so a retry completes it).

import CrossyCopy
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsAccountPage: View {
    let provider: AccountProvider?
    let isGuest: Bool
    let features: [String]?
    let onSignOut: () -> Void
    /// nil is success (the shell swaps to Welcome); a failure carries its code.
    let onDeleteAccount: () async -> ArrivalFailure?

    @Environment(\.gridGround) private var ground
    @State private var confirmingDelete = false
    @State private var deleting = false
    @State private var deleteFailure: ArrivalFailure?

    private var g: SettingsGround { SettingsGround(ground) }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 2) {
                    Text(
                        verbatim: isGuest
                            ? Copy.settings.account.guest
                            : ArrivalCopy.settingsSignedInLine(provider)
                    )
                    .foregroundStyle(g.ink)
                    if isGuest {
                        Text(verbatim: Copy.settings.account.guestExplanation)
                            .font(.footnote)
                            .foregroundStyle(g.explanation)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.vertical, isGuest ? 4 : 0)
                .settingsRow(g)
            }

            Section {
                Button(action: onSignOut) {
                    Text(verbatim: Copy.common.signOut)
                        .foregroundStyle(g.ink)
                }
                .disabled(deleting)
                .settingsRow(g)
            } footer: {
                SettingsFooter(
                    text: isGuest
                        ? Copy.settings.account.signOutGuestFooter
                        : Copy.settings.account.signOutFooter,
                    g: g)
            }

            Section {
                Button {
                    confirmingDelete = true
                } label: {
                    HStack {
                        Text(verbatim: Copy.settings.account.delete)
                            .foregroundStyle(.red)
                        Spacer(minLength: 8)
                        if deleting { ProgressView() }
                    }
                }
                .disabled(deleting)
                .settingsRow(g)
            } footer: {
                if let deleteFailure {
                    SettingsErrorLine(text: ArrivalCopy.deleteFailure(forCode: deleteFailure.code))
                }
            }
        }
        .settingsList(g)
        .settingsPageTitle(Copy.settings.account.title)
        .confirmationDialog(
            Copy.settings.account.deleteConfirm.title,
            isPresented: $confirmingDelete,
            titleVisibility: .visible
        ) {
            Button(Copy.settings.account.deleteConfirm.action, role: .destructive) {
                Task { await runDelete() }
            }
            Button(Copy.settings.account.deleteConfirm.cancel, role: .cancel) {}
        } message: {
            Text(verbatim: DeleteAccountBody.says(to: features))
        }
    }

    private func runDelete() async {
        deleting = true
        deleteFailure = nil
        defer { deleting = false }
        if let failure = await onDeleteAccount() {
            deleteFailure = failure
        }
    }
}

#Preview("Account, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.account])
    }
}

#Preview("Account, guest, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(name: nil, provider: nil, isGuest: true, path: [.account])
            .preferredColorScheme(.dark)
    }
}
