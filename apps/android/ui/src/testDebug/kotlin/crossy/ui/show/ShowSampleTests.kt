package crossy.ui.show

import androidx.test.core.app.ApplicationProvider
import crossy.stage.StageFace
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The lab's shows, which are the website's own, as the build puts them among the assets. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ShowSampleTests {
    private val assets = ApplicationProvider.getApplicationContext<android.app.Application>().assets
    private val samples = ShowSample.all(assets)

    @Test
    fun everyOneIsThere_andIsRead() {
        assertEquals(listOf("bees", "beesLean", "clocks", "clocks2", "goose", "goose2", "pirates", "pirates2"), samples.map { it.name })
    }

    @Test
    fun eachIsTheBoardAtItsFirstMomentAndItsLast_andNotBetween() {
        for (sample in samples) {
            val staged = StagedShow(sample.show, sample.board.geometry, sample.letters)
            assertTrue(sample.name, staged.momentAt(0.0, isDay = true).isRest)
            assertTrue(sample.name, !staged.momentAt(sample.show.stillMs.toDouble(), isDay = true).isRest)
            assertTrue(sample.name, staged.momentAt(sample.show.lengthMs.toDouble(), isDay = true).isRest)
        }
    }

    @Test
    fun everyFaceIsInTheApp_withItsLicence() {
        for (face in StageFace.entries) assets.open(ShowFaces.file(face)).use { assertTrue(face.word, it.read() >= 0) }
        for (name in listOf("Newsreader", "GeistMono", "SchibstedGrotesk")) assets.open("show/OFL-$name.txt").use { assertTrue(name, it.read() >= 0) }
    }
}
