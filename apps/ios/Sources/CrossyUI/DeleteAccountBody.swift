// What the dialog before an account is deleted says (vectors/settings/deleteAccount.json): what goes for everybody,
// a sentence for each part of Crossy that this account has, and that anything else goes too. Somebody without the
// Studio, Slop or crews may never have heard of them.

import CrossyCopy
import CrossyProtocol

enum DeleteAccountBody {
    /// `features`: what `GET /me` named, or nil while it has not answered. Then everything is said, since nobody is
    /// told of less than is deleted.
    static func says(to features: [String]?) -> String {
        typealias Words = Copy.settings.account.deleteConfirm
        func has(_ feature: String) -> Bool { features?.contains(feature) ?? true }
        var parts = [Words.identity]
        if has(AccountFeature.studio) { parts.append(Words.studio) }
        if has(AccountFeature.slop) { parts.append(Words.slop) }
        parts.append(Words.games)
        if has(AccountFeature.crews) { parts.append(Words.crews) }
        parts.append(Words.rest)
        return parts.joined(separator: " ")
    }
}
