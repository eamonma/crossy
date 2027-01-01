// A wide home from a keyboard. The arrows go through the list, Return opens the room at the table and Command-F searches.
// New game and Back from whatever has the window are in the menu bar, where the system shows them with their keys. A
// phone's home gives none, so a phone has no menus it did not have.

#if os(iOS)
    import CrossyCopy
    import SwiftUI
    import UIKit

    /// What the menus do now. Nil is one with nothing to do.
    struct HomeActs {
        var newGame: (() -> Void)?
        var back: (() -> Void)?
    }

    extension FocusedValues {
        @Entry var homeActs: HomeActs?
    }

    public struct HomeCommands: Commands {
        @FocusedValue(\.homeActs) private var acts

        public init() {}

        public var body: some Commands {
            CommandGroup(after: .newItem) { item(Copy.shell.nav.newGame, \.newGame, "n") }
            CommandGroup(after: .sidebar) { item(Copy.room.back, \.back, "[") }
        }

        /// There for as long as the home is wide, and dimmed with nothing to do: an item that came and went would not have
        /// its key until the system next built the menus.
        @ViewBuilder private func item(
            _ name: String, _ act: KeyPath<HomeActs, (() -> Void)?>, _ key: KeyEquivalent
        ) -> some View {
            if let acts {
                Button(name) { self.acts?[keyPath: act]?() }
                    .keyboardShortcut(key, modifiers: .command)
                    .disabled(acts[keyPath: act] == nil)
            }
        }
    }

    /// The arrows and Return, which no menu has, and Command-F, which the system's own Find has in its menu. They belong to
    /// whoever is first responder, so home is that while it is in front and nobody is typing. A SwiftUI shortcut on these
    /// keys is lost to the system's focus.
    struct HomeListKeys: UIViewControllerRepresentable {
        /// Home is in front, with nothing over it and no search being typed.
        let isWanted: Bool
        let onStep: (Int) -> Void
        let onOpen: () -> Void
        let onSearch: () -> Void

        func makeUIViewController(context: Context) -> Responder { Responder() }

        func updateUIViewController(_ responder: Responder, context: Context) {
            responder.onStep = onStep
            responder.onOpen = onOpen
            responder.onSearch = onSearch
            responder.isWanted = isWanted
        }

        final class Responder: UIViewController {
            var onStep: (Int) -> Void = { _ in }
            var onOpen: () -> Void = {}
            var onSearch: () -> Void = {}
            var isWanted = false {
                didSet { if isWanted != oldValue { DispatchQueue.main.async { [weak self] in self?.settle() } } }
            }

            override var canBecomeFirstResponder: Bool { isWanted }

            override var keyCommands: [UIKeyCommand]? {
                [
                    key(UIKeyCommand.inputUpArrow, #selector(up)), key(UIKeyCommand.inputDownArrow, #selector(down)),
                    key("f", #selector(search), held: .command, Copy.rooms.search),
                ]
            }

            private func key(
                _ input: String, _ act: Selector, held: UIKeyModifierFlags = [], _ name: String? = nil
            ) -> UIKeyCommand {
                let key = UIKeyCommand(input: input, modifierFlags: held, action: act)
                key.discoverabilityTitle = name
                key.wantsPriorityOverSystemBehavior = true
                return key
            }

            @objc private func up() { if isInFront { onStep(-1) } }
            @objc private func down() { if isInFront { onStep(1) } }
            @objc private func search() { if isInFront { onSearch() } }

            /// No sheet is over home. It can be first responder still under one.
            private var isInFront: Bool { view.window?.rootViewController?.presentedViewController == nil }

            /// Return as a press and not as a command: the system keeps the command for whatever has its focus.
            override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
                let isReturn = presses.contains { press in
                    press.key.map { [.keyboardReturnOrEnter, .keypadEnter].contains($0.keyCode) && $0.modifierFlags.isEmpty } ?? false
                }
                if isReturn, isInFront { onOpen() } else { super.pressesBegan(presses, with: event) }
            }

            override func viewDidAppear(_ animated: Bool) {
                super.viewDidAppear(animated)
                settle()
                // The system can take this away as the app goes behind, and does not give it back.
                NotificationCenter.default.addObserver(
                    self, selector: #selector(settle), name: UIApplication.didBecomeActiveNotification, object: nil)
            }

            override func viewWillDisappear(_ animated: Bool) {
                super.viewWillDisappear(animated)
                NotificationCenter.default.removeObserver(
                    self, name: UIApplication.didBecomeActiveNotification, object: nil)
                resignFirstResponder()
            }

            @objc private func settle() {
                if isWanted { becomeFirstResponder() } else { resignFirstResponder() }
            }
        }
    }
#endif
