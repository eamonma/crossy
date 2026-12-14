// The brand wordmark: Crossy in Harfang Pro SemiBold, outlined by docs/design/logo/generate.py and
// bundled here as the CrossyWordmark image set (Resources/Brand.xcassets: light as Any, dark as
// Dark, one SVG each, single scale with its vector data kept). The app never sets the name in live
// type: Harfang is an Adobe Fonts face whose file may not ship in an app, and a system serif
// standing in for it was ruled out as "the fake typeface" (docs/design/brand.md, 2026-12-14). The
// image set is a byte-for-byte copy of the generator's export, which generate.py --check holds.

import CoreGraphics
import CrossyCopy
import Foundation

enum BrandWordmark {
    /// The image set's name in Resources/Brand.xcassets.
    static let assetName = "CrossyWordmark"

    /// The type size the image set is drawn at, points: Welcome's.
    static let typeSize: CGFloat = 30

    /// The image set's nominal size, points: the word's ink at `typeSize`.
    static let size = CGSize(width: 87.3525, height: 27.42)

    /// How far the baseline sits below the image's top edge, points. The image is cropped to its
    /// ink, and the ink's top is the C's, 700 of the face's 1000 units above the baseline.
    static let baselineFromTop: CGFloat = 0.7 * typeSize

    /// What VoiceOver reads: the name.
    static var accessibilityLabel: String { Copy.common.appName }

    /// The bundle that carries the image set.
    static var bundle: Bundle { .module }
}
