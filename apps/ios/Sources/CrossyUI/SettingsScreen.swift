// Settings (design/settings/UX.md, Phase 16): one Ledger tree, the same on every
// platform. On iOS it is a sheet the person's avatar on Rooms opens, no tab; the sheet
// hosts its own NavigationStack, the root holds rows and Done, and each section is its
// own pushed page:
//
//   Profile                    avatar + name ("Add your name"; "Guest" for a guest)
//   Your plan                  a section in place, for an account with something that is
//                              counted (Plan/PlanSection.swift)
//   Reactions, Solving         the five emoji trailing; Solving bare
//   Live Activity              a switch in place, no page (SettingsLiveActivitySection)
//   Play a sound when you finish a puzzle   likewise (FinishSound/SettingsFinishSoundSection)
//   Colours                    the name of the theme painting now (SettingsColorsPage)
//   App icon                   the current icon's name and picture trailing (SettingsAppIconPage)
//   Account                    the provider trailing, or "Guest"
//   Privacy, Terms             in-app Safari sheets (the composition root presents)
//   Crossy 1.0 (12)            the version footer
//
// The root carries no scope hints; each page states its own scope in a footer. The
// pages live beside this file (SettingsProfilePage, SettingsReactionsPage,
// SettingsSolvingPage, SettingsColorsPage, SettingsAppIconPage, SettingsAccountPage), and the
// shared list joinery in SettingsChrome.
//
// AD-2: the tree sees plain data and closures, never CrossyAPI or the auth machine.
// The composition root maps the session into AccountIdentity and adapts every intent.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The pushed pages of the Settings tree.
public enum SettingsRoute: Hashable, Sendable {
    case profile
    case reactions
    case solving
    case colors
    case appIcon
    case account
}

@available(iOS 17.0, macOS 14.0, *)
public struct SettingsScreen: View {
    private let identity: AccountIdentity
    /// The app version and build number from the bundle ("1.0", "12"), each its own
    /// argument so the footer's word order belongs to the catalog. The footer stands
    /// down when either is nil (previews, an incomplete Info.plist).
    private let appVersion: String?
    private let appBuild: String?
    private let onSignOut: () -> Void
    /// Delete the account; nil means success (the parent lands at Welcome), a failure
    /// carries the stable code the inline sentence keys on.
    private let onDeleteAccount: () async -> ArrivalFailure?
    /// Save a new display name (`PATCH /me`), digested to the typed outcome. nil means
    /// the composition supplies no name editor (the harness identity, which has no /me
    /// to write): the Profile name then stays read-only.
    private let onSaveDisplayName: ((String) async -> DisplayNameOutcome)?
    /// Open a legal page: the screen signals intent, the composition root maps it to the
    /// live page and presents the Safari sheet.
    private let onOpenLegal: (LegalPage) -> Void
    /// The personal reaction set (D25), the shared store every room's fan reads, so an
    /// edit here reaches an open room live. nil (the harness) renders no Reactions row.
    private let reactionSets: ReactionSetStore?
    /// Save the set through `PATCH /me` (nil resets), digested to the typed outcome.
    /// The composition root mirrors a saved canonical value into the store.
    private let onSaveReactionSet: (([String]?) async -> ReactionSetOutcome)?
    /// The per-device typing and swipe preferences, the store every room reads live.
    @Bindable private var typingPrefs: NavigationSettingsStore
    /// Whether iOS allows Crossy's Live Activities, observed by the composition root. nil
    /// renders no Live Activity group (previews of other pages, the harness, macOS).
    private let liveActivitySystemEnabled: Bool?
    /// Open Crossy's page in iOS Settings (the composition root owns UIApplication).
    private let onOpenSystemSettings: () -> Void
    /// This device's app icon, read and changed through the system (the composition root
    /// adapts UIApplication). nil, or a device that cannot change its icon, renders no row.
    private let appIcons: AppIconStore?
    /// The account's plan. nil, or an account with nothing that is counted, renders no section.
    private let plan: PlanOnSettings?
    /// This device's Live Activity switch (LiveActivityPreference), the same stored value
    /// every room's island host reads, so a flip here reaches an open room at once.
    @AppStorage(LiveActivityPreference.key) private var liveActivityOn =
        LiveActivityPreference.defaultValue
    /// Close Settings. The shell presents Settings as a sheet from the avatar on Rooms, so the
    /// root carries Done, as the App Store's account sheet does. nil (previews) draws none.
    private let onDone: (() -> Void)?

    @Environment(\.gridGround) private var ground
    @State private var path: [SettingsRoute]
    /// The name as last saved here, seeded from the identity, so a save updates the
    /// root row and the Profile page in place without a new AccountIdentity.
    @State private var currentName: String?
    // The pucks are live RosterPuckViews whose avatar layer reads a cache from the
    // environment. This screen mounts outside the room, so it owns its own instance.
    @State private var avatarCache = AvatarImageCache()

    public init(
        identity: AccountIdentity,
        typingPrefs: NavigationSettingsStore,
        appVersion: String? = nil,
        appBuild: String? = nil,
        onSignOut: @escaping () -> Void,
        onDeleteAccount: @escaping () async -> ArrivalFailure?,
        onSaveDisplayName: ((String) async -> DisplayNameOutcome)? = nil,
        reactionSets: ReactionSetStore? = nil,
        onSaveReactionSet: (([String]?) async -> ReactionSetOutcome)? = nil,
        onOpenLegal: @escaping (LegalPage) -> Void,
        liveActivitySystemEnabled: Bool? = nil,
        onOpenSystemSettings: @escaping () -> Void = {},
        appIcons: AppIconStore? = nil,
        plan: PlanOnSettings? = nil,
        initialPath: [SettingsRoute] = [],
        onDone: (() -> Void)? = nil
    ) {
        self.identity = identity
        self.typingPrefs = typingPrefs
        self.appVersion = appVersion
        self.appBuild = appBuild
        self.onSignOut = onSignOut
        self.onDeleteAccount = onDeleteAccount
        self.onSaveDisplayName = onSaveDisplayName
        self.reactionSets = reactionSets
        self.onSaveReactionSet = onSaveReactionSet
        self.onOpenLegal = onOpenLegal
        self.liveActivitySystemEnabled = liveActivitySystemEnabled
        self.onOpenSystemSettings = onOpenSystemSettings
        self.appIcons = appIcons
        self.plan = plan
        self.onDone = onDone
        _path = State(initialValue: initialPath)
        _currentName = State(initialValue: identity.displayName)
    }

    private var g: SettingsGround { SettingsGround(ground) }

    public var body: some View {
        NavigationStack(path: $path) {
            ScrollViewReader { scroll in
                root
                    .task { await plan?.plan.refresh() }
                    .task {
                        guard plan?.isWanted == true else { return }
                        // Under the largest text the section starts off the screen.
                        try? await Task.sleep(for: .milliseconds(50))
                        scroll.scrollTo(PlanSection.id, anchor: .center)
                    }
            }
                .navigationDestination(for: SettingsRoute.self) { route in
                    page(route)
                }
        }
        .environment(\.avatarImageCache, avatarCache)
        // The name arrives from /me possibly after this tab first builds: adopt a later
        // name. The Profile page guards its own in-flight edit with its draft.
        .onChange(of: identity.displayName) { _, newName in
            currentName = newName
        }
    }

    // MARK: - Root

    private var root: some View {
        List {
            Section {
                NavigationLink(value: SettingsRoute.profile) {
                    profileRow
                }
                .settingsRow(g)
            }

            if let plan, plan.plan.hasSection { PlanSection(on: plan, g: g) }

            Section {
                if let reactionSets, onSaveReactionSet != nil {
                    NavigationLink(value: SettingsRoute.reactions) {
                        HStack(spacing: 12) {
                            Text(verbatim: Copy.settings.reactions.title)
                                .foregroundStyle(g.ink)
                            Spacer(minLength: 8)
                            Text(verbatim: reactionSets.slots.joined())
                                .font(.system(size: 15))
                                .tracking(1)
                                .accessibilityLabel(
                                    Text(verbatim: reactionSets.slots.joined(separator: " ")))
                        }
                    }
                    .settingsRow(g)
                }
                NavigationLink(value: SettingsRoute.solving) {
                    Text(verbatim: Copy.settings.solving.title)
                        .foregroundStyle(g.ink)
                }
                .settingsRow(g)
            }

            if let liveActivitySystemEnabled {
                SettingsLiveActivitySection(
                    preferenceOn: $liveActivityOn,
                    systemEnabled: liveActivitySystemEnabled,
                    onOpenSystemSettings: onOpenSystemSettings,
                    g: g)
            }

            SettingsFinishSoundSection(g: g)

            Section {
                NavigationLink(value: SettingsRoute.colors) {
                    HStack(spacing: 12) {
                        Text(verbatim: Copy.settings.appearance.palette)
                            .foregroundStyle(g.ink)
                        Spacer(minLength: 8)
                        // The theme painting now: the day's or the night's, by the mode.
                        Text(verbatim: ground.theme.name)
                            .foregroundStyle(g.explanation)
                            .lineLimit(1)
                    }
                    .accessibilityElement(children: .combine)
                }
                .settingsRow(g)
                if let appIcons, appIcons.isAvailable {
                    NavigationLink(value: SettingsRoute.appIcon) {
                        appIconRow(appIcons.current)
                    }
                    .settingsRow(g)
                }
            }

            Section {
                NavigationLink(value: SettingsRoute.account) {
                    HStack(spacing: 12) {
                        Text(verbatim: Copy.settings.account.title)
                            .foregroundStyle(g.ink)
                        Spacer(minLength: 8)
                        if let value = accountRowValue {
                            Text(verbatim: value)
                                .foregroundStyle(g.explanation)
                        }
                    }
                }
                .settingsRow(g)
            }

            Section {
                legalRow(Copy.common.legal.privacy, page: .privacy)
                legalRow(Copy.common.legal.terms, page: .terms)
            } footer: {
                if let appVersion, let appBuild {
                    Text(verbatim: Copy.settings.root.version(version: appVersion, build: appBuild))
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(g.explanation)
                        .frame(maxWidth: .infinity, alignment: .center)
                        .padding(.top, 8)
                }
            }
        }
        .settingsList(g)
        .navigationTitle(Copy.settings.title)
        .toolbar {
            if let onDone {
                ToolbarItem(placement: .confirmationAction) {
                    Button(action: onDone) {
                        Text(verbatim: Copy.settings.done)
                            .fontWeight(.semibold)
                    }
                    .tint(g.ink)
                }
            }
        }
    }

    /// The Profile row: the live puck and the name, or "Add your name", or "Guest".
    private var profileRow: some View {
        HStack(spacing: 14) {
            RosterPuckView(
                member: identity.rosterMember(name: identity.isGuest ? nil : currentName),
                ground: g.ground, diameter: 52)
            Text(verbatim: profileName)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(hasName ? g.ink : g.explanation)
                .lineLimit(1)
        }
        .padding(.vertical, 6)
    }

    private var hasName: Bool {
        identity.isGuest || !(currentName ?? "").isEmpty
    }

    private var profileName: String {
        if identity.isGuest { return Copy.common.guest }
        if let currentName, !currentName.isEmpty { return currentName }
        return Copy.settings.profile.addName
    }

    private var accountRowValue: String? {
        identity.isGuest
            ? Copy.common.guest
            : ArrivalCopy.settingsProviderRowValue(identity.provider)
    }

    /// The App icon row: the current icon's name, then its picture at the size of a Settings
    /// icon, trailing.
    private func appIconRow(_ current: AppIconChoice) -> some View {
        HStack(spacing: 12) {
            Text(verbatim: Copy.settings.appIcon.title)
                .foregroundStyle(g.ink)
            Spacer(minLength: 8)
            Text(verbatim: current.name)
                .foregroundStyle(g.explanation)
                .lineLimit(1)
            AppIconPicture(choice: current, dark: g.ground.isDark, lifted: false)
                .frame(width: 30, height: 30)
        }
        .accessibilityElement(children: .combine)
    }

    /// A legal row: a button that asks the composition root for the Safari sheet, the
    /// trailing arrow saying it leaves the tree.
    private func legalRow(_ label: String, page: LegalPage) -> some View {
        Button {
            onOpenLegal(page)
        } label: {
            HStack {
                Text(verbatim: label)
                    .foregroundStyle(g.ink)
                Spacer(minLength: 8)
                Image(systemName: "arrow.up.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(g.explanation)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
        }
        .settingsRow(g)
    }

    // MARK: - Pages

    @ViewBuilder
    private func page(_ route: SettingsRoute) -> some View {
        switch route {
        case .profile:
            SettingsProfilePage(
                identity: identity,
                currentName: $currentName,
                onSaveDisplayName: onSaveDisplayName)
        case .reactions:
            if let reactionSets, let onSaveReactionSet {
                SettingsReactionsPage(
                    store: reactionSets,
                    isGuest: identity.isGuest,
                    onSave: onSaveReactionSet)
            }
        case .solving:
            SettingsSolvingPage(prefs: typingPrefs, accent: identity.identityColor)
        case .colors:
            SettingsColorsPage()
        case .appIcon:
            if let appIcons {
                SettingsAppIconPage(store: appIcons)
            }
        case .account:
            SettingsAccountPage(
                provider: identity.provider,
                isGuest: identity.isGuest,
                features: identity.features,
                onSignOut: onSignOut,
                onDeleteAccount: onDeleteAccount)
        }
    }
}

// MARK: - Previews

/// A throwaway store so a preview's toggles never persist into the shared defaults.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
func previewTypingPrefs() -> NavigationSettingsStore {
    NavigationSettingsStore(defaults: UserDefaults(suiteName: "preview.settings") ?? .standard)
}

/// The reactions twin: a throwaway personal-set store off the shared defaults.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
func previewReactionSets() -> ReactionSetStore {
    ReactionSetStore(defaults: UserDefaults(suiteName: "preview.settings") ?? .standard)
}

@available(iOS 17.0, macOS 14.0, *)
@MainActor
func previewSettings(
    name: String? = "Ada Lovelace", provider: AccountProvider? = .discord,
    isGuest: Bool = false, path: [SettingsRoute] = []
) -> SettingsScreen {
    SettingsScreen(
        identity: AccountIdentity(
            userId: "11111111-2222-3333-4444-555555555555",
            displayName: name, provider: provider, isGuest: isGuest),
        typingPrefs: previewTypingPrefs(),
        appVersion: "1.0",
        appBuild: "12",
        onSignOut: {},
        onDeleteAccount: { ArrivalFailure(code: nil) },
        onSaveDisplayName: { name in .saved(canonical: name) },
        reactionSets: previewReactionSets(),
        onSaveReactionSet: { set in .saved(set) },
        onOpenLegal: { _ in },
        liveActivitySystemEnabled: true,
        initialPath: path)
}

#Preview("Settings, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings()
    }
}

#Preview("Settings, no name, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(name: nil, provider: .apple)
            .preferredColorScheme(.dark)
    }
}
