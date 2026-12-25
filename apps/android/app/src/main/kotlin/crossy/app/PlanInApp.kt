// The app's end of the account's plan (PROTOCOL.md section 12f): the model over the real routes, whose card
// was closed on this phone, and whether the app is in front.

package crossy.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.api.CrossyApiClient
import crossy.api.closePlanCard
import crossy.api.usage
import crossy.protocol.Usage
import crossy.ui.plan.PlanModel
import crossy.ui.plan.PlanPort
import crossy.ui.plan.PlanShelf
import kotlinx.coroutines.CancellationException

internal class RealPlan(private val api: CrossyApiClient) : PlanPort {
    private suspend fun <T> ask(call: suspend CrossyApiClient.() -> T): T? =
        try {
            api.call()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }

    override suspend fun usage(): Usage? = ask { usage() }
    override suspend fun closeCard(): Boolean = ask { closePlanCard() } != null
}

internal class PrefsPlanShelf(private val prefs: SharedPreferences) : PlanShelf {
    override var closedCardOf: String?
        get() = prefs.getString("plan.cardClosed", null)
        set(userId) = prefs.edit().putString("plan.cardClosed", userId).apply()
}

/** The account's plan, for as long as the app is open. */
@Composable
internal fun rememberPlanModel(session: AppSession): PlanModel {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val plan = remember(session) {
        PlanModel(RealPlan(session.api), scope, PrefsPlanShelf(context.getSharedPreferences("crossy.plan", Context.MODE_PRIVATE)))
    }
    LifecycleStartEffect(plan) {
        plan.inFront(true)
        onStopOrDispose { plan.inFront(false) }
    }
    return plan
}
