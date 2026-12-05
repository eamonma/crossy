// The Profile page (design/settings/UX.md, "Profile"): a large avatar puck in the
// roster vocabulary, its initial following the draft live, then one row, "Name", that
// edits in place. Save and Cancel take the navigation bar while editing (the system's
// edit grammar, Contacts' own), Save shows its spinner on an unchanged label, and a
// rejection renders inline under the row keyed on its code. A guest sees "Guest",
// read-only, and the guest footer. Validation, sanitizing, and error codes are the
// onboarding sheet's (docs/design/name-onboarding.md), unchanged.

import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsProfilePage: View {
    let identity: AccountIdentity
    /// The name as last saved, shared with the root row so a save updates both.
    @Binding var currentName: String?
    /// nil: no editor (the harness identity has no /me to write); the row is read-only.
    let onSaveDisplayName: ((String) async -> DisplayNameOutcome)?

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var editing = false
    @State private var draft = ""
    @State private var saving = false
    @State private var errorCode: String?
    @State private var hasError = false
    @FocusState private var fieldFocused: Bool

    private var g: SettingsGround { SettingsGround(colorScheme) }

    private var editable: Bool { onSaveDisplayName != nil && !identity.isGuest }

    var body: some View {
        List {
            Section {
                RosterPuckView(
                    member: identity.rosterMember(name: pucksName),
                    ground: g.ground, diameter: 96)
                    .animation(reduceMotion ? nil : .crossyChrome, value: pucksName)
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                    .accessibilityHidden(true)
            }

            Section {
                nameRow
                    .settingsRow(g)
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    if hasError {
                        SettingsErrorLine(text: ArrivalCopy.displayNameError(forCode: errorCode))
                    }
                    SettingsFooter(
                        text: identity.isGuest
                            ? ArrivalCopy.settingsProfileGuestFooter
                            : ArrivalCopy.settingsProfileFooter,
                        g: g)
                }
            }
        }
        .settingsList(g)
        .settingsPageTitle(ArrivalCopy.settingsProfileTitle)
        #if os(iOS)
            .navigationBarBackButtonHidden(editing)
        #endif
        .toolbar {
            if editing {
                ToolbarItem(placement: .cancellationAction) {
                    Button(ArrivalCopy.settingsNameCancel) { cancel() }
                        .disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        Task { await save() }
                    } label: {
                        ZStack {
                            Text(verbatim: ArrivalCopy.settingsNameSave)
                                .fontWeight(.semibold)
                                .opacity(saving ? 0 : 1)
                            if saving { ProgressView() }
                        }
                    }
                    .disabled(!canSave || saving)
                    .accessibilityLabel(ArrivalCopy.settingsNameSave)
                }
            }
        }
    }

    /// The puck's name: the draft while editing, else the saved name (a guest's puck
    /// shows no initial, there is no name to take one from).
    private var pucksName: String? {
        if identity.isGuest { return nil }
        return editing ? draft : currentName
    }

    @ViewBuilder
    private var nameRow: some View {
        if editing {
            HStack(spacing: 12) {
                Text(verbatim: ArrivalCopy.settingsNameTitle)
                    .foregroundStyle(g.ink)
                TextField(ArrivalCopy.displayNameFieldPrompt, text: $draft)
                    .multilineTextAlignment(.trailing)
                    .foregroundStyle(g.ink)
                    .focused($fieldFocused)
                    .submitLabel(.done)
                    .onChange(of: draft) { _, new in
                        let clean = DisplayNameEntry.sanitize(new)
                        if clean != new { draft = clean }
                    }
                    .onSubmit { Task { await save() } }
                    #if os(iOS)
                        .textInputAutocapitalization(.words)
                        .autocorrectionDisabled()
                    #endif
                    .disabled(saving)
                    .accessibilityLabel(ArrivalCopy.settingsNameTitle)
                    .accessibilityValue(
                        hasError ? ArrivalCopy.displayNameError(forCode: errorCode) : "")
            }
        } else {
            Button {
                begin()
            } label: {
                HStack(spacing: 12) {
                    Text(verbatim: ArrivalCopy.settingsNameTitle)
                        .foregroundStyle(g.ink)
                    Spacer(minLength: 12)
                    Text(verbatim: displayedName)
                        .foregroundStyle(g.explanation)
                        .lineLimit(1)
                }
                .contentShape(Rectangle())
            }
            .disabled(!editable)
        }
    }

    private var displayedName: String {
        if identity.isGuest { return ArrivalCopy.settingsGuestName }
        if let currentName, !currentName.isEmpty { return currentName }
        return ArrivalCopy.settingsAddName
    }

    private var canSave: Bool {
        !DisplayNameEntry.canonicalize(draft).isEmpty
    }

    private func begin() {
        guard editable else { return }
        draft = DisplayNameEntry.sanitize(currentName ?? "")
        errorCode = nil
        hasError = false
        editing = true
        fieldFocused = true
    }

    private func cancel() {
        editing = false
        hasError = false
        errorCode = nil
        fieldFocused = false
    }

    /// Validate at the edge, call the injected save, adopt the canonical name on
    /// success, show the inline error on a rejection, keep the draft on a transient
    /// failure (retryable). Never a lockout.
    private func save() async {
        guard let onSaveDisplayName, canSave, !saving else { return }
        saving = true
        hasError = false
        errorCode = nil
        defer { saving = false }

        switch await onSaveDisplayName(DisplayNameEntry.canonicalize(draft)) {
        case .saved(let stored):
            currentName = stored
            editing = false
            fieldFocused = false
        case .nameRejected(let code):
            errorCode = code
            hasError = true
        case .rateLimited:
            errorCode = "RATE_LIMITED"
            hasError = true
        case .retryable(let code):
            errorCode = code
            hasError = true
        }
    }
}

#Preview("Profile, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.profile])
    }
}

#Preview("Profile, guest, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(name: nil, provider: nil, isGuest: true, path: [.profile])
            .preferredColorScheme(.dark)
    }
}
