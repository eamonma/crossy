// The Reactions page (design/settings/UX.md, "Reactions"). The five stand as the room's
// open fan over a mock clue bar, in the fan's own glass, so the person edits the thing
// they will see. Tap one to select it (a ring and a lift): that emoji is the replace
// target. A Suggested pick replaces it and saves at once through PATCH /me; a pick
// already in the set swaps the two (ReactionSetEdit). The grid's last cell opens a sheet
// with one field on the system emoji keyboard, filtered by ReactionSetSpec. Reset to
// defaults stands only when the set differs from them. One commit model: no Edit, no
// Save, no Cancel. Errors render inline under the stage, keyed on the code.

import CrossyProtocol
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsReactionsPage: View {
    /// The shared personal-set store (D25): the stage re-renders from it after a save,
    /// and every open room's fan follows the same instance.
    let store: ReactionSetStore
    let isGuest: Bool
    /// PATCH /me (nil resets), digested; the composition root mirrors a saved set.
    let onSave: ([String]?) async -> ReactionSetOutcome

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var selected = 0
    @State private var saving = false
    @State private var errorCode: String?
    @State private var hasError = false
    @State private var choosingAny = false

    private var g: SettingsGround { SettingsGround(colorScheme) }

    var body: some View {
        List {
            Section {
                stage
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
            } header: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: ArrivalCopy.settingsReactionsIntro)
                    Text(verbatim: ArrivalCopy.settingsReactionsIntroTouch)
                }
                .font(.subheadline)
                .foregroundStyle(g.explanation)
                .textCase(nil)
                .padding(.bottom, 6)
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    if hasError {
                        SettingsErrorLine(text: ArrivalCopy.reactionSetError(forCode: errorCode))
                    }
                    SettingsFooter(text: ArrivalCopy.settingsReactionsEditInstruction, g: g)
                }
            }

            Section {
                grid
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 10))
            } header: {
                Text(verbatim: ArrivalCopy.settingsReactionSuggested)
                    .foregroundStyle(g.explanation)
            } footer: {
                if !showsReset { scopeFooter }
            }

            if showsReset {
                Section {
                    Button {
                        Task { await save(nil) }
                    } label: {
                        Text(verbatim: ArrivalCopy.settingsReactionSetReset)
                            .foregroundStyle(g.ink)
                    }
                    .disabled(saving)
                    .settingsRow(g)
                } footer: {
                    scopeFooter
                }
            }
        }
        .settingsList(g)
        .settingsPageTitle(ArrivalCopy.settingsReactionsTitle)
        .sheet(isPresented: $choosingAny) {
            AnyEmojiSheet(
                target: slots[safe: selected] ?? "",
                g: g,
                onPick: { emoji in
                    choosingAny = false
                    pick(emoji)
                })
        }
    }

    private var slots: [String] { store.slots }

    private var showsReset: Bool { ReactionSetEdit.showsReset(personal: store.personal) }

    private var scopeFooter: some View {
        SettingsFooter(
            text: isGuest
                ? ArrivalCopy.settingsReactionsGuestFooter : ArrivalCopy.settingsReactionsFooter,
            g: g)
    }

    // MARK: - The stage: the open fan over a mock clue bar

    /// A slice of the room: the fan's glass row standing open over the react button,
    /// both above a clue bar, all on the canvas the board sits on.
    private var stage: some View {
        VStack(alignment: .trailing, spacing: CGFloat(ReactionFan.rowGap)) {
            fanRow
            Image(systemName: "face.smiling")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(g.ink)
                .frame(width: ReactionFan.buttonSize, height: ReactionFan.buttonSize)
                .modifier(FanButtonGlass(pressed: true))
                .accessibilityHidden(true)
            mockClueBar
        }
        .padding(.top, 18)
        .padding(.bottom, 12)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(g.canvas))
    }

    private var fanRow: some View {
        HStack(spacing: CGFloat(ReactionFanLayout.slotSpacing)) {
            ForEach(Array(slots.enumerated()), id: \.offset) { index, emoji in
                stageEmoji(index: index, emoji: emoji)
            }
        }
        .padding(CGFloat(ReactionFanLayout.capsulePadding))
        .modifier(FanRowGlass())
    }

    private func stageEmoji(index: Int, emoji: String) -> some View {
        let isSelected = index == selected
        return Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) { selected = index }
        } label: {
            ZStack {
                Text(verbatim: emoji)
                    .font(.system(size: 26))
                    .opacity(isSelected && saving ? 0.25 : 1)
                if isSelected && saving {
                    ProgressView().tint(g.ink)
                }
            }
            .frame(
                width: CGFloat(ReactionFanLayout.slotSize),
                height: CGFloat(ReactionFanLayout.slotSize))
            .background {
                if isSelected {
                    Circle()
                        .fill(g.cell)
                        .shadow(color: .black.opacity(0.16), radius: 6, y: 4)
                    Circle().strokeBorder(g.ink, lineWidth: 2)
                }
            }
            .offset(y: isSelected && !reduceMotion ? -6 : 0)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(
            Text(verbatim: ArrivalCopy.settingsReactionLabel(position: index + 1, emoji: emoji)))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    /// The clue bar the fan stands over in a room, its text quieted to a placeholder: the
    /// stage is about the fan, and a real clue would be copy the page never says.
    private var mockClueBar: some View {
        HStack(spacing: 10) {
            Capsule().fill(g.explanation.opacity(0.55)).frame(width: 26, height: 8)
            Capsule().fill(g.explanation.opacity(0.3)).frame(height: 8)
                .frame(maxWidth: 150)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 18)
        .frame(maxWidth: .infinity)
        .frame(height: 44)
        .modifier(ChromeGlassSurface(cornerRadius: 22))
        .accessibilityHidden(true)
    }

    // MARK: - Suggested

    private var grid: some View {
        let columns = Array(
            repeating: GridItem(.flexible(), spacing: 4), count: ReactionSetEdit.gridColumns)
        return LazyVGrid(columns: columns, spacing: 4) {
            ForEach(ReactionSetEdit.suggested, id: \.self) { emoji in
                Button {
                    pick(emoji)
                } label: {
                    Text(verbatim: emoji)
                        .font(.system(size: 24))
                        .frame(maxWidth: .infinity)
                        .frame(height: 40)
                        .background(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(g.ink.opacity(slots.contains(emoji) ? 0.07 : 0)))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(saving)
                .accessibilityLabel(Text(verbatim: ArrivalCopy.settingsReactionPickLabel(emoji)))
            }
            Button {
                choosingAny = true
            } label: {
                Image(systemName: "plus")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(g.ink)
                    .frame(maxWidth: .infinity)
                    .frame(height: 40)
                    .background(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .fill(g.canvas))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(saving)
            .accessibilityLabel(Text(verbatim: ArrivalCopy.settingsReactionFieldLabel))
        }
    }

    // MARK: - Saving

    /// A pick lands on the selected emoji (or swaps with its twin), gated locally by the
    /// spec so a bad set names its rule without a round trip, then saves at once.
    private func pick(_ emoji: String) {
        guard !saving else { return }
        let candidate = ReactionSetEdit.placing(emoji, at: selected, in: slots)
        guard candidate != slots else { return }
        if let violation = ReactionSetSpec.validate(candidate) {
            errorCode = violation.rawValue
            hasError = true
            return
        }
        Task { await save(candidate) }
    }

    /// The one write path (PATCH /me; nil resets). On success the composition root has
    /// mirrored the canonical set into the store, so the stage re-renders itself and the
    /// open fan follows. A rejection renders inline and the set stands (retryable).
    private func save(_ set: [String]?) async {
        guard !saving else { return }
        saving = true
        hasError = false
        errorCode = nil
        defer { saving = false }

        switch await onSave(set) {
        case .saved:
            break
        case .rejected(let code):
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

/// The any-emoji sheet: one field on the system emoji keyboard, filtered by the spec.
/// A valid emoji picks at once (the newest grapheme wins when the keyboard appends);
/// anything else filters back out and the gentle rule shows.
@available(iOS 17.0, macOS 14.0, *)
private struct AnyEmojiSheet: View {
    let target: String
    let g: SettingsGround
    let onPick: (String) -> Void

    @State private var draft = ""
    @State private var ruleNudge = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: ArrivalCopy.settingsReactionReplaceHeading(target))
                .font(.headline)
                .foregroundStyle(g.ink)
            field
                .padding(.vertical, 8)
                .padding(.horizontal, 14)
                .modifier(ChromeGlassSurface(cornerRadius: 12))
            if ruleNudge {
                Text(verbatim: ArrivalCopy.settingsReactionRule)
                    .font(.footnote)
                    .foregroundStyle(g.explanation)
                    .accessibilityAddTraits(.isStaticText)
            }
            Spacer(minLength: 0)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(g.canvas.ignoresSafeArea())
        .presentationDetents([.height(190)])
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder
    private var field: some View {
        #if os(iOS)
            EmojiKeyboardField(
                text: $draft, placeholder: ArrivalCopy.settingsReactionFieldPrompt,
                focusOnAppear: true
            )
            .frame(height: 32)
            .accessibilityLabel(ArrivalCopy.settingsReactionFieldLabel)
            .onChange(of: draft) { old, new in filter(from: old, to: new) }
        #else
            TextField(ArrivalCopy.settingsReactionFieldPrompt, text: $draft)
                .textFieldStyle(.plain)
                .font(.system(size: 22))
                .accessibilityLabel(ArrivalCopy.settingsReactionFieldLabel)
                .onChange(of: draft) { old, new in filter(from: old, to: new) }
        #endif
    }

    /// The validator gate: a single emoji picks; more than one grapheme keeps only the
    /// newest when it stands alone as an emoji; anything else filters out with the rule.
    private func filter(from old: String, to new: String) {
        guard new != old else { return }
        if new.isEmpty {
            ruleNudge = false
            return
        }
        if ReactionSetSpec.isReactionEmoji(new) {
            onPick(new)
            return
        }
        let newest = String(new.suffix(1))
        if new.count > 1, ReactionSetSpec.isReactionEmoji(newest) {
            onPick(newest)
        } else {
            draft = old
            ruleNudge = true
        }
    }
}

extension Array {
    fileprivate subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

#Preview("Reactions, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.reactions])
    }
}

#Preview("Reactions, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.reactions])
            .preferredColorScheme(.dark)
    }
}
