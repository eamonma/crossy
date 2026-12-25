// The picture an invite shows in the system's share sheet is the one its own page shows.

package crossy.app

import java.io.File
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Test

class InvitePictureTests {
    @Test
    fun theInvitesPictureIsTheWebsOwn_byteForByte() {
        val apps = generateSequence(File("").absoluteFile) { it.parentFile }.first { it.name == "apps" }
        assertArrayEquals(File(apps, "web/public/og-invite.jpg").readBytes(), File(apps, "android/app/src/main/res/raw/og_invite.jpg").readBytes())
    }
}
