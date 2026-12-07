// The share surface's row set, pinned (iOS ShareMenuTests): three intents in a fixed order, each
// reading its own key in copy/room.yaml, so the menu reads the same on both phones. Copy link keeps
// the primary slot (the group chat is the product's honest social space); Share… is the system's
// catch-all; Show QR stages the scannable code. The order is a one-line change in ShareRow if the
// owner swaps it, and this suite is what catches an accidental reorder.

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class ShareSheetTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun `pins the share row order (Copy link primary, then Share, then Show QR)`() {
        assertEquals(
            listOf(ShareRow.COPY_LINK, ShareRow.SHARE, ShareRow.SHOW_QR),
            ShareRow.rows,
        )
    }

    @Test
    fun `each share row reads its own key (iOS ShareMenuList)`() {
        assertEquals(Copy.room.share.copyLink, ShareRow.COPY_LINK.title)
        assertEquals(Copy.room.share.send, ShareRow.SHARE.title)
        assertEquals(Copy.room.share.showQR, ShareRow.SHOW_QR.title)
    }
}
