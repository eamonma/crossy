// The Live Activity switch on the Settings root (design/settings/UX.md, "Live Activity";
// iOS only). One switch in its own group, in place, with no page behind it: a single
// switch does not earn a push. The group sits under Reactions and Solving, the other
// things that shape a room, and above Account.
//
// Three states, one per LiveActivityGate case:
// - on: the switch reads on.
// - off: the switch reads off. Turning it off ends a running island at once (the room's
//   island host hears the same stored value and runs its end path).
// - off in iOS Settings: the switch reads off and is disabled, one line under its title
//   says where it was turned off, and a row below opens Crossy's page in iOS Settings.
//   The stored choice is untouched and returns when iOS allows it again.
//
// The group's footer says what the switch is for. AD-2: the section sees the stored
// choice as a binding, the system's answer as a Bool and the open-Settings intent as a
// closure; ActivityKit and UIApplication stay in the app target.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsLiveActivitySection: View {
    /// This device's stored choice (LiveActivityPreference).
    @Binding var preferenceOn: Bool
    /// Whether iOS allows Crossy's Live Activities at all.
    let systemEnabled: Bool
    let onOpenSystemSettings: () -> Void
    let g: SettingsGround

    private var gate: LiveActivityGate {
        LiveActivityGate.resolve(preferenceOn: preferenceOn, systemEnabled: systemEnabled)
    }

    var body: some View {
        Section {
            liveActivitySwitch
                .settingsRow(g)
                .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
            if !gate.isSwitchable {
                openSystemSettingsRow
                    .settingsRow(g)
            }
        } footer: {
            SettingsFooter(text: Copy.settings.liveActivity.footer, g: g)
        }
    }

    /// The switch shows the effective state, never a stored choice iOS is overriding.
    private var liveActivitySwitch: some View {
        let isOn: Binding<Bool> = gate.isSwitchable ? $preferenceOn : .constant(false)
        return Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Copy.settings.liveActivity.title)
                    .foregroundStyle(g.ink)
                if !gate.isSwitchable {
                    Text(verbatim: Copy.settings.liveActivity.offInSystem)
                        .font(.footnote)
                        .foregroundStyle(g.explanation)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .toggleStyle(.ink)
        .disabled(!gate.isSwitchable)
    }

    /// Leaves the app for Crossy's page in iOS Settings: the trailing arrow says it leaves,
    /// as the legal rows do.
    private var openSystemSettingsRow: some View {
        Button {
            onOpenSystemSettings()
        } label: {
            HStack {
                Text(verbatim: Copy.settings.liveActivity.openSystemSettings)
                    .foregroundStyle(g.ink)
                Spacer(minLength: 8)
                Image(systemName: "arrow.up.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(g.explanation)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
        }
    }
}

// MARK: - Previews: the three states

@available(iOS 17.0, macOS 14.0, *)
private struct LiveActivityStatesPreview: View {
    @Environment(\.colorScheme) private var colorScheme
    @State private var on = true
    @State private var off = false

    var body: some View {
        let g = SettingsGround(colorScheme)
        List {
            SettingsLiveActivitySection(
                preferenceOn: $on, systemEnabled: true, onOpenSystemSettings: {}, g: g)
            SettingsLiveActivitySection(
                preferenceOn: $off, systemEnabled: true, onOpenSystemSettings: {}, g: g)
            SettingsLiveActivitySection(
                preferenceOn: .constant(true), systemEnabled: false, onOpenSystemSettings: {},
                g: g)
        }
        .settingsList(g)
    }
}

#Preview("Live Activity: on, off, off in iOS, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        LiveActivityStatesPreview()
    }
}

#Preview("Live Activity: on, off, off in iOS, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        LiveActivityStatesPreview()
            .preferredColorScheme(.dark)
    }
}
