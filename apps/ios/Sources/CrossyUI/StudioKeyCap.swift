// The solving room's own key and glass, for the Studio's bottom row and card. Nothing here is new: it
// opens DeckKeyCap, the deck's glass container and the chrome's frosted surface to CrossyStudioUI, so the
// Studio is made of the room's parts.

import CrossyDesign
import SwiftUI

/// One key of the deck: the glass cap, the press pop, the tick and the action at touch-down.
@MainActor
public struct StudioKeyCap<Label: View>: View {
    private let ground: GridGround
    private let width: CGFloat
    private let height: CGFloat
    private let name: String
    private let hint: String?
    private let action: () -> Void
    private let release: () -> Void
    private let label: () -> Label

    public init(
        ground: GridGround, width: CGFloat, height: CGFloat, name: String, hint: String? = nil,
        action: @escaping () -> Void, release: @escaping () -> Void = {},
        @ViewBuilder label: @escaping () -> Label
    ) {
        self.ground = ground
        self.width = width
        self.height = height
        self.name = name
        self.hint = hint
        self.action = action
        self.release = release
        self.label = label
    }

    public var body: some View {
        DeckKeyCap(
            ground: ground, width: max(0, width), height: height, accessibilityName: name,
            accessibilityHint: hint, action: action, release: release, label: label)
    }
}

/// Keys side by side, in the deck's own glass container.
@MainActor
public struct StudioKeyRow<Content: View>: View {
    private let content: () -> Content
    public init(@ViewBuilder content: @escaping () -> Content) { self.content = content }
    public var body: some View {
        #if os(iOS)
            if #available(iOS 26.0, *) {
                GlassEffectContainer(spacing: DeckLayout.keySpacing) { content() }
            } else {
                content()
            }
        #else
            content()
        #endif
    }
}

extension View {
    /// A key's surface on something that is not a key: the deck's glass, or its fallbacks.
    public func studioKeySurface(_ ground: GridGround, pressed: Bool = false) -> some View {
        modifier(KeySurface(ground: ground, pressed: pressed))
    }
    /// The chrome's frosted glass, as the room's clue slot wears it.
    public func studioChromeGlass(cornerRadius: CGFloat) -> some View {
        modifier(ChromeGlassSurface(cornerRadius: cornerRadius))
    }
}
