// The files another app handed over: Open with (VIEW), or Share (SEND and SEND_MULTIPLE). Only what an app's own provider
// lends is taken, `content:`, and never anything of this app's own. What the intent says the files are is not read.

package crossy.app.files

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.IntentCompat

internal object OpenedFiles {
    fun of(intent: Intent?, context: Context): List<Uri> {
        // Opened again from the recent apps, the same intent comes back, and what it lent is over.
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return emptyList()
        val uris = when (intent.action) {
            Intent.ACTION_VIEW -> listOfNotNull(intent.data)
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> emptyList()
        }
        // The host, and not the whole authority, which may begin with a phone profile: content://0@party.crossy.app.
        return uris.filter { it.scheme == "content" && it.host?.startsWith(context.packageName) == false }
    }
}
