// The https links Android hands the app (AndroidManifest.xml, once the hosts' assetlinks.json names the key
// this build is signed with). DeepLinkRouter reads them as it reads their crossy:// twins. A filter sees only
// the shape of an address, so some it takes name nothing the app can open: an invite with no code, a code
// that cannot be one. Those belong to the web, which has a page for each, so the browser gets them.

package crossy.app

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Browser
import java.net.URI

object WebLinks {
    private val hosts = setOf("crossy.party", "crossy.ing")

    /** A page of ours that the app has nothing to open for. */
    fun isUnreadable(url: String): Boolean {
        val uri = runCatching { URI(url) }.getOrNull() ?: return false
        return uri.scheme == "https" && uri.host in hosts && DeepLinkRouter.route(url) == null
    }

    /** Open [url] in the browser, and never in this app: the selector asks for whoever opens any https page
     *  at all, which the app's filters, each tied to a host, do not. False when the phone has no browser. */
    fun openInBrowser(context: Context, url: Uri): Boolean {
        val view = Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            // Whose link this is, so a browser that sends links on to apps does not send this one back.
            .putExtra(Browser.EXTRA_APPLICATION_ID, context.packageName)
        view.selector = Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE)
        return try {
            context.startActivity(view)
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }
}

/** Keeps a link from going round: one that comes straight back from the browser stays with the app. */
class HandBack(private val now: () -> Long) {
    private var last: Pair<String, Long>? = null

    fun mayOpen(url: String): Boolean {
        val (before, at) = last ?: ("" to 0L)
        if (url == before && now() - at < WINDOW_MS) return false
        last = url to now()
        return true
    }

    companion object {
        private const val WINDOW_MS = 10_000L

        /** The app's own, for the life of the process: the activity that sent the link may be gone. */
        val shared = HandBack { android.os.SystemClock.elapsedRealtime() }
    }
}
