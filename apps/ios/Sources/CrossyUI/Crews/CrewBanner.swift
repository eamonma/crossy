// What the crews have to say over the tabs: the line a press came to, for a few seconds, and on a page that is
// not Rooms an invitation, which stays until it is pressed (vectors/crews/placement.json, `toast`). A line goes
// first, and the invitation is there again after it. Never on a board.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import SwiftUI

public struct CrewBanner: View {
    private let crews: CrewsModel
    private let isRooms: Bool
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// `isRooms`: the page has the invitations themselves, and only lines stand over its tabs.
    public init(crews: CrewsModel, isRooms: Bool = false) {
        self.crews = crews
        self.isRooms = isRooms
    }

    public var body: some View {
        Group {
            switch crews.overTabs {
            case .message(let message):
                CrewLine(
                    text: message.text, onUndo: undo(of: message),
                    onHeld: crews.holdMessage, onAway: crews.dismissMessage
                )
                .id(message)
            case .invitation(let toast):
                if !isRooms { row(toast).modifier(CrewBannerPaper()) }
            case nil: EmptyView()
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 8)
        .animation(CrewMotion.settle(reduceMotion), value: crews.overTabs)
    }

    private func undo(of message: CrewMessage) -> (() -> Void)? {
        if message.lent != nil { return crews.undoLent }
        return message.hasUndo ? { Task { await crews.undo(message) } } : nil
    }

    @ViewBuilder
    private func row(_ toast: InvitationToast) -> some View {
        switch toast {
        case .one(let id):
            if let invitation = crews.rows[id] {
                line(
                    title: invitation.said(you: crews.you).title,
                    under: CrewWords.name(invitation.invitation.crew, you: crews.you), aside: [id]
                ) {
                    invitation.mark(you: crews.you, size: 56)
                } button: {
                    CrewJoinButton(row: invitation, crews: crews, title: Copy.rooms.join)
                }
            }
        case .several(let count, let ids):
            line(title: Copy.crews.waiting.many(count: count), under: nil, aside: ids) {
                EmptyView()
            } button: {
                CrewMainButton(Copy.crews.waiting.show, isWide: false) { crews.onShowInvitations() }
            }
        }
    }

    private func line(
        title: String, under: String?, aside: [String], @ViewBuilder picture: () -> some View,
        @ViewBuilder button: () -> some View
    ) -> some View {
        HStack(spacing: 10) {
            picture()
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: title).font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink)).lineLimit(3)
                if let under {
                    Text(verbatim: under).font(.caption).foregroundStyle(ground.crewQuiet).lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            HStack(spacing: 0) {
                button().fixedSize()
                CrewCloseButton(label: Copy.crews.waiting.putAside) { crews.putAside(aside) }
            }
        }
        .padding(.leading, 12).padding(.trailing, 2)
        // The page under the banner has the words at any size, on Rooms.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
}

/// One line over the tabs that goes by itself, with Undo where there is something to undo. A finger on the line
/// stops its time, and a swipe puts it away.
struct CrewLine: View {
    let text: String
    let onUndo: (() -> Void)?
    let onHeld: (Bool) -> Void
    let onAway: () -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(spacing: 12) {
            Text(verbatim: text).font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let onUndo {
                Button(action: onUndo) {
                    Text(verbatim: Copy.crews.said.undo).font(.subheadline.weight(.semibold))
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // Two crews can have a line at once.
                .accessibilityHint(Text(verbatim: text))
            }
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .frame(minHeight: 44)
        .padding(.horizontal, 14)
        .modifier(CrewBannerPaper())
        .crewSwipeAway(onHeld: onHeld, onAway)
        .onDisappear { onHeld(false) }
    }
}

/// What stands over the tabs, on its paper.
struct CrewBannerPaper: ViewModifier {
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity)
            .modifier(NoticePaper(ground: ground, cornerRadius: 20))
            .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
    }
}
