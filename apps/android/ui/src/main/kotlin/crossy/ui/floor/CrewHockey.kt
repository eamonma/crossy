// What this phone keeps of air hockey for each person who has signed in on it (design/crews/AIR-HOCKEY.md): that they
// have found the mallets, that they have turned the game off, the match that was on when the app went away, and how
// each match against an animal ended. None of it leaves the phone. The twin of iOS CrewHockey.

package crossy.ui.floor

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.floor.HockeyKept
import crossy.floor.HockeyResult
import crossy.floor.HockeyScore
import crossy.floor.HockeyStopped

/** A few lines of text by name, on this phone alone. Null is none. */
interface HockeyShelf {
    operator fun get(name: String): String?
    operator fun set(name: String, text: String?)

    /** Remembers for as long as the object lives. */
    class InMemory : HockeyShelf {
        internal val kept = HashMap<String, String>()
        override fun get(name: String): String? = kept[name]
        override fun set(name: String, text: String?) {
            if (text == null) kept.remove(name) else kept[name] = text
        }
    }
}

/** [now]: seconds since 1970. */
@Stable
class CrewHockey(private val shelf: HockeyShelf = HockeyShelf.InMemory(), private val now: () -> Double = { System.currentTimeMillis() / 1000.0 }) {
    /** What the crew's menu has of it. */
    enum class Row { PLAY, TURN_OFF, TURN_ON }

    private enum class Key(val word: String) {
        FOUND("found"), OFF("off"), MATCH("match"), RESULTS("results");
        fun of(userId: String) = "hockey.$word.$userId"
    }
    private var you = ""
    var hasFound by mutableStateOf(false)
        private set
    var isOn by mutableStateOf(true)
        private set

    private operator fun get(key: Key): String? = if (you.isEmpty()) null else shelf[key.of(you)]
    private operator fun set(key: Key, text: String?) {
        if (you.isNotEmpty()) shelf[key.of(you)] = text
    }

    /** Whose it is from here on. Nobody's is empty. */
    fun belongs(to: String) {
        you = to
        hasFound = this[Key.FOUND] != null
        isOn = this[Key.OFF] == null
    }

    /** The account is gone, and all of this with it. */
    fun forget(userId: String) {
        for (key in Key.entries) shelf[key.of(userId)] = null
        if (userId == you) belongs("")
    }

    /** Nothing until the mallets have been found, but for somebody who listens to the screen and could not find them. */
    fun rows(isSpoken: Boolean): List<Row> = when {
        !isOn -> listOf(Row.TURN_ON)
        hasFound || isSpoken -> listOf(Row.PLAY, Row.TURN_OFF)
        else -> emptyList()
    }

    /** The mallets have come to the table, or one has been taken. */
    fun find() {
        if (hasFound || you.isEmpty()) return
        hasFound = true
        this[Key.FOUND] = YES
    }
    fun turn(on: Boolean) {
        isOn = on
        this[Key.OFF] = if (on) null else YES
    }

    /** The match that was on at this crew's table, for a day. */
    fun stopped(crewId: String): HockeyStopped? {
        val kept = this[Key.MATCH]?.let(HockeyKept::read)?.takeIf { it.crewId == crewId } ?: return null
        return kept.match.takeIf { (now() - kept.at).let { it >= 0 && it < KEEPS } }
    }

    /** Null once there is none to go on with. */
    fun keep(match: HockeyStopped?, crewId: String) {
        this[Key.MATCH] = match?.let { HockeyKept(crewId, now(), it).written() }
    }
    fun ended(score: HockeyScore, against: String?, crewId: String) {
        val before = this[Key.RESULTS]?.let(HockeyResult::read).orEmpty()
        this[Key.RESULTS] = HockeyResult.written((before + HockeyResult(crewId, against, score, now())).takeLast(MOST))
    }

    internal companion object {
        const val YES = "yes"

        /** Seconds for which a match that was stopped can be gone on with, and how many ends are kept. */
        const val KEEPS = 86_400.0
        const val MOST = 200
    }
}
