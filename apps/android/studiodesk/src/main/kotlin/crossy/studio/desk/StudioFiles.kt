package crossy.studio.desk

import android.content.Context
import kotlinx.coroutines.Deferred

/** What the desk is made of, as the app or a test has it. Read when a puzzle opens, away from the main thread. */
class StudioFiles(
    /** The one file `pnpm --filter @crossy/studio-desk bundle` makes. */
    val program: () -> String,
    val words: WordList,
) {
    companion object {
        /** As the build put them in the app (studiodesk/build.gradle.kts). */
        fun inAssets(context: Context): StudioFiles {
            val assets = context.applicationContext.assets
            return StudioFiles(
                program = { assets.open("studio/desk.js").use { it.reader().readText() } },
                words = WordList.of { assets.open("studio/words.bin").use { it.readBytes() } },
            )
        }
    }
}

fun interface WordList {
    /** Hands the words to the filler in this engine. Null: they never come. */
    fun putIn(engine: ScriptEngine): Deferred<String>?

    companion object {
        /** The word list of packages/fill, unzipped. */
        internal fun of(read: () -> ByteArray) = WordList { engine ->
            engine.give("words", read())
            engine.run("android.consumeNamedDataAsArrayBuffer('words').then((it) => { filler.load(it); return ''; })")
        }
    }
}
