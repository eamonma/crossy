// What the dialog before an account is deleted says (vectors/settings/deleteAccount.json): what goes for everybody, a
// sentence for each part of Crossy that this account has, and that anything else goes too. Somebody without the Studio,
// Slop or crews may never have heard of them. The twin of iOS DeleteAccountBody.

package crossy.ui

import crossy.protocol.AccountFeature
import crossy.ui.copy.Copy

/** [features]: what `GET /me` named, or null while it has not answered. Then everything is said, since nobody is told of
 *  less than is deleted. */
internal fun deleteAccountBody(features: List<String>?): String {
    val words = Copy.settings.account.deleteConfirm
    fun has(feature: String) = features == null || feature in features
    return listOfNotNull(
        words.identity,
        words.studio.takeIf { has(AccountFeature.STUDIO) },
        words.slop.takeIf { has(AccountFeature.SLOP) },
        words.games,
        words.crews.takeIf { has(AccountFeature.CREWS) },
        words.rest,
    ).joinToString(" ")
}
