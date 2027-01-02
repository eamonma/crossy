// The signed-in person as the Settings tree renders them (twin of apps/ios AccountIdentity.swift):
// plain data the composition root maps from the auth session and the /me profile (AAD-2: the screens
// never see CrossyAPI or the auth machine).

package crossy.ui

/** How the account signed in, as Settings names it (the Account row's trailing value and the Account
 *  page's "Signed in with ..." line). The composition root maps the auth layer's provider marker into
 *  this; null means a restored session remembers none. [code] is the provider's case in the copy
 *  catalog's selects (settings.root.provider, settings.account.signedIn). */
enum class AccountProvider(val code: String) {
    DISCORD("discord"),
    APPLE("apple"),
    EMAIL("email"),
    HISBAAN("hisbaan"),
}

data class AccountIdentity(
    val userId: String,
    /** The display name from /me; null before a name lands, which the Profile row reads as "Add your
     *  name". */
    val displayName: String?,
    /** The provider the session remembers, null when unknown. */
    val provider: AccountProvider?,
    /** A guest account (an anonymous session): the name reads "Guest" and stays read-only, and the
     *  footers take their guest variants. */
    val isGuest: Boolean = false,
    /** The features `GET /me` names for the account (PROTOCOL.md section 12), null until it has answered. */
    val features: List<String>? = null,
)
