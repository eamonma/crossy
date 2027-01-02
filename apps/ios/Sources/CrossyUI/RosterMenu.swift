// The roster as a system presentation (owner ruling 2026-07-10, the morph lab's
// verdict for the Mail mechanism, with no reservations). Mail's "..." button is
// a stock menu, and its goo is the presentation system's own: menus flow out of
// the glass controls that present them (WWDC25 session 323), the shader
// blending the departing pill into the arriving surface. Frame study of the
// owner's recording proved that blend unreachable by hand (soft mid-flight
// edges are two shapes' fields merging, not a tweened rect), so the players
// pill now IS a Menu label and the system owns the morph. The custom roster
// panel and its puck riders retired with this; the GlassMorph single-surface
// grammar remains the law for drag-scrubbed morphs (the melt, SP-i1) and the
// stats card.
//
// Menu rows carry rendered puck images: a non-template image passes through in
// full color (Messages' pin menus show contact photos), where a symbol would
// template to gray. Name is the title, the quiet state word the subtitle
// (ID-5 lexicon), and the spectator's one affordance, Join in, is a real menu
// action. Presence order is RosterList's, the same rule the pill cluster reads.
//
// Two caveats, both deliberate: a Menu inside a GlassEffectContainer breaks its
// morph on 26.1 (ecosystem finding), so this pill stands OUTSIDE the cluster's
// container; and the system glass button cannot read the clarity beat's
// environment flag, a gap that rides the clarity beat's own pending keep-or-cut
// ruling.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct RosterMenu: View {
    let ground: GridGround
    let members: [RosterMember]
    let selfUserId: String?
    /// The room's status: Join in stands only while the room runs (RosterList.offersJoinIn).
    let status: RoomStatus
    let onJoinIn: () -> Void
    /// Kick a member (owner ruling 2026-07-10: the host can remove from the
    /// participants panel). The composition root wires this to the REST call
    /// (`DELETE /games/{id}/members/{userId}`); the fixture no-ops. The menu
    /// offers it only to a host, and never on the host's own row.
    let onKick: (String) -> Void
    /// Move the camera to a member's live cursor (owner ruling: for the host it
    /// sits next to Kick; for a non-host it takes the slot Kick would occupy).
    /// Wired to `SelectionModel.jump(to:)`, the same target GridCamera's follow
    /// already rides for a clue-browser jump. Offered only when
    /// `RosterList.canJump` holds; the fixture no-ops.
    let onGoTo: (RosterMember) -> Void
    /// Steps back from the board to everyone round it, and comes back (Around/). A press on the faces
    /// then does this, and holding them opens the menu. Nil where there is no board to step back from,
    /// or no room to: a press opens the menu, as it always did.
    var onStepBack: (() -> Void)? = nil

    /// With VoiceOver a press opens the menu, which has everything in it, and stepping back is an action
    /// by name: a menu behind a hold is one nobody is told of.
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    private var press: (() -> Void)? { voiceOver ? nil : onStepBack }

    /// The member a host is confirming a kick for. A Menu action cannot present
    /// its own dialog (the menu dismisses on tap), so the tap stages the target
    /// and the confirmationDialog fires on the pill itself.
    @State private var kickTarget: RosterMember?

    /// The shared avatar cache the room injects (the pill cluster and the rows read
    /// the same instance). Reading it here resolves the row snapshots' images; a
    /// surface with no cache renders every row as its initial.
    @Environment(\.avatarImageCache) private var avatarCache

    var body: some View {
        if members.isEmpty {
            // The welcome has not landed: an empty cluster squishes the glass
            // capsule into a blob (owner device finding 2026-07-10). A hollow
            // puck holds the pill's register until the room arrives; it is not
            // a control yet, so touches pass through and VoiceOver skips it.
            placeholderPill
        } else {
            presentedPill
        }
    }

    private var presentedPill: some View {
        Group {
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    // The verified recipe from the morph lab: a plain label in
                    // the system's glass button style; the menu morphs out of
                    // the control. The pill's own ChromeGlassSurface would
                    // stand glass the presentation does not know.
                    menu.buttonStyle(.glass)
                } else {
                    fallbackMenu
                }
            #else
                fallbackMenu
            #endif
        }
        .accessibilityLabel(Text(verbatim: Copy.room.roster.label(count: members.count)))
        .modifier(StepBackAction(perform: onStepBack))
        // The one destructive confirm (system confirmationDialog): a Menu row
        // cannot host its own dialog, so the host's tap stages the target and
        // the dialog fires here. The system owns the red; the menu stays plain.
        .confirmationDialog(
            kickTarget.map(RosterList.removeTitle) ?? "",
            isPresented: kickConfirmationBinding,
            titleVisibility: .visible,
            presenting: kickTarget
        ) { member in
            Button(Copy.room.roster.remove.confirm, role: .destructive) { onKick(member.userId) }
            Button(Copy.room.roster.remove.cancel, role: .cancel) {}
        } message: { _ in
            Text(verbatim: Copy.room.roster.remove.body)
        }
    }

    /// The confirmation's presentation binding: present while a target is
    /// staged, clear it on dismiss.
    private var kickConfirmationBinding: Binding<Bool> {
        Binding(
            get: { kickTarget != nil },
            set: { if !$0 { kickTarget = nil } })
    }

    /// The loading register: one hollow puck in the same geometry the loaded
    /// pill starts with (self is always a member once the room lands), so the
    /// roster's arrival fills a circle that was already standing instead of
    /// materializing new chrome.
    private var placeholderPill: some View {
        Group {
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    Button {} label: {
                        placeholderPuck
                            .frame(height: ChromeLayout.pillHeight - 14)
                    }
                    .buttonStyle(.glass)
                } else {
                    placeholderFallback
                }
            #else
                placeholderFallback
            #endif
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private var placeholderFallback: some View {
        placeholderPuck
            .padding(.horizontal, 10)
            .frame(height: ChromeLayout.pillHeight)
            .modifier(ChromeGlassSurface(cornerRadius: ChromeLayout.pillCornerRadius))
    }

    /// A hollow circle at the away member's strength: someone will be here.
    private var placeholderPuck: some View {
        Circle()
            .stroke(Color(rgb: ground.tokens.number).opacity(0.35), lineWidth: 1.5)
            .frame(width: 24, height: 24)
    }

    /// Below 26 (and the macOS test build) the same Menu presents the system's
    /// plain menu from the pill's fallback material: one mechanism, the §4
    /// one-fallback rule. This branch draws its own capsule, so the label
    /// carries the pill's full geometry.
    private var fallbackMenu: some View {
        pressable {
            pillContent
                .padding(.horizontal, 10)
                .frame(height: ChromeLayout.pillHeight)
                .contentShape(Capsule())
                .modifier(
                    ChromeGlassSurface(cornerRadius: ChromeLayout.pillCornerRadius))
        }
        .buttonStyle(.plain)
    }

    /// The system glass button pads and shapes its own capsule, so it takes
    /// the bare cluster: a full pill frame on the label stacks the button's
    /// padding on ours and inflates the pill out of the bar's register (owner
    /// device finding 2026-07-10). Bare pucks alone land short (~38 pt), so
    /// the label carries just enough height that content plus the style's
    /// ~7 pt sides meets the register. Measured on the 26.5 sim; retune at
    /// I2e if an OS revision repads.
    private var menu: some View {
        pressable {
            pillContent
                .frame(height: ChromeLayout.pillHeight - 14)
        }
    }

    /// The menu, on a press, or on a hold where a press steps back from the board.
    @ViewBuilder
    private func pressable(@ViewBuilder label: () -> some View) -> some View {
        if let press {
            Menu {
                rows
            } label: {
                label()
            } primaryAction: {
                press()
            }
        } else {
            Menu {
                rows
            } label: {
                label()
            }
        }
    }

    // MARK: The pill (the cluster at rest, unchanged vocabulary)

    private var pillContent: some View {
        let cluster = RosterList.cluster(members)
        return HStack(spacing: 4) {
            HStack(spacing: -7) {
                ForEach(cluster.pucks) { member in
                    RosterPuckView(member: member, ground: ground, diameter: 24)
                }
            }
            if cluster.overflow > 0 {
                Text(verbatim: Copy.room.overflow(count: cluster.overflow))
                    .font(.system(size: 11, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color(rgb: ground.tokens.number))
            }
        }
    }

    // MARK: The rows (people, then the spectator's one action)

    @ViewBuilder
    private var rows: some View {
        let hosting = RosterList.selfIsHost(members, selfUserId: selfUserId)
        // Presence split (PROTOCOL.md §4 `connected`): the people here now lead in their own
        // Section, the away members gather below theirs, skipped when nobody is away so no ghost
        // header stands. A menu Section carries the quiet grouping header the system draws; the
        // away pucks already render dimmed (RosterPuckBody), so the section reads calm.
        let split = RosterList.sections(members, selfUserId: selfUserId)
        Section(Copy.room.roster.section.here) {
            ForEach(split.here) { member in
                personRow(member, hosting: hosting)
            }
        }
        if !split.away.isEmpty {
            Section(Copy.room.roster.section.away) {
                ForEach(split.away) { member in
                    personRow(member, hosting: hosting)
                }
            }
        }
        if RosterList.offersJoinIn(members, selfUserId: selfUserId, status: status) {
            Divider()
            Button(action: onJoinIn) {
                Label(Copy.room.spectator.joinIn, systemImage: "person.badge.plus")
            }
        }
    }

    /// One person's row. For a host looking at anyone else, the row is a nested
    /// Menu (Menu supports nesting) holding Go to (when the member has a live
    /// cursor, PROTOCOL.md §4, §9) next to the destructive remove action, which
    /// stages the kick confirmation. For a non-host looking at anyone else, Go to
    /// takes the slot Kick would occupy: the same nested Menu, minus the remove
    /// action neither the menu nor the server would honor. A row with neither
    /// action (no cursor to jump to, and no kick to offer) is the plain
    /// non-action button that dismisses like Mail's do (a person is not an
    /// action); self's own row is always this plain row, since you never jump to
    /// or kick yourself.
    @ViewBuilder
    private func personRow(_ member: RosterMember, hosting: Bool) -> some View {
        let jumpable = RosterList.canJump(member)
        let kickable = hosting && RosterList.canKick(member, selfUserId: selfUserId)
        if jumpable || kickable {
            Menu {
                if jumpable {
                    Button { onGoTo(member) } label: {
                        Label(Copy.room.roster.goTo, systemImage: "scope")
                    }
                }
                if kickable {
                    Button(role: .destructive) { kickTarget = member } label: {
                        Label(Copy.room.roster.remove.action, systemImage: "person.badge.minus")
                    }
                }
            } label: {
                personLabel(member)
            }
        } else {
            Button {} label: { personLabel(member) }
        }
    }

    private func personLabel(_ member: RosterMember) -> some View {
        Label {
            Text(verbatim: member.displayName)
            if let word = RosterList.stateWord(member) {
                Text(verbatim: word)
            }
        } icon: {
            RosterPuckArt.image(
                member: member, ground: ground, avatar: resolvedAvatar(member))
        }
    }

    /// The cache's image for this member, or nil when there is no url, it is still
    /// loading, or there is no cache. Read during body so the rows rebuild (and the
    /// snapshot re-renders with the image) once the shared cache publishes.
    private func resolvedAvatar(_ member: RosterMember) -> Image? {
        guard let url = member.avatarUrl, let cache = avatarCache else { return nil }
        return cache.image(for: url)
    }
}

/// Stepping back, by name, for assistive technology.
private struct StepBackAction: ViewModifier {
    let perform: (() -> Void)?

    func body(content: Content) -> some View {
        if let perform {
            content.accessibilityAction(named: Text(verbatim: Copy.room.around.step)) { perform() }
        } else {
            content
        }
    }
}

// MARK: - Rendered pucks

/// Menu rows take a rendered Image, not a live view (a system Menu rasterizes its rows
/// and never refreshes them once open), so each puck renders once per (member, ground,
/// avatar) through ImageRenderer at 3x and caches. The render bakes in the away dim
/// (RosterPuckBody's own opacity); non-template, so color and photo survive the menu.
///
/// The snapshot bakes in whatever the caller resolved from the avatar cache: the image
/// when it is present, else the colored initial, the same first-class fallback a null or
/// failed url gets everywhere (PROTOCOL.md §4). The pill cluster is a live surface always
/// on screen before the menu, so it has usually loaded the image into the shared cache by
/// the time the menu opens; a rare avatar still in flight then shows the initial for that
/// opening and lands on the next. The row key includes an avatar token so a resolved image
/// makes a fresh snapshot instead of being masked by an earlier initials-only one.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
enum RosterPuckArt {
    /// The row diameter the retired panel used; menu icons sit comfortably here.
    static let puckDiameter: CGFloat = 26

    private static var cache: [String: PlatformImage] = [:]

    static func image(member: RosterMember, ground: GridGround, avatar: Image?) -> Image {
        guard let drawn = drawn(member: member, ground: ground, avatar: avatar) else {
            return Image(systemName: "person.crop.circle.fill")
        }
        #if canImport(UIKit)
            return Image(uiImage: drawn)
        #else
            return Image(nsImage: drawn)
        #endif
    }

    #if canImport(UIKit)
        /// The same face for a menu UIKit builds, in its own colours.
        static func uiImage(member: RosterMember, ground: GridGround, avatar: Image?) -> UIImage? {
            drawn(member: member, ground: ground, avatar: avatar)?.withRenderingMode(.alwaysOriginal)
        }
    #endif

    private static func drawn(member: RosterMember, ground: GridGround, avatar: Image?) -> PlatformImage? {
        let ink = ground.tokens.ink
        // The avatar token: the url when a resolved image is in this snapshot, else
        // empty. Without it the initials-only render would be served under the same key
        // forever, masking the image once it lands.
        let avatarToken = avatar == nil ? "" : (member.avatarUrl ?? "")
        let key = [
            member.userId, member.initial, member.wireColor,
            String(member.connected), "\(ink.red).\(ink.green).\(ink.blue)",
            avatarToken,
        ].joined(separator: "|")
        if let hit = cache[key] { return hit }

        // The puck's ring is a centered stroke (RosterPuckBody), so it overhangs the
        // frame by half its line width; the live pill has room around it, but
        // ImageRenderer rasterizes to the frame and would clip that overhang at the
        // four cardinal points (the top/left/right/bottom of the circle, where it
        // meets the bounding box). A hairline of padding gives the overhang room so
        // the ring renders whole, and it leaves the icon symmetric so the menu's
        // slotting is unmoved.
        let renderer = ImageRenderer(
            content: RosterPuckBody(
                member: member, ground: ground, diameter: puckDiameter, avatar: avatar)
                .padding(1))
        renderer.scale = 3
        #if canImport(UIKit)
            let rendered = renderer.uiImage
        #else
            let rendered = renderer.nsImage
        #endif
        if let rendered { cache[key] = rendered }
        return rendered
    }
}
