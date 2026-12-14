package crossy.ui

import crossy.ui.copy.Copy

/**
 * The brand wordmark: Crossy in Harfang Pro SemiBold, outlined by docs/design/logo/generate.py and
 * bundled as a VectorDrawable, light in res/drawable and night in res/drawable-night, each in its
 * ground's ink. The app never sets the name in live type: Harfang is an Adobe Fonts face whose file
 * may not ship in an app, and a system serif standing in for it was ruled out as "the fake typeface"
 * (docs/design/brand.md, 2026-12-14). Both files are byte-for-byte copies of the generator's
 * exports, which generate.py --check holds.
 */
object BrandWordmark {
    /** The drawable's name, light and night. */
    const val RESOURCE = "crossy_wordmark"

    /** The type size the drawable is drawn at, sp: Welcome's. */
    const val TYPE_SIZE = 30.0

    /** The drawable's nominal size: the word's ink at [TYPE_SIZE]. */
    const val WIDTH = 87.3525
    const val HEIGHT = 27.42

    /** How far the baseline sits below the drawable's top edge. The drawable is cropped to its ink,
     *  and the ink's top is the C's, 700 of the face's 1000 units above the baseline. */
    const val BASELINE_FROM_TOP = 0.7 * TYPE_SIZE

    /** What TalkBack reads: the name. */
    fun contentDescription(): String = Copy.common.appName
}
