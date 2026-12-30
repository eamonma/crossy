// What a phone writes down of air hockey: the match that was on when the app went away, and how each match against an
// animal ended. Where it is written is the app's business. Pure.

package crossy.floor

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** The match that was on, and at which crew's table, and when that was, in seconds since 1970. */
@Serializable
class HockeyKept(val crewId: String, val at: Double, val match: HockeyStopped) {
    fun written(): String = HockeyPaper.json.encodeToString(this)

    companion object {
        /** Null for what another build wrote and this one cannot read. */
        fun read(text: String): HockeyKept? = runCatching { HockeyPaper.json.decodeFromString<HockeyKept>(text) }.getOrNull()
    }
}

/** How a match against an animal ended. [kind]: the animal, by the title it stands for, and null for a mallet that played by
 *  itself. [endedAt]: seconds since 1970. */
@Serializable
data class HockeyResult(val crewId: String, val kind: String?, val score: HockeyScore, val endedAt: Double) {
    companion object {
        fun written(results: List<HockeyResult>): String = HockeyPaper.json.encodeToString(results)
        fun read(text: String): List<HockeyResult>? = runCatching { HockeyPaper.json.decodeFromString<List<HockeyResult>>(text) }.getOrNull()
    }
}

private object HockeyPaper {
    val json = Json { encodeDefaults = true }
}
