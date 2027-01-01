package crossy.ui.finishsound

import androidx.test.platform.app.InstrumentationRegistry
import crossy.finishsound.FinishNotes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

/** The piece's files through a phone's own decoder, which the JVM has none of. CI does not run it:
 *  ./gradlew :ui:connectedDebugAndroidTest */
class FinishSoundFilesTests {
    /** With the encoder's silence left on, every note would be late by it, and longer. */
    @Test
    fun everyFileIsDecodedWhole_withTheEncodersSilenceGone() {
        val files = FinishSoundFiles.read(InstrumentationRegistry.getInstrumentation().targetContext.assets)
        assertNotNull(files)
        assertEquals(44_100, files!!.rate)
        assertEquals(229_320, files.chords.left.size)
        assertEquals(FinishNotes.all.associateWith { 59_535 }, files.notes.mapValues { it.value.left.size })
    }
}
