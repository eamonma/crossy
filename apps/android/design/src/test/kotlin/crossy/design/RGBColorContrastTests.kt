package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

// Mirrors the contrast helpers on apps/ios/Sources/CrossyDesign/RGBColor.swift: WCAG 2.x relative
// luminance and contrast, and the straight sRGB mix an alpha coat lands as. The board's rim rule
// (GridGround.rim) runs on these in production, so their arithmetic is pinned against known values.
class RGBColorContrastTests {
    @Test
    fun contrast_isTheWcagRatio_orderFree() {
        assertEquals(21.0, RGBColor(0x000000).contrast(RGBColor(0xFFFFFF)), 1e-9)
        assertEquals(1.0, RGBColor(0x777777).contrast(RGBColor(0x777777)), 1e-9)
        val a = RGBColor(0x34333E)
        val b = RGBColor(0x050408)
        assertEquals(a.contrast(b), b.contrast(a), 1e-12)
        // apps/ios/DESIGN.md §5: Observatory board cell to block, 1.64:1.
        assertEquals(1.64, a.contrast(b), 0.005)
    }

    @Test
    fun relativeLuminance_spansZeroToOne() {
        assertEquals(0.0, RGBColor(0x000000).relativeLuminance, 1e-12)
        assertEquals(1.0, RGBColor(0xFFFFFF).relativeLuminance, 1e-12)
    }

    @Test
    fun mixed_isAStraightSrgbMix_clampedAndRounded() {
        val black = RGBColor(0x000000)
        val white = RGBColor(0xFFFFFF)
        assertEquals(black, black.mixed(white, 0.0))
        assertEquals(white, black.mixed(white, 1.0))
        assertEquals(RGBColor(0x808080), black.mixed(white, 0.5))
        assertEquals(white, black.mixed(white, 3.0))
        assertEquals(black, black.mixed(white, -1.0))
    }
}
