// The seam the generated accessors read through (docs/design/copy-catalog.md, "Android"). Copy.kt
// and res/values/copy_*.xml beside it are generated from copy/*.yaml; this file is not.

package crossy.ui.copy

import android.content.Context

/**
 * Resolves a generated string resource id to text. The app's resolver is the platform's
 * [android.content.res.Resources], so locale fallback, per-app language and CLDR plural rules are
 * Android's own. JVM unit tests have no Resources and install a resolver over the generated English
 * XML instead (EnglishCopy in the test source set).
 */
interface CopyResolver {
    fun string(id: Int): String

    fun format(id: Int, args: Array<out Any>): String

    fun plural(id: Int, count: Int, args: Array<out Any>): String
}

/**
 * Where [Copy] reads its text. Accessors return String, not a resource id or a composable, so a
 * model, a view and a test call the same `Copy.settings.solving.footer` the iOS and web code call.
 * The price is one install before the first read: the app does it in MainActivity.onCreate, a
 * Compose preview does it from LocalContext, and a JVM test installs EnglishCopy. Reading before
 * any install throws, naming the fix.
 */
object CopyRuntime {
    @Volatile
    private var resolver: CopyResolver? = null

    fun install(resolver: CopyResolver) {
        this.resolver = resolver
    }

    /** Resolves through the application's Resources, read on every call so a configuration
     *  change (a new locale recreates the activity) is never served stale text. */
    fun install(context: Context) {
        val app = context.applicationContext ?: context
        install(
            object : CopyResolver {
                override fun string(id: Int): String = app.resources.getString(id)

                override fun format(id: Int, args: Array<out Any>): String = app.resources.getString(id, *args)

                override fun plural(id: Int, count: Int, args: Array<out Any>): String =
                    app.resources.getQuantityString(id, count, *args)
            },
        )
    }

    fun string(id: Int): String = current().string(id)

    fun string(id: Int, vararg args: Any): String = current().format(id, args)

    fun plural(id: Int, count: Int, vararg args: Any): String = current().plural(id, count, args)

    private fun current(): CopyResolver =
        resolver ?: error(
            "CopyRuntime is not installed. The app installs it in MainActivity.onCreate; a JVM test " +
                "calls EnglishCopy.install(); a preview calls CopyRuntime.install(LocalContext.current).",
        )
}
