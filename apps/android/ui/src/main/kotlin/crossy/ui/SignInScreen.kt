// Sign in, the cold open (the iOS WelcomeScreen shape). Crosstopher opens it: the Scene's phone plate
// across the top of the screen, bleeding up under the status bar, him in his cell with the gold seat
// beside him, the one you are about to take. He is asleep when the screen appears, wakes once and
// looks at the gold, then watches it and blinks now and then (crossy.design.crosstopher.WelcomeWake).
// Body still, eyes only; he does not follow touches (a touch here presses a button, it is not a
// pointer to watch). Under him the name, once, as the plain wordmark, and the tagline; then the ways
// in. With animations removed he is awake and still from the first frame.
//
// The ways in, providers first: Apple then Discord as the two primary buttons (Apple leads, per
// Apple's guideline 4.8; web AuthBar agrees), and a quiet "Continue another way" affordance revealing
// Hisbaan and the email one-time code (mirrors #230). There are no passwords in production, so no
// password form. The screen knows nothing of browsers or
// intents: a provider tap is an intent the host maps to the Custom Tab leg (AAD-2: browser
// concerns live in :app). A pure function of the passed state: the composition root runs the
// network and owns the busy/error and which OTP step is showing; the screen renders it and emits
// intents back.

package crossy.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import crossy.design.crosstopher.WelcomeWake
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/**
 * The OAuth providers the screen offers, :ui's own vocabulary (the module imports :store and
 * :design only, so :api's AuthProvider never reaches here; the host maps this one-to-one). Email
 * OTP is not an entry: it rides its own [EmailOtpStep] sub-flow, no browser leg. [code] is the
 * provider's case in the copy catalog's selects, the same code [AccountProvider] carries.
 */
enum class SignInProvider(val code: String) {
    /** Leads the stack (Apple's guideline 4.8: at least as prominent as any third-party entry). */
    APPLE(AccountProvider.APPLE.code),
    DISCORD(AccountProvider.DISCORD.code),

    /** The custom OIDC provider, behind "Continue another way" with email (the iOS sheet's rows). */
    HISBAAN(AccountProvider.HISBAAN.code),
}

// The labels below map a provider or an in-flight state onto its catalog key (copy/arrival.yaml).
// Internal so ArrivalCopyLogicTests can pin the mapping.

/** A provider button's label: one select on the provider code. */
internal fun signInProviderLabel(provider: SignInProvider): String =
    Copy.arrival.welcome.continueWith(provider = provider.code)

/** The email button's label: the same select, on the email code. */
internal fun continueWithEmailLabel(): String =
    Copy.arrival.welcome.continueWith(provider = AccountProvider.EMAIL.code)

/** The tapped provider reads the progress label while its browser trip is out; the rest keep theirs. */
internal fun providerButtonLabel(provider: SignInProvider, busyProvider: SignInProvider?): String =
    if (busyProvider == provider) Copy.arrival.signingIn else signInProviderLabel(provider)

internal fun sendCodeLabel(isBusy: Boolean): String =
    if (isBusy) Copy.arrival.email.sending else Copy.arrival.email.send

internal fun verifyCodeLabel(isBusy: Boolean): String =
    if (isBusy) Copy.arrival.code.verifying else Copy.arrival.code.verify

/** The resend counts down until a new code may go out, then offers it. */
internal fun resendCodeLabel(secondsLeft: Int): String =
    if (secondsLeft > 0) Copy.arrival.code.resendIn(seconds = secondsLeft) else Copy.arrival.code.resend

/**
 * The email one-time-code sub-flow's screen state (AAD-3, mirrors #230). The host owns which step
 * shows and the busy/error for each; the screen renders it. `Closed` keeps the OTP path behind the
 * "Continue another way" affordance so the providers stay primary. `Email` collects the address.
 * `Code` collects the code for the address it was sent to, carrying that address for the
 * "we sent a code to {email}" line and the resend, and how many codes went out, which the resend's
 * countdown runs from.
 */
sealed interface EmailOtpStep {
    data object Closed : EmailOtpStep
    data class Email(val error: String?) : EmailOtpStep
    data class Code(val email: String, val error: String?, val sends: Int = 1) : EmailOtpStep {
        /** Resend code was answered. One that did not go out starts no wait for the next. */
        fun resent(isSent: Boolean): Code =
            if (isSent) copy(error = null, sends = sends + 1) else copy(error = Copy.arrival.email.error.sendFailed)
    }

    /** The step with [sentence] under its field. Closed has none: the ways in have their own line. */
    fun saying(sentence: String): EmailOtpStep = when (this) {
        Closed -> this
        is Email -> copy(error = sentence)
        is Code -> copy(error = sentence)
    }
}

/** The one-time code length the server issues, read by the field cap and the Verify gate so the two
 *  can never drift. Eight: the captcha-on production project issues 8-digit codes (#230 raised
 *  iOS/web to eight when the Turnstile captcha landed, EMAIL_OTP_CODE_LENGTH there), and this Android
 *  track now mints that captcha, so it follows the same server OTP length. A stale 6 would reject
 *  every valid code. `internal`, not private, so the field-cap and Verify-gate helpers below are
 *  exercised by EmailOtpGateTests without a Compose host. */
internal const val EMAIL_OTP_CODE_LENGTH = 8

/** Keep digits only and cap at the code length: the raw field input filtered to what the OTP field
 *  accepts. Pure so the same rule the field cap enforces is unit-testable. */
internal fun sanitizeOtpCode(raw: String): String =
    raw.filter(Char::isDigit).take(EMAIL_OTP_CODE_LENGTH)

/** The Verify gate: the code is complete at exactly the OTP length. Pure so the button's enable rule
 *  is testable, not reimplemented, by the tests. */
internal fun isOtpCodeComplete(code: String): Boolean = code.length == EMAIL_OTP_CODE_LENGTH

/** The room either side of the legal footer's dot: the width of the space each side of it took when
 *  the dot carried its own spaces (13 sp text, within a pixel). */
private val LEGAL_SEPARATOR_GAP = 4.dp

/** Seconds the resend stays disabled after a send, so a user cannot outrun GoTrue's send limiter. */
private const val RESEND_COOLDOWN_SECONDS = 45

@Composable
fun SignInScreen(
    // Which provider's browser trip is out (busy shows on that button alone; all providers
    // disable). Null when nothing is in flight; the host clears it when the person returns
    // without completing, so a re-tap is always reachable (begin is effect-free and supersedes).
    busyProvider: SignInProvider?,
    error: String?,
    onProvider: (SignInProvider) -> Unit,
    otpStep: EmailOtpStep = EmailOtpStep.Closed,
    otpBusy: Boolean = false,
    // Closed -> Email, and Code -> Email ("use a different email"): both land on a fresh address step.
    onEmailStep: () -> Unit = {},
    // Email -> Closed: back out of the OTP path to the providers.
    onCancelOtp: () -> Unit = {},
    onSendCode: (email: String) -> Unit = {},
    onResendCode: () -> Unit = {},
    onVerifyCode: (code: String) -> Unit = {},
    // Open a legal page in a Custom Tab (the composition root owns the browser leg, AAD-2). The quiet
    // privacy/terms footer at the screen's foot (iOS WelcomeScreen legalFooter, App Review 5.1.1).
    onOpenLegal: (LegalPage) -> Unit = {},
    // The ground's darkness, which picks his plate (the app's ground, Appearance's mode).
    dark: Boolean = currentGround().isDark,
    // Holds his wake at one moment (the debug lab's stills); null runs it live.
    heldMoment: WelcomeWake.Moment? = null,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // The shell leaves the top inset to this screen, so his plate runs up under the status bar.
        val top = WindowInsets.safeDrawing.only(WindowInsetsSides.Top).asPaddingValues().calculateTopPadding()
        // His plate's own shape, edge to edge; never more than half the screen, so the ways in keep
        // their room (and a raised keyboard shrinks him before it hides a field).
        val heroHeight = min(maxWidth / WelcomeWake.PLATE_ASPECT.toFloat() + top, maxHeight * 0.5f)
        Column(Modifier.fillMaxSize()) {
            WelcomeHero(dark = dark, heldMoment = heldMoment, modifier = Modifier.fillMaxWidth().height(heroHeight))
            BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .heightIn(min = maxHeight)
                        .padding(horizontal = 24.dp)
                        .padding(bottom = 12.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Wordmark()
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        WaysIn(
                            busyProvider = busyProvider,
                            error = error,
                            onProvider = onProvider,
                            otpStep = otpStep,
                            otpBusy = otpBusy,
                            onEmailStep = onEmailStep,
                            onCancelOtp = onCancelOtp,
                            onSendCode = onSendCode,
                            onResendCode = onResendCode,
                            onVerifyCode = onVerifyCode,
                        )
                        LegalFooter(onOpenLegal)
                    }
                }
            }
        }
    }
}

/** Crosstopher, his wake run from the screen's appearance (WelcomeWake), starting only once his plate
 *  is decoded, so he never wakes before he is there. He fades in over the ground the first time. */
@Composable
private fun WelcomeHero(dark: Boolean, heldMoment: WelcomeWake.Moment?, modifier: Modifier) {
    val reduce = rememberReduceMotion()
    var live by remember { mutableStateOf(if (reduce) WelcomeWake.Moment.WATCHING else WelcomeWake.Moment.ASLEEP) }
    var ready by remember { mutableStateOf(false) }
    LaunchedEffect(ready) {
        if (!ready || heldMoment != null || reduce) return@LaunchedEffect
        // Once per appearance: asleep, a beat, he wakes and looks at the gold. The view eases between
        // the moments; this only says when each begins.
        var clock = 0.0
        for ((moment, at) in WelcomeWake.beats) {
            delay(((at - clock) * 1000).toLong())
            clock = at
            live = moment
        }
    }
    val moment = heldMoment ?: if (reduce) WelcomeWake.Moment.WATCHING else live
    val shown by animateFloatAsState(
        targetValue = if (ready) 1f else 0f,
        animationSpec = if (reduce || heldMoment != null) snap() else tween(WELCOME_FADE_MS),
        label = "welcome-hero",
    )
    Crosstopher(
        face = CrosstopherFace.Plate(WelcomeWake.PLATE_SET),
        expression = WelcomeWake.expression(moment),
        dark = dark,
        blinks = WelcomeWake.blinks(moment),
        reduceMotion = heldMoment != null || reduce,
        onReady = { ready = true },
        modifier = modifier.graphicsLayer { alpha = shown },
    )
}

/** The plate's first appearance, ms: a short fade so a slow decode never pops him in. */
private const val WELCOME_FADE_MS = 200

/** The name, once: the brand wordmark, Harfang outlined ([BrandWordmark]), in the ground's ink by its
 *  drawable's night qualifier. TalkBack reads it as the name, the screen's heading. Under it the one
 *  line that says what this is (Android keeps it; copy/arrival.yaml). */
@Composable
private fun Wordmark() {
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 22.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // The line the name filled when it was set in the system serif keeps its place, measured and
        // never drawn, so the screen keeps its height and baseline and nothing under it moves; the
        // wordmark sits on that baseline. Sized in sp, as the type was, so it follows font scale.
        val line = rememberTextMeasurer().measure(
            Copy.common.appName,
            TextStyle(
                fontSize = WelcomeWake.WORDMARK_SIZE.sp,
                fontFamily = FontFamily.Serif,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-0.00625).em,
            ),
        )
        val density = LocalDensity.current
        Box(
            modifier = Modifier
                .height(with(density) { line.size.height.toDp() })
                .clearAndSetSemantics {
                    contentDescription = BrandWordmark.contentDescription()
                    heading()
                },
        ) {
            Image(
                painter = painterResource(R.drawable.crossy_wordmark),
                contentDescription = null,
                modifier = Modifier
                    .offset {
                        IntOffset(0, (line.firstBaseline - BrandWordmark.BASELINE_FROM_TOP.sp.toPx()).roundToInt())
                    }
                    .size(
                        with(density) { BrandWordmark.WIDTH.sp.toDp() },
                        with(density) { BrandWordmark.HEIGHT.sp.toDp() },
                    ),
            )
        }
        Text(
            Copy.arrival.welcome.tagline,
            fontSize = 15.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 6.dp),
        )
    }
}

/** The ways in: the providers, or the email one-time code's current step. */
@Composable
private fun WaysIn(
    busyProvider: SignInProvider?,
    error: String?,
    onProvider: (SignInProvider) -> Unit,
    otpStep: EmailOtpStep,
    otpBusy: Boolean,
    onEmailStep: () -> Unit,
    onCancelOtp: () -> Unit,
    onSendCode: (email: String) -> Unit,
    onResendCode: () -> Unit,
    onVerifyCode: (code: String) -> Unit,
) {
    when (val step = otpStep) {
        EmailOtpStep.Closed -> Providers(
            busyProvider = busyProvider,
            error = error,
            onProvider = onProvider,
            onContinueWithEmail = onEmailStep,
        )

        is EmailOtpStep.Email -> EmailEntry(
            isBusy = otpBusy,
            error = step.error,
            onSend = onSendCode,
            onBack = onCancelOtp,
        )

        is EmailOtpStep.Code -> CodeEntry(
            step = step,
            isBusy = otpBusy,
            onVerify = onVerifyCode,
            onResend = onResendCode,
            onUseDifferentEmail = onEmailStep,
        )
    }
}

/** The quiet legal footer standing at the screen's foot: privacy and terms, each opening its live
 *  page in a Custom Tab (App Review 5.1.1: sign-in surfaces name the policy). Twin of iOS
 *  WelcomeScreen.legalFooter. */
@Composable
private fun LegalFooter(onOpenLegal: (LegalPage) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClick = { onOpenLegal(LegalPage.PRIVACY) }) {
            Text(Copy.common.legal.privacy, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        // The catalog holds the bare dot; the space either side of it is layout.
        Text(
            Copy.arrival.welcome.legalSeparator,
            fontSize = 13.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = LEGAL_SEPARATOR_GAP),
        )
        TextButton(onClick = { onOpenLegal(LegalPage.TERMS) }) {
            Text(Copy.common.legal.terms, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Providers lead: Apple then Discord as the primary buttons, then the quiet "Continue another
 *  way" affordance revealing Hisbaan and the email one-time code. The inline error sits above the
 *  buttons (the iOS footer's read): calm, one sentence. */
@Composable
private fun Providers(
    busyProvider: SignInProvider?,
    error: String?,
    onProvider: (SignInProvider) -> Unit,
    onContinueWithEmail: () -> Unit,
) {
    var anotherWay by remember { mutableStateOf(false) }
    val busy = busyProvider != null

    if (error != null) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    ProviderButton(SignInProvider.APPLE, busyProvider, onProvider)
    ProviderButton(SignInProvider.DISCORD, busyProvider, onProvider)

    // The quiet tertiary affordance (the iOS sheet's stand-in): Hisbaan and the email one-time
    // code stay one tap behind the two primary buttons, revealed in place.
    if (!anotherWay) {
        TextButton(
            onClick = { anotherWay = true },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) { Text(Copy.arrival.welcome.anotherWay) }
    } else {
        OutlinedButton(
            onClick = { onProvider(SignInProvider.HISBAAN) },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(providerButtonLabel(SignInProvider.HISBAAN, busyProvider))
        }
        // A code to your inbox, no password to remember (mirrors #230).
        OutlinedButton(
            onClick = onContinueWithEmail,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) { Text(continueWithEmailLabel()) }
    }
}

/** One primary provider button. The busy label shows on the tapped provider alone; every provider
 *  disables while a browser trip is out (the host clears the busy state when the person returns
 *  without completing, so the buttons come back). */
@Composable
private fun ProviderButton(
    provider: SignInProvider,
    busyProvider: SignInProvider?,
    onProvider: (SignInProvider) -> Unit,
) {
    Button(
        onClick = { onProvider(provider) },
        enabled = busyProvider == null,
        modifier = Modifier.fillMaxWidth(),
    ) { Text(providerButtonLabel(provider, busyProvider)) }
}

/** Step one: the address. The send goes out on the button; the host advances to code entry when it
 *  lands, or returns here with the send-failed copy. */
@Composable
private fun EmailEntry(
    isBusy: Boolean,
    error: String?,
    onSend: (email: String) -> Unit,
    onBack: () -> Unit,
) {
    var email by remember { mutableStateOf("") }

    Text(Copy.arrival.email.title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
    OutlinedTextField(
        value = email,
        onValueChange = { email = it },
        label = { Text(Copy.arrival.email.field) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        modifier = Modifier.fillMaxWidth(),
    )
    Text(
        Copy.arrival.email.hint,
        fontSize = 13.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    if (error != null) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    Button(
        onClick = { onSend(email.trim()) },
        // The provider is the real validator; this only stops an obviously empty submit.
        enabled = !isBusy && email.isNotBlank() && email.contains("@"),
        modifier = Modifier.fillMaxWidth(),
    ) { Text(sendCodeLabel(isBusy)) }
    TextButton(onClick = onBack, enabled = !isBusy, modifier = Modifier.fillMaxWidth()) {
        Text(Copy.arrival.email.back)
    }
}

/** Step two: the code for the address it went to, with a resend on a cooldown and a calm inline
 *  error. Verify stays disabled until the code is complete and while a verify is in flight (the
 *  AuthSession re-entrancy contract already no-ops a double call; this keeps the button honest). */
@Composable
internal fun CodeEntry(
    step: EmailOtpStep.Code,
    isBusy: Boolean,
    onVerify: (code: String) -> Unit,
    onResend: () -> Unit,
    onUseDifferentEmail: () -> Unit,
) {
    val email = step.email
    val error = step.error
    var code by remember(email) { mutableStateOf("") }
    // The cooldown counts down from each code that went out, so the resend cannot outrun GoTrue's send
    // limiter; one that failed leaves the resend on offer.
    var secondsLeft by remember(email) { mutableStateOf(RESEND_COOLDOWN_SECONDS) }
    LaunchedEffect(email, step.sends) {
        secondsLeft = RESEND_COOLDOWN_SECONDS
        while (secondsLeft > 0) {
            delay(1_000)
            secondsLeft -= 1
        }
    }

    Text(Copy.arrival.code.title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
    Text(
        Copy.arrival.code.hint(email = email),
        fontSize = 13.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    OutlinedTextField(
        value = code,
        // Digits only, capped at the code length, so the Verify gate is a plain length check.
        onValueChange = { code = sanitizeOtpCode(it) },
        label = { Text(Copy.arrival.code.field) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        // Tabular figures so the fixed-length code does not shuffle width as digits land
        // (TypeScale.numericChromeRequiresTabularNumerals; apps/ios/DESIGN.md §6, invite codes).
        textStyle = LocalTextStyle.current.withTabularNumerals(),
        modifier = Modifier.fillMaxWidth(),
    )
    if (error != null) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    Button(
        onClick = { onVerify(code) },
        enabled = !isBusy && isOtpCodeComplete(code),
        modifier = Modifier.fillMaxWidth(),
    ) { Text(verifyCodeLabel(isBusy)) }
    TextButton(
        onClick = onResend,
        enabled = !isBusy && secondsLeft == 0,
        modifier = Modifier.fillMaxWidth(),
    ) {
        // Tabular figures so the ticking countdown holds its width in the two-digit range
        // (TypeScale.numericChromeRequiresTabularNumerals; apps/ios/DESIGN.md §6).
        Text(
            resendCodeLabel(secondsLeft),
            style = LocalTextStyle.current.withTabularNumerals(),
        )
    }
    TextButton(
        onClick = onUseDifferentEmail,
        enabled = !isBusy,
        modifier = Modifier.fillMaxWidth(),
    ) { Text(Copy.arrival.code.differentEmail) }
}
