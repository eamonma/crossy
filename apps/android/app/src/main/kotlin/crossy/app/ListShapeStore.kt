// The remembered list shapes (docs/design/loading.md rule 4; twin of the web's skeletonCount.ts): how
// many rooms each shelf held and how many puzzles the library held when each last loaded, so the next
// first load draws that many loading cards instead of a guess. A hint, never a dependency: nothing
// remembered, a partial shape or junk reads as null and the screen draws its default.
//
// Persistence is a platform concern, so the store lives here in :app over plain SharedPreferences
// behind a small backend port (AAD-2, the ReactionSettingsStore pattern): production wraps
// SharedPreferences, tests inject an in-memory map.

package crossy.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import crossy.ui.RoomShelfCounts

/** The persistence seam: whole counts by key, written together so a shape is never half saved. */
interface ListShapeBackend {
    fun getInt(key: String): Int?
    fun putInts(values: Map<String, Int>)
}

/** The production backend: plain SharedPreferences, applied asynchronously (nothing here gates a frame). */
class SharedPrefsListShapeBackend(private val prefs: SharedPreferences) : ListShapeBackend {
    override fun getInt(key: String): Int? = if (prefs.contains(key)) prefs.getInt(key, -1) else null
    override fun putInts(values: Map<String, Int>) {
        prefs.edit().apply { values.forEach { (key, value) -> putInt(key, value) } }.apply()
    }
}

class ListShapeStore(private val backend: ListShapeBackend) {
    /** The rooms list's shelf counts at its last load, or null when nothing whole is remembered. */
    val rooms: RoomShelfCounts?
        get() {
            val live = count(KEY_ROOMS_LIVE) ?: return null
            val solved = count(KEY_ROOMS_SOLVED) ?: return null
            val ended = count(KEY_ROOMS_ENDED) ?: return null
            return RoomShelfCounts(live, solved, ended)
        }

    /** The library's size at its last load, or null when nothing is remembered. */
    val puzzles: Int? get() = count(KEY_PUZZLES)

    /** Remember the rooms list's shape when a load lands, zero included. */
    fun rememberRooms(shape: RoomShelfCounts) {
        if (shape.live < 0 || shape.solved < 0 || shape.ended < 0) return
        backend.putInts(
            mapOf(KEY_ROOMS_LIVE to shape.live, KEY_ROOMS_SOLVED to shape.solved, KEY_ROOMS_ENDED to shape.ended),
        )
    }

    /** Remember the library's size when a load lands, zero included. */
    fun rememberPuzzles(count: Int) {
        if (count < 0) return
        backend.putInts(mapOf(KEY_PUZZLES to count))
    }

    private fun count(key: String): Int? = backend.getInt(key)?.takeIf { it >= 0 }

    companion object {
        const val KEY_ROOMS_LIVE = "crossy.lists.rooms.live"
        const val KEY_ROOMS_SOLVED = "crossy.lists.rooms.solved"
        const val KEY_ROOMS_ENDED = "crossy.lists.rooms.ended"
        const val KEY_PUZZLES = "crossy.lists.puzzles"

        /** Its own prefs file: a cache of shapes, apart from the person's settings. */
        const val PREFS_NAME = "crossy.lists"
    }
}

/** The composition-root helper: one store over the lists' prefs file, remembered per host. */
@Composable
fun rememberListShapeStore(): ListShapeStore {
    val context: Context = LocalContext.current
    return remember {
        ListShapeStore(SharedPrefsListShapeBackend(context.getSharedPreferences(ListShapeStore.PREFS_NAME, Context.MODE_PRIVATE)))
    }
}
