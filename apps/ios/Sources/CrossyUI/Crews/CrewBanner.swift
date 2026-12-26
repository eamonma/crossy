// An invitation on a page that is not Rooms: one banner over the tabs that stays until it is pressed
// (vectors/crews/placement.json, `toast`), and the line a press there came to. Never on a board.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import SwiftUI

public struct CrewBanner: View {
    private let crews: CrewsModel
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(crews: CrewsModel) { self.crews = crews }

    public var body: some View {
        Group {
            if let message = crews.message, crews.isOn {
                paper { CrewMessageLine(message: message, crews: crews).padding(.horizontal, 14) }
            } else if let toast = crews.placement?.toast {
                paper { row(toast) }
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 8)
        .animation(CrewMotion.settle(reduceMotion), value: crews.placement?.toast)
        .animation(CrewMotion.settle(reduceMotion), value: crews.message)
    }

    private func paper(@ViewBuilder _ content: () -> some View) -> some View {
        content().modifier(CrewBannerPaper())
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

/// What stands over the tabs, on its paper.
struct CrewBannerPaper: ViewModifier {
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity)
            .background(ground.crewBubble, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .shadow(color: .black.opacity(ground.isDark ? 0.4 : 0.14), radius: 12, y: 4)
            .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
    }
}
