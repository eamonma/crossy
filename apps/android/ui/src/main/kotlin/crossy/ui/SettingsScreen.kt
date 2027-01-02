// The Settings tab (design/settings/UX.md; twin of apps/ios SettingsScreen.swift): one Ledger tree,
// the same on every platform. The root holds rows and each section is its own pushed page:
//
//   Profile                    puck + name ("Add your name"; "Guest" for a guest)
//   Reactions, Solving, Colours the five emoji trailing; Solving bare; the theme painting now
//   Play a sound when you finish a puzzle   a switch in place (finishsound/FinishSoundSection)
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
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import crossy.ui.finishsound.FinishSoundSection
import crossy.ui.plan.PlanOnSettings
import crossy.ui.plan.PlanSection

/** The app version and build the root's footer names ("Crossy 0.1.0 (1)"). Two values, not a prebuilt
 *  label, so the catalog owns the shape and a translation can reorder it. */
data class AppVersion(val version: String, val build: String)

/** The pushed pages of the Settings tree. */
enum class SettingsRoute { PROFILE, REACTIONS, SOLVING, COLORS, ACCOUNT }

/** The per-device solving preferences the Solving page renders, plain :ui data mapped by the
 *  composition root from the persisted NavigationSettingsStore. */
data class SolvingPrefs(
    val skipFilledInWord: Boolean,
    val endOfWordIsNextClue: Boolean,
    val backspaceIntoPreviousWord: Boolean,
    val swipeSensitivity: SwipeSensitivity,
    /** The Board switch (UX.md §Solving 3): outline cursors and words instead of tinting them. */
    val outlinedMarks: Boolean,
    /** The Space switch: Space switches across and down instead of clearing and moving on. */
    val spaceSwitchesDirection: Boolean = false,
    /** Skip finished clues: Next clue, Tab and the clue swipes pass over full clues (owner ruling
     *  2026-12-19). */
    val skipFinishedClues: Boolean = true,
    /** Make room for cross-references (design/solve/SALIENCE.md Y4): the board makes room for a clue
     *  that names another. */
    val makesRoom: Boolean = true,
) {
    companion object {
        /** The Android defaults an untouched device reads (vectors/settings/solving.json): Backspace
         *  into previous word on, as on the NYT mobile player. */
        val DEFAULT = SolvingPrefs(
            skipFilledInWord = true,
            endOfWordIsNextClue = false,
            backspaceIntoPreviousWord = true,
            swipeSensitivity = SwipeSensitivity.STANDARD,
            outlinedMarks = false,
            spaceSwitchesDirection = false,
            skipFinishedClues = true,
            makesRoom = true,
        )
    }
}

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
    // The Solving page's one writer: the next prefs after a change (the store saves what changed
    // under its registry key).
    onSolvingChange: (SolvingPrefs) -> Unit,
    onSignOut: () -> Unit,
    // Colours: the root's store (Appearance's mode, the day and night themes, the unlock), which
    // repaints the app on every write. Null is a harness composition: the row names the theme and
    // opens nothing.
    colours: ColoursControl? = null,
    // The Colours page's unlock clock; tests hand in their own.
    unlockClock: (() -> Long)? = null,
    // The root's Done: in a tab, a return to the home tab rather than a pop.
    onDone: () -> Unit,
    // Delete the account; the typed outcome the inline sentence keys on. Null renders no Delete row
    // (a harness composition).
    onDeleteAccount: (suspend () -> DeleteAccountResult)? = null,
    // Save a new display name (`PATCH /me`), digested to the typed outcome. Null means the composition
    // supplies no name editor: the Profile name then stays read-only.
    onSaveDisplayName: (suspend (String) -> DisplayNameOutcome)? = null,
    // The person's plan and the way into a puzzle of theirs, or null where the composition supplies none.
    plan: PlanOnSettings? = null,
    // The switch for the room left running, or null where the composition supplies none.
    liveUpdates: LiveUpdateSwitch? = null,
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
    val g = SettingsGround(currentGround())
    val reduceMotion = rememberReduceMotion()
    var route by rememberSaveable { mutableStateOf(initialRoute) }
    // The name as last saved here, seeded from the identity, so a save updates the root row and the
    // Profile page in place. A later /me name is adopted (the Profile page guards its own draft).
    var currentName by remember { mutableStateOf(identity.displayName) }
    LaunchedEffect(identity.displayName) { currentName = identity.displayName }

    BackHandler(enabled = route != null) { route = null }
    LaunchedEffect(plan?.plan) { plan?.plan?.refresh() }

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
                plan = plan,
                liveUpdates = liveUpdates,
                reactions = reactions,
                version = version,
                avatar = avatar,
                g = g,
                onOpen = { route = it },
                opensColors = colours != null,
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
                onPrefsChange = onSolvingChange,
                tint = g.ground.rosterColor(puckIdentity(identity.userId, null)),
                g = g,
                onBack = back,
            )
            SettingsRoute.COLORS -> if (colours != null) {
                if (unlockClock != null) {
                    SettingsColorsPage(colours = colours, g = g, onBack = back, clock = unlockClock)
                } else {
                    SettingsColorsPage(colours = colours, g = g, onBack = back)
                }
            }
            SettingsRoute.ACCOUNT -> SettingsAccountPage(
                provider = identity.provider,
                isGuest = identity.isGuest,
                features = identity.features,
                onSignOut = onSignOut,
                onDeleteAccount = onDeleteAccount,
                g = g,
                onBack = back,
            )
        }
    }
}

/** Settings before `GET /me` lands (docs/design/loading.md): the root's own page at true geometry,
 *  its static rows and labels real, a quiet block where the puck, the name, the reaction set and the
 *  account value will land. Rows that need the person stay still until then; the legal rows and the
 *  footer need nothing and work. The Profile row carries the region's one label. */
@Composable
fun SettingsLoading(
    onDone: () -> Unit,
    plan: PlanOnSettings? = null,
    liveUpdates: LiveUpdateSwitch? = null,
    onOpenLegal: (LegalPage) -> Unit = {},
    version: AppVersion? = null,
    modifier: Modifier = Modifier,
) {
    val g = SettingsGround(currentGround())
    CompositionLocalProvider(LocalSkeletonClock provides rememberSkeletonClock()) {
        Box(modifier) {
            SettingsRoot(
                identity = null,
                currentName = null,
                plan = plan,
                liveUpdates = liveUpdates,
                reactions = null,
                version = version,
                avatar = null,
                g = g,
                onOpen = {},
                opensColors = false,
                onOpenLegal = onOpenLegal,
                onDone = onDone,
            )
        }
    }
}

/** The root page. A null [identity] is its loading form (SettingsLoading): the same rows in the same
 *  groups, so the page cannot move when the person lands. */
@Composable
private fun SettingsRoot(
    identity: AccountIdentity?,
    currentName: String?,
    plan: PlanOnSettings?,
    liveUpdates: LiveUpdateSwitch?,
    reactions: ReactionSetEditorModel?,
    version: AppVersion?,
    avatar: ImageBitmap?,
    g: SettingsGround,
    onOpen: (SettingsRoute) -> Unit,
    opensColors: Boolean,
    onOpenLegal: (LegalPage) -> Unit,
    onDone: () -> Unit,
) {
    val loading = identity == null
    SettingsPage(
        title = Copy.settings.title,
        g = g,
        onBack = null,
        trailing = { SettingsDoneButton(g, onDone) },
    ) {
        SettingsGroup(g) {
            SettingsRow(
                g,
                onClick = if (loading) null else { { onOpen(SettingsRoute.PROFILE) } },
                pushes = true,
                minHeight = 76,
                modifier = if (loading) Modifier.loadingRegion(Copy.settings.loading) else Modifier,
            ) {
                if (identity == null) {
                    SkeletonBlock(g.ground, Modifier.size(ProfilePuckDiameter), CircleShape)
                    SkeletonLine(ProfileNameType, g.ground, Modifier.width(132.dp))
                } else {
                    // Profile: the live puck and the name, or "Add your name", or "Guest".
                    val hasName = identity.isGuest || !currentName.isNullOrEmpty()
                    val profileName = when {
                        identity.isGuest -> Copy.common.guest
                        !currentName.isNullOrEmpty() -> currentName
                        else -> Copy.settings.profile.addName
                    }
                    RosterPuck(
                        userId = identity.userId,
                        displayName = if (identity.isGuest) "" else currentName.orEmpty(),
                        ground = g.ground,
                        diameter = ProfilePuckDiameter,
                        avatar = if (identity.isGuest) null else avatar,
                    )
                    Text(
                        profileName,
                        style = LocalTextStyle.current.merge(ProfileNameType),
                        color = if (hasName) g.ink else g.explanation,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        if (plan != null && plan.plan.hasSection) PlanSection(plan, g)

        SettingsGroup(g) {
            if (reactions != null || loading) {
                SettingsRow(
                    g,
                    onClick = reactions?.let { { onOpen(SettingsRoute.REACTIONS) } },
                    pushes = true,
                    trailing = {
                        if (reactions == null) {
                            SkeletonLine(ReactionSlotsType, g.ground, Modifier.width(104.dp))
                        } else {
                            Text(
                                reactions.slots.joinToString(""),
                                style = LocalTextStyle.current.merge(ReactionSlotsType),
                                modifier = Modifier.semantics {
                                    contentDescription = reactions.slots.joinToString(" ")
                                },
                            )
                        }
                    },
                ) { SettingsLabel(Copy.settings.reactions.title, g) }
                SettingsDivider(g)
            }
            SettingsRow(g, onClick = if (loading) null else { { onOpen(SettingsRoute.SOLVING) } }, pushes = true) {
                SettingsLabel(Copy.settings.solving.title, g)
            }
            SettingsDivider(g)
            // Colours needs nothing from the person, so its value stands while /me is out.
            SettingsRow(
                g,
                onClick = if (loading || !opensColors) null else { { onOpen(SettingsRoute.COLORS) } },
                pushes = true,
                trailing = {
                    Text(
                        LocalCrossyTheme.current.displayName,
                        style = LocalTextStyle.current.merge(RowValueType),
                        color = g.explanation,
                    )
                },
            ) { SettingsLabel(Copy.settings.appearance.palette, g) }
        }

        if (liveUpdates != null) LiveUpdateSection(liveUpdates, g)

        FinishSoundSection(g)

        val accountValue = when {
            identity == null -> null
            identity.isGuest -> Copy.common.guest
            else -> ArrivalCopy.settingsProviderRowValue(identity.provider)
        }
        SettingsGroup(g) {
            SettingsRow(
                g,
                onClick = if (loading) null else { { onOpen(SettingsRoute.ACCOUNT) } },
                pushes = true,
                trailing = when {
                    loading -> { { SkeletonLine(RowValueType, g.ground, Modifier.width(72.dp)) } }
                    accountValue != null -> { { Text(accountValue, style = LocalTextStyle.current.merge(RowValueType), color = g.explanation) } }
                    else -> null
                },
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
            LegalRow(Copy.common.legal.privacy, g) { onOpenLegal(LegalPage.PRIVACY) }
            SettingsDivider(g)
            LegalRow(Copy.common.legal.terms, g) { onOpenLegal(LegalPage.TERMS) }
        }
    }
}

/** The root's type and puck, shared by each loaded value and the bar that stands in for it. */
private val ProfilePuckDiameter = 52.dp
private val ProfileNameType = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
private val ReactionSlotsType = TextStyle(fontSize = 16.sp, letterSpacing = 1.sp)
private val RowValueType = TextStyle(fontSize = 17.sp)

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
