// What there is one of in the process, whether or not a screen is up: a message from Firebase and a press on
// Not now run this app with no activity.
//
// The account's session is one of them. Its refresh token is spent once, so two sessions in one process would
// sign a person out.

package crossy.app

import android.app.Activity
import android.app.Application
import android.os.Bundle
import crossy.api.PictureShelf
import crossy.api.PushRegistrar
import crossy.api.forgetDevice
import crossy.api.registerDevice
import crossy.app.analytics.AnalyticsBridge
import crossy.app.analytics.analyticsOfThisBuild
import crossy.app.files.DiskFileShelf
import crossy.app.files.RealPuzzleFiles
import crossy.app.liveroom.LiveRoomNotification
import crossy.app.liveroom.LiveRooms
import crossy.app.liveroom.PrefsLiveRoomShelf
import crossy.app.liveroom.RealLiveRoomServer
import crossy.app.notifications.AndroidNotifications
import crossy.app.notifications.FirebaseSetup
import crossy.app.notifications.PhoneNotifications
import crossy.app.notifications.PrefsPushLedger
import crossy.app.notifications.RealAskNotices
import crossy.app.notifications.RealInvitations
import crossy.ui.copy.CopyRuntime
import crossy.ui.files.PuzzleFilesModel
import java.io.File
import java.lang.ref.WeakReference
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient

class CrossyApplication : Application() {
    /** The process's own, on the main thread. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** Work that outlives whatever asked for it. */
    fun background(work: suspend () -> Unit) {
        scope.launch { work() }
    }

    private val http by lazy { OkHttpClient() }

    private val analytics by lazy { AnalyticsBridge(analyticsOfThisBuild(this, http)) }

    val session: AppSession by lazy {
        AppSession(AppConfig.urls(), AppConfig.supabase(), http, tokenStore = KeystoreTokenStore(this), onIdentityChanged = analytics::identityChanged)
            .also { it.restore() }
    }

    /** The pictures of puzzles this account's rooms have shown. */
    val pictures: PictureShelf by lazy { PictureShelf(File(cacheDir, "puzzle-pictures")) }

    val front = InFront()

    /** The system's side of [notifications]. */
    val phone: AndroidNotifications by lazy { AndroidNotifications(this, front::activity) }

    val notifications: PhoneNotifications by lazy {
        PhoneNotifications(
            scope = scope,
            user = session.user,
            phone = phone,
            registrar = PushRegistrar(
                scope, PrefsPushLedger(this), register = { session.api.registerDevice(it) }, forget = { session.api.forgetDevice(it) },
            ),
            invitations = RealInvitations(session.api),
            asks = RealAskNotices(session.api),
            isInFront = { front.isOn },
        )
    }

    /** The system's side of [liveRooms], and its switch. */
    val liveRoomPhone: LiveRoomNotification by lazy { LiveRoomNotification(this) }

    val liveRooms: LiveRooms by lazy {
        LiveRooms(
            scope, session.user, token = { notifications.token }, phone = liveRoomPhone, shelf = PrefsLiveRoomShelf(this),
            server = RealLiveRoomServer(session.api), isInFront = { front.isOn },
        )
    }

    /** Puzzle files on their way into the account's puzzles. What another app lends is read at once, before there is a
     *  screen to show it. */
    val files: PuzzleFilesModel by lazy {
        PuzzleFilesModel(RealPuzzleFiles(session.api), DiskFileShelf(File(noBackupFilesDir, "puzzle-files")), scope)
            .also { files -> scope.launch { session.user.collect(files::account) } }
    }

    /** The Studio, for an account that has the feature. Nothing of it is read or made before somebody goes in. */
    val studio: StudioInApp by lazy { studioOf(this, session) }

    override fun onCreate() {
        super.onCreate()
        CopyRuntime.install(this)
        FirebaseSetup.start(this)
        registerActivityLifecycleCallbacks(front)
        front.onChange = { isOn ->
            if (isOn) {
                analytics.cameToFront()
                notifications.cameToFront()
                liveRooms.cameToFront()
            } else {
                liveRooms.left()
            }
        }
        notifications.start()
        liveRooms.start()
        // They were read as a member of a room, and go with whoever that was.
        scope.launch { session.user.collect { if (it == null) pictures.forget() } }
    }
}

/** Whether somebody is looking at the app. Turning the phone stops the screen and starts another in its place,
 *  and that is not leaving. */
class InFront : Application.ActivityLifecycleCallbacks {
    @Volatile
    private var started = 0

    /** Screens that have stopped only to be made again. */
    private var remaking = 0

    val isOn: Boolean get() = started > 0

    private var latest = WeakReference<Activity>(null)

    /** The screen that is up. */
    val activity: Activity? get() = latest.get()

    var onChange: (Boolean) -> Unit = {}

    override fun onActivityStarted(activity: Activity) {
        latest = WeakReference(activity)
        if (remaking > 0) {
            remaking -= 1
            return
        }
        started += 1
        if (started == 1) onChange(true)
    }

    override fun onActivityStopped(activity: Activity) {
        if (activity.isChangingConfigurations) {
            remaking += 1
            return
        }
        if (latest.get() === activity) latest.clear()
        started -= 1
        if (started == 0) onChange(false)
    }

    override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
    override fun onActivityDestroyed(activity: Activity) = Unit
}
