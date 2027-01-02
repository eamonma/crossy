package crossy.studio.account

import androidx.sqlite.SQLITE_DATA_INTEGER
import androidx.sqlite.SQLITE_DATA_TEXT
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.SQLiteException

/** The phone's storage said no. It never says more: what it was writing may be quoted in the reason (INV-S11). */
class StorageFailed(val isFull: Boolean) : Exception(if (isFull) "full" else "unavailable")

/** What the storage answers, or null when it says no. */
internal inline fun <T> ifStored(work: () -> T): T? = try {
    work()
} catch (_: StorageFailed) {
    null
}

/** The little of SQLite this module uses. A value is a `Long`, a `String` or null. */
internal class Sql(private val connection: SQLiteConnection) {
    /** Runs one statement and gives its rows. */
    fun run(sql: String, vararg values: Any?): List<Row> = failing {
        connection.prepare(sql).use { statement ->
            values.forEachIndexed { i, value ->
                when (value) {
                    null -> statement.bindNull(i + 1)
                    is Number -> statement.bindLong(i + 1, value.toLong())
                    else -> statement.bindText(i + 1, value as String)
                }
            }
            buildList {
                while (statement.step()) {
                    add(
                        Row(
                            List(statement.getColumnCount()) { column ->
                                when (statement.getColumnType(column)) {
                                    SQLITE_DATA_INTEGER -> statement.getLong(column)
                                    SQLITE_DATA_TEXT -> statement.getText(column)
                                    else -> null
                                }
                            },
                        ),
                    )
                }
            }
        }
    }

    /** All of the work is kept, or none of it. */
    fun <T> transaction(work: () -> T): T {
        run("BEGIN IMMEDIATE")
        try {
            return work().also { run("COMMIT") }
        } catch (e: Throwable) {
            ifStored { run("ROLLBACK") }
            throw e
        }
    }
}

internal class Row(private val values: List<Any?>) {
    fun text(column: Int): String? = values[column] as? String
    fun long(column: Int): Long? = values[column] as? Long
    fun int(column: Int): Int? = long(column)?.toInt()
    fun flag(column: Int): Boolean = long(column) == 1L
}

/** androidx.sqlite says what went wrong as "Error code: 13, message: ...", and only the code may go further. */
internal inline fun <T> failing(work: () -> T): T = try {
    work()
} catch (e: SQLiteException) {
    val code = e.message?.let { Regex("Error code: (\\d+)").find(it) }?.groupValues?.get(1)?.toIntOrNull()
    throw StorageFailed(isFull = code != null && code and 0xFF == SQLITE_FULL)
}
private const val SQLITE_FULL = 13
