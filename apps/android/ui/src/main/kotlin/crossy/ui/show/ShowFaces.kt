// The faces that a show cuts letters out of a magazine in (vectors/stage/README.md, "A letter on paper"). They are the
// website's own files: two are the posters' (assets/slop), and the build takes the rest from packages/slop.

package crossy.ui.show

import android.content.res.AssetManager
import android.graphics.Typeface
import crossy.stage.StageFace

internal class ShowFaces(private val assets: AssetManager) {
    private val read = HashMap<StageFace, Typeface>()

    operator fun get(face: StageFace): Typeface = read.getOrPut(face) { Typeface.createFromAsset(assets, file(face)) }

    companion object {
        fun file(face: StageFace): String = when (face) {
            StageFace.SERIF -> "show/Newsreader-500-normal.ttf"
            StageFace.TALL -> "slop/SlopAnton.ttf"
            StageFace.TYPED -> "show/GeistMono-500-normal.ttf"
            StageFace.HEAVY -> "slop/SlopBowlby.ttf"
            StageFace.ITALIC -> "show/Newsreader-500-italic.ttf"
            StageFace.PLAIN -> "show/SchibstedGrotesk-600-normal.ttf"
        }
    }
}
