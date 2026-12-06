// The deck's material (design/solve/ACCESSIBILITY.md A5). Clear glass is the deck's
// dress (ID-4), but under iOS Reduce Transparency or Increase Contrast the system turns
// clear glass mid grey or charcoal under the ink labels (3.2:1 and 2.0:1 measured on
// the light ground). Under either setting the keys wear paper instead: the ground's
// KeyPaperTokens, labels at 7:1 or better, an edge at 3:1 on the canvas. Below iOS 26
// with neither setting on, the one blur fallback stands (DESIGN.md §4).

public enum KeyMaterial: Equatable, Sendable {
    case glass
    case blur
    case paper

    public static func resolve(
        reduceTransparency: Bool, increasedContrast: Bool, glassAvailable: Bool
    ) -> KeyMaterial {
        if reduceTransparency || increasedContrast { return .paper }
        return glassAvailable ? .glass : .blur
    }

    /// Whether adjacent keys fuse into one surface where they meet. Only glass does, so
    /// the verb row's pieces that ride hidden inside the direction bar (17.1b) must hide
    /// on paper and blur, or they paint over the bar's face.
    public var fuses: Bool { self == .glass }
}

#if canImport(SwiftUI)
    import SwiftUI

    /// Hides a verb-row piece that rides inside the direction bar unless the keys fuse.
    struct RidingPieceVisibility: ViewModifier {
        let riding: Bool
        let ground: GridGround

        @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
        @Environment(\.colorSchemeContrast) private var colorSchemeContrast

        func body(content: Content) -> some View {
            let material = KeyMaterial.resolve(
                reduceTransparency: reduceTransparency,
                increasedContrast: colorSchemeContrast == .increased || ground.increasedContrast,
                glassAvailable: KeySurface.fusesGlass)
            content.opacity(riding && !material.fuses ? 0 : 1)
        }
    }
#endif
