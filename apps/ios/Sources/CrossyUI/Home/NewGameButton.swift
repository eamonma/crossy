// New game, in the bar over the list beside Join: the two ways into a game are together, they end where the search under
// them ends, and nothing stands over what scrolls. In ink while the puzzles are beside the list.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import SwiftUI

    /// The bar starts and ends nearer the edges of the list than the search under it does. These bring what is in it
    /// in to the search's own edges.
    enum HomeBar {
        static let leading: CGFloat = 7
        static let trailing: CGFloat = 12
    }

    struct NewGameItem: ToolbarContent {
        let isChosen: Bool
        let action: () -> Void

        var body: some ToolbarContent {
            let item = ToolbarItem(placement: .topBarTrailing) {
                NewGameButton(isChosen: isChosen, action: action).padding(.trailing, HomeBar.trailing)
            }
            // It has a shape of its own, and wants none of the system's round it.
            if #available(iOS 26.0, *) {
                item.sharedBackgroundVisibility(.hidden)
            } else {
                item
            }
        }
    }

    private struct NewGameButton: View {
        let isChosen: Bool
        let action: () -> Void
        @Environment(\.gridGround) private var ground

        var body: some View {
            Button(action: action) {
                HStack(spacing: 6) {
                    SquareIcon.newGame.image
                    Text(verbatim: Copy.shell.nav.newGame)
                }
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Color(rgb: isChosen ? ground.tokens.canvas : ground.tokens.ink))
                .lineLimit(1)
                .fixedSize()
                .padding(.horizontal, 14)
                .frame(height: 36)
                .background(
                    Color(rgb: ground.tokens.ink).opacity(isChosen ? 1 : ground.isDark ? 0.16 : 0.09), in: Capsule()
                )
                .contentShape(Capsule().inset(by: -4))
            }
            .buttonStyle(CrewPressStyle())
            .hoverEffect(.lift)
            .accessibilityAddTraits(isChosen ? .isSelected : [])
            .accessibilityIdentifier("home-new-game")
        }
    }
#endif
