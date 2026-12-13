// The room's one warm note. Chrome emphasis is achromatic everywhere else
// (apps/ios/DESIGN.md §3: the only color the room carries is presence, a person
// passing beneath the glass), but the completion panel earned a gold exactly as the
// web panel does (owner ruling 2026-07-13, the approved mock), and the check vote's
// hold and card borrowed it. The panel retired on iOS (ROADMAP 18.5.6); the vote keeps
// the gold. Paired per ground like the roster colors (ID-8), tuned to hold on bone and
// on void so neither ground washes the accent out.

import CrossyDesign

public enum AnalysisPalette {
    /// The gold for lines and marks: the check vote's hold ring and its card's accent.
    /// Brighter on the dark ground, where a muted gold would sink into the void.
    public static func gold(_ ground: GridGround) -> RGBColor {
        ground.isDark ? RGBColor(0xC6A24E) : RGBColor(0xA6812F)
    }
}
