// The local stack's door (debug builds only): signs the app in as a person the local stack minted a
// token for, so a scenario can run end to end on an emulator against Postgres, the api and the
// session service on the host. The dev flavor already dials 10.0.2.2:8790 and 8791 and pins the
// local issuer, so a token is all it needs. Launched by adb, never from the launcher:
//
//   adb shell am start -n <package>/crossy.app.StackSeedActivity \
//       --es token <jwt> --es user <userId> --el exp <epoch seconds> [--es cameraReads <payload>]
//
// cameraReads makes the camera sheet's window a stand-in that reads that payload after a beat
// (CodeCameraStandIn), since an emulator's camera has no code in front of it.
//
// It writes the session where a sign-in would, then opens the app, which restores it and lands in
// Rooms. The refresh token is a placeholder: the stack's tokens last an hour and are not refreshed.

package crossy.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import crossy.api.SupabaseSession

class StackSeedActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CodeCameraStandIn.payload = intent.getStringExtra("cameraReads")
        // The process has its session already, so whoever was in it goes first and the new one is read back in.
        val session = (application as CrossyApplication).session
        session.auth.purgeForAccountDeletion()
        session.clearSession()
        val token = intent.getStringExtra("token")
        if (token != null) {
            KeystoreTokenStore(this).write(
                SupabaseSession(
                    accessToken = token,
                    refreshToken = "local-stack",
                    expiresAt = intent.getLongExtra("exp", System.currentTimeMillis() / 1000 + 3600).toDouble(),
                    userId = intent.getStringExtra("user"),
                ),
            )
            session.restore()
        }
        startActivity(
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
        )
        finish()
    }
}
