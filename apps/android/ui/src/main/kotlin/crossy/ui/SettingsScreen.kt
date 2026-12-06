// The Settings tab (design/settings/UX.md; twin of apps/ios SettingsScreen.swift): one Ledger tree,
// the same on every platform. The root holds rows and each section is its own pushed page:
//
//   Profile                    puck + name ("Add your name"; "Guest" for a guest)
//   Reactions, Solving         the five emoji trailing; Solving bare
//   Account                    the provider trailing, or "Guest"
//   Privacy, Terms             Custom Tabs (the composition root opens them)
//   Crossy 0.1.0 (1)           the version footer
//
// The root carries no scope hints; each page states its own scope in a footer. The pages live beside
// this file (SettingsProfilePage, SettingsReactionsPage, SettingsSolvingPage, SettingsAccountPage),
// the shared joinery in SettingsChrome. Android's joinery: the tab's root keeps its Done (back to the
// home tab); a pushed page has a back arrow and system back pops it.
//
// AAD-2: the tree sees plain data and closures, never CrossyAPI or the auth machine. The composition
// root maps the session into AccountIdentity and adapts every intent.

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy

/** The app version and build the root's footer names ("Crossy 0.1.0 (1)"). Two values, not a prebuilt
 *  label, so the catalog owns the shape and a translation can reorder it. */
data class AppVersion(val version: String, val build: String)

/** The pushed pages of the Settings tree. */
enum class SettingsRoute { PROFILE, REACTIONS, SOLVING, ACCOUNT }

/** The per-device solving preferences the Solving page renders, plain :ui data mapped by the
 *  composition root from the persisted NavigationSettingsStore. */
data class SolvingPrefs(
    val skipFilledInWord: Boolean,
    val endOfWordIsNextClue: Boolean,
    val backspaceIntoPreviousWord: Boolean,
    val swipeSensitivity: SwipeSensitivity,
    /** The Board switch (UX.md §Solving 3): outline cursors and words instead of tinting them. */
    val outlinedMarks: Boolean,
)

/** The result of the injected delete call: success (the parent navigates to sign-in), or a failure
 *  carrying the stable §12 code the inline sentence keys on (null is network weather). */
sealed interface DeleteAccountResult {
    data object Success : DeleteAccountResult
    data class Failure(val code: String?) : DeleteAccountResult
}

@Composable
fun SettingsScreen(
    identity: AccountIdentity,
    solving: SolvingPrefs,
    onSkipFilledChange: (Boolean) -> Unit,
    onEndOfWordNextClueChange: (Boolean) -> Unit,
    onBackspaceIntoPreviousWordChange: (Boolean) -> Unit,
    onSwipeSensitivityChange: (SwipeSensitivity) -> Unit,
    onOutlinedMarksChange: (Boolean) -> Unit,
    onSignOut: () -> Unit,
    // The root's Done: in a tab, a return to the home tab rather than a pop.
    onDone: () -> Unit,
    // Delete the account; the typed outcome the inline sentence keys on. Null renders no Delete row
    // (a harness composition).
    onDeleteAccount: (suspend () -> DeleteAccountResult)? = null,
    // Save a new display name (`PATCH /me`), digested to the typed outcome. Null means the composition
    // supplies no name editor: the Profile name then stays read-only.
    onSaveDisplayName: (suspend (String) -> DisplayNameOutcome)? = null,
    // The personal reaction set (D25), or null when the composition supplies none: no Reactions row.
    reactions: ReactionSetEditorModel? = null,
    // Open a legal page in a Custom Tab (the composition root owns the browser leg, AAD-2).
    onOpenLegal: (LegalPage) -> Unit = {},
    // The app version and build ("0.1.0", "1"), or null where the build carries none: the footer
    // stands down.
    version: AppVersion? = null,
    // The resolved self avatar, or null for the colored initial (PROTOCOL.md §4).
    avatar: ImageBitmap? = null,
    // A page to open on arrival (previews and screenshot runs); null is the root.
    initialRoute: SettingsRoute? = null,
    modifier: Modifier = Modifier,
) {
    val g = SettingsGround(if (isSystemInDarkTheme()) GridGround.OBSERVATORY else GridGround.STUDIO)
    val reduceMotion = rememberReduceMotion()
    var route by rememberSaveable { mutableStateOf(initialRoute) }
    // The name as last saved here, seeded from the identity, so a save updates the root row and the
    // Profile page in place. A later /me name is adopted (the Profile page guards its own draft).
    var currentName by remember { mutableStateOf(identity.displayName) }
    LaunchedEffect(identity.displayName) { currentName = identity.displayName }

    BackHandler(enabled = route != null) { route = null }

    AnimatedContent(
        targetState = route,
        transitionSpec = {
            if (reduceMotion) {
                fadeIn(tween(120)) togetherWith fadeOut(tween(90))
            } else if (targetState != null) {
                (slideInHorizontally(tween(260)) { it } + fadeIn(tween(200))) togetherWith
                    (slideOutHorizontally(tween(260)) { -it / 4 } + fadeOut(tween(200)))
            } else {
                (slideInHorizontally(tween(260)) { -it / 4 } + fadeIn(tween(200))) togetherWith
                    (slideOutHorizontally(tween(260)) { it } + fadeOut(tween(200)))
            }
        },
        modifier = modifier,
        label = "settings",
    ) { shown ->
        val back = { route = null }
        when (shown) {
            null -> SettingsRoot(
                identity = identity,
                currentName = currentName,
                reactions = reactions,
                version = version,
                avatar = avatar,
                g = g,
                onOpen = { route = it },
                onOpenLegal = onOpenLegal,
                onDone = onDone,
            )
            SettingsRoute.PROFILE -> SettingsProfilePage(
                identity = identity,
                currentName = currentName,
                onNameSaved = { currentName = it },
                onSaveDisplayName = onSaveDisplayName,
                avatar = avatar,
                g = g,
                onBack = back,
            )
            SettingsRoute.REACTIONS -> if (reactions != null) {
                SettingsReactionsPage(model = reactions, isGuest = identity.isGuest, g = g, onBack = back)
            }
            SettingsRoute.SOLVING -> SettingsSolvingPage(
                prefs = solving,
                onSkipFilledChange = onSkipFilledChange,
                onEndOfWordNextClueChange = onEndOfWordNextClueChange,
                onBackspaceIntoPreviousWordChange = onBackspaceIntoPreviousWordChange,
                onSwipeSensitivityChange = onSwipeSensitivityChange,
                onOutlinedMarksChange = onOutlinedMarksChange,
                accent = g.accent(puckIdentity(identity.userId, null)),
                g = g,
                onBack = back,
            )
            SettingsRoute.ACCOUNT -> SettingsAccountPage(
                provider = identity.provider,
                isGuest = identity.isGuest,
                onSignOut = onSignOut,
                onDeleteAccount = onDeleteAccount,
                g = g,
                onBack = back,
            )
        }
    }
}

@Composable
private fun SettingsRoot(
    identity: AccountIdentity,
    currentName: String?,
    reactions: ReactionSetEditorModel?,
    version: AppVersion?,
    avatar: ImageBitmap?,
    g: SettingsGround,
    onOpen: (SettingsRoute) -> Unit,
    onOpenLegal: (LegalPage) -> Unit,
    onDone: () -> Unit,
) {
    SettingsPage(
        title = Copy.settings.title,
        g = g,
        onBack = null,
        trailing = { SettingsDoneButton(g, onDone) },
    ) {
        // Profile: the live puck and the name, or "Add your name", or "Guest".
        val hasName = identity.isGuest || !currentName.isNullOrEmpty()
        val profileName = when {
            identity.isGuest -> Copy.settings.profile.guestName
            !currentName.isNullOrEmpty() -> currentName
            else -> Copy.settings.profile.addName
        }
        SettingsGroup(g) {
            SettingsRow(g, onClick = { onOpen(SettingsRoute.PROFILE) }, pushes = true, minHeight = 76) {
                RosterPuck(
                    userId = identity.userId,
                    displayName = if (identity.isGuest) "" else currentName.orEmpty(),
                    ground = g.ground,
                    diameter = 52.dp,
                    avatar = if (identity.isGuest) null else avatar,
                )
                Text(
                    profileName,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (hasName) g.ink else g.explanation,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        SettingsGroup(g) {
            if (reactions != null) {
                SettingsRow(
                    g,
                    onClick = { onOpen(SettingsRoute.REACTIONS) },
                    pushes = true,
                    trailing = {
                        Text(
                            reactions.slots.joinToString(""),
                            fontSize = 16.sp,
                            letterSpacing = 1.sp,
                            modifier = Modifier.semantics {
                                contentDescription = reactions.slots.joinToString(" ")
                            },
                        )
                    },
                ) { SettingsLabel(Copy.settings.reactions.title, g) }
                SettingsDivider(g)
            }
            SettingsRow(g, onClick = { onOpen(SettingsRoute.SOLVING) }, pushes = true) {
                SettingsLabel(Copy.settings.solving.title, g)
            }
        }

        val accountValue = if (identity.isGuest) {
            Copy.settings.root.guestAccount
        } else {
            ArrivalCopy.settingsProviderRowValue(identity.provider)
        }
        SettingsGroup(g) {
            SettingsRow(
                g,
                onClick = { onOpen(SettingsRoute.ACCOUNT) },
                pushes = true,
                trailing = accountValue?.let { value -> { Text(value, fontSize = 17.sp, color = g.explanation) } },
            ) { SettingsLabel(Copy.settings.account.title, g) }
        }

        SettingsGroup(
            g,
            footer = version?.let { v ->
                {
                    Text(
                        Copy.settings.root.version(version = v.version, build = v.build),
                        fontSize = 13.sp,
                        color = g.explanation,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    )
                }
            },
        ) {
            LegalRow(Copy.settings.legal.privacy, g) { onOpenLegal(LegalPage.PRIVACY) }
            SettingsDivider(g)
            LegalRow(Copy.settings.legal.terms, g) { onOpenLegal(LegalPage.TERMS) }
        }
    }
}

/** A legal row: asks the composition root for the Custom Tab; the trailing arrow says it leaves the
 *  tree. */
@Composable
private fun LegalRow(label: String, g: SettingsGround, onClick: () -> Unit) {
    SettingsRow(
        g,
        onClick = onClick,
        trailing = {
            Text("↗", fontSize = 16.sp, color = g.explanation, modifier = Modifier.clearAndSetSemantics {})
        },
    ) { SettingsLabel(label, g) }
}
