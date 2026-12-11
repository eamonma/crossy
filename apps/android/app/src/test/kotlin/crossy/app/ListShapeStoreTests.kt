// The remembered list shapes (docs/design/loading.md rule 4), run pure on the JVM
// (testProdDebugUnitTest): persistence sits behind the ListShapeBackend port, so an in-memory fake
// stands in for SharedPreferences. What this pins: nothing remembered reads as null (the list draws
// its default), a written shape survives into a fresh store, zero is remembered as zero (the empty
// state lands), and junk reads as nothing remembered rather than as a count.

package crossy.app

import crossy.ui.RoomShelfCounts
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ListShapeStoreTests {
    private class FakeBackend(val map: MutableMap<String, Int> = mutableMapOf()) : ListShapeBackend {
        override fun getInt(key: String): Int? = map[key]
        override fun putInts(values: Map<String, Int>) {
            map.putAll(values)
        }
    }

    @Test
    fun nothingRememberedReadsAsNull_loadingRule4() {
        val store = ListShapeStore(FakeBackend())
        assertNull(store.rooms)
        assertNull(store.puzzles)
    }

    @Test
    fun aWrittenShapeSurvivesIntoAFreshStore_loadingRule4() {
        val backend = FakeBackend()
        ListShapeStore(backend).apply {
            rememberRooms(RoomShelfCounts(live = 3, solved = 2, ended = 1))
            rememberPuzzles(5)
        }
        val fresh = ListShapeStore(backend)
        assertEquals(RoomShelfCounts(3, 2, 1), fresh.rooms)
        assertEquals(5, fresh.puzzles)
    }

    @Test
    fun zeroIsRememberedAsZero_soTheEmptyStateLands_loadingRule4() {
        val backend = FakeBackend()
        ListShapeStore(backend).apply {
            rememberRooms(RoomShelfCounts(0, 0, 0))
            rememberPuzzles(0)
        }
        assertEquals(RoomShelfCounts(0, 0, 0), ListShapeStore(backend).rooms)
        assertEquals(0, ListShapeStore(backend).puzzles)
    }

    @Test
    fun aPartOrNegativeShapeReadsAsNothingRemembered_loadingRule4() {
        val partial = FakeBackend(mutableMapOf(ListShapeStore.KEY_ROOMS_LIVE to 2))
        assertNull(ListShapeStore(partial).rooms)

        val junk = FakeBackend(
            mutableMapOf(
                ListShapeStore.KEY_ROOMS_LIVE to 2,
                ListShapeStore.KEY_ROOMS_SOLVED to -1,
                ListShapeStore.KEY_ROOMS_ENDED to 0,
                ListShapeStore.KEY_PUZZLES to -4,
            ),
        )
        assertNull(ListShapeStore(junk).rooms)
        assertNull(ListShapeStore(junk).puzzles)
    }

    @Test
    fun aNegativeWriteIsIgnored_loadingRule4() {
        val backend = FakeBackend()
        val store = ListShapeStore(backend)
        store.rememberPuzzles(4)
        store.rememberPuzzles(-1)
        store.rememberRooms(RoomShelfCounts(1, -2, 0))
        assertEquals(4, ListShapeStore(backend).puzzles)
        assertNull(ListShapeStore(backend).rooms)
    }
}
