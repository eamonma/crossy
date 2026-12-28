// The system's own menu for a clue (design/solve/ASKING.md A1, A3, A5). A held square is a
// UIContextMenuInteraction on the board: its hold, haptic, lift, sliding, submenu and way out are all
// UIKit's. Crossy says which square, what the word looks like and what is in the menu, and is told when the
// menu comes and goes. Opened by name, for VoiceOver, the same UIMenu is a UIButton's.

#if os(iOS)
    import CrossyDesign
    import SwiftUI
    import UIKit

    extension UIMenu {
        /// `avatar` is a person's picture where it has loaded; without one the face is their initial.
        @MainActor
        static func asking(
            _ menu: AskMenu, ground: GridGround, avatar: (RosterMember) -> Image?,
            onChoose: @escaping (AskMenu.Choice, ClueEntry) -> Void
        ) -> UIMenu {
            func element(_ one: AskMenu.Element) -> UIMenuElement {
                switch one {
                case .item(let item):
                    let image = item.face.map {
                        RosterPuckArt.uiImage(member: $0, ground: ground, avatar: avatar($0))
                    }
                    return UIAction(
                        title: item.title, image: image ?? UIImage(systemName: "person.2.wave.2"),
                        attributes: item.isOn ? [] : .disabled
                    ) { _ in onChoose(item.choice, menu.clue) }
                case .section(let title, let inside):
                    return UIMenu(title: title, options: .displayInline, children: inside.map(element))
                case .submenu(let title, let inside):
                    return UIMenu(
                        title: title, image: UIImage(systemName: "person.3"), children: inside.map(element))
                }
            }
            return UIMenu(title: menu.title, children: menu.elements.map(element))
        }
    }

    /// Clear, over the board and under its gestures, which are SwiftUI's and stay where they were. This view
    /// takes no touch for itself: it is where the system's interaction lives.
    struct BoardHoldView: UIViewRepresentable {
        let hold: BoardHold?
        let ground: GridGround
        let avatars: AvatarImageCache?
        /// The square under a point of this view.
        let cell: (CGPoint) -> Int?
        /// The word of a clue as it stands on the board now, placed in this view.
        let word: (ClueEntry) -> LiftedWord?
        /// A pan or a pinch has the board.
        let isBusy: Bool
        let onMenu: (Bool) -> Void

        func makeCoordinator() -> Coordinator { Coordinator(self) }

        func makeUIView(context: Context) -> UIView {
            let view = UIView()
            view.backgroundColor = .clear
            view.accessibilityElementsHidden = true
            view.addInteraction(context.coordinator.interaction)
            return view
        }

        func updateUIView(_ view: UIView, context: Context) { context.coordinator.update(self) }

        @MainActor
        final class Coordinator: NSObject, UIContextMenuInteractionDelegate {
            private(set) lazy var interaction = UIContextMenuInteraction(delegate: self)
            private var board: BoardHoldView
            private var held: HeldSquare?
            private var isUp = false

            init(_ board: BoardHoldView) { self.board = board }

            func update(_ next: BoardHoldView) {
                let wasBusy = board.isBusy
                board = next
                if isUp {
                    guard let held, next.hold?.stillStands(held) != true else { return }
                    // Not from inside SwiftUI's own update, which the menu's going would change.
                    Task { interaction.dismissMenu() }
                } else if next.isBusy, !wasBusy {
                    letGo()
                }
            }

            /// A second finger came down while the first was being held. Turning a recogniser off is how UIKit
            /// takes a touch away from it, and the interaction then puts back whatever it had begun to lift.
            private func letGo() {
                for recogniser in interaction.view?.gestureRecognizers ?? [] where recogniser.isEnabled {
                    recogniser.isEnabled = false
                    recogniser.isEnabled = true
                }
            }

            func contextMenuInteraction(
                _ interaction: UIContextMenuInteraction, configurationForMenuAtLocation location: CGPoint
            ) -> UIContextMenuConfiguration? {
                guard !board.isBusy, let hold = board.hold, let cell = board.cell(location),
                    let square = hold.held(cell)
                else { return nil }
                held = square
                let (ground, avatars) = (board.ground, board.avatars)
                return UIContextMenuConfiguration(actionProvider: { _ in
                    UIMenu.asking(
                        square.menu, ground: ground, avatar: { $0.avatarUrl.flatMap { avatars?.image(for: $0) } },
                        onChoose: hold.onChoose)
                })
            }

            func contextMenuInteraction(
                _ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
                highlightPreviewForItemWithIdentifier identifier: any NSCopying
            ) -> UITargetedPreview? { preview() }

            func contextMenuInteraction(
                _ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
                dismissalPreviewForItemWithIdentifier identifier: any NSCopying
            ) -> UITargetedPreview? { preview() }

            func contextMenuInteraction(
                _ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration,
                animator: (any UIContextMenuInteractionAnimating)?
            ) {
                guard let held else { return }
                isUp = true
                board.onMenu(true)
                board.hold?.onOpen(held)
            }

            func contextMenuInteraction(
                _ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration,
                animator: (any UIContextMenuInteractionAnimating)?
            ) {
                isUp = false
                board.onMenu(false)
            }

            /// The word, over its own squares.
            private func preview() -> UITargetedPreview? {
                guard let view = interaction.view, view.window != nil, let held,
                    let word = board.word(held.menu.clue),
                    let image = word.image(scale: view.traitCollection.displayScale)
                else { return nil }
                let picture = UIImageView(image: UIImage(cgImage: image))
                picture.frame = CGRect(origin: .zero, size: word.frame.size)
                let look = UIPreviewParameters()
                look.backgroundColor = .clear
                look.visiblePath = UIBezierPath(roundedRect: picture.bounds, cornerRadius: LiftedWord.corner)
                let middle = CGPoint(x: word.frame.midX, y: word.frame.midY)
                return UITargetedPreview(
                    view: picture, parameters: look, target: UIPreviewTarget(container: view, center: middle))
            }
        }
    }

    /// Opens the menu without a hold (A5): a button nobody sees or touches, asked for its own menu.
    struct AskMenuButton: UIViewRepresentable {
        let request: AskMenuRequest?
        let ground: GridGround
        let avatars: AvatarImageCache?
        let onChoose: (AskMenu.Choice, ClueEntry) -> Void

        final class Coordinator { var shown: UUID? }

        func makeCoordinator() -> Coordinator { Coordinator() }

        func makeUIView(context: Context) -> UIButton {
            let button = UIButton(type: .custom)
            button.showsMenuAsPrimaryAction = true
            button.isAccessibilityElement = false
            return button
        }

        func updateUIView(_ button: UIButton, context: Context) {
            guard let request else {
                button.contextMenuInteraction?.dismissMenu()
                return
            }
            guard request.id != context.coordinator.shown else { return }
            context.coordinator.shown = request.id
            button.menu = UIMenu.asking(
                request.menu, ground: ground, avatar: { $0.avatarUrl.flatMap { avatars?.image(for: $0) } },
                onChoose: onChoose)
            // The action that asked for the menu is still running.
            Task { button.performPrimaryAction() }
        }
    }
#endif
