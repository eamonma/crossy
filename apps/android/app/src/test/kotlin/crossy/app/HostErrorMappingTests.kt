// The composition root's failure mapping (the copy pass): every REST failure a host catches becomes
// an ArrivalFailure keyed on the stable §12 code, and the screens render its one coded sentence. This
// pins CrossyApiError -> code -> catalog key, including the null/offline path (network weather, no
// server verdict), the start-a-game path the Puzzles cards and the create screen share, and that the
// raw exception text never rides into the sentence. Pure JVM (testProdDebugUnitTest); the mappings
// are the `Throwable.arrivalFailure()` and `Throwable.startFailureSentence()` extensions the hosts
// call. The wording is the catalog's: the sentences read through a resolver that answers each string
// resource with its own name, so these tests compare keys, never English.

package crossy.app

import crossy.api.CrossyApiError
import crossy.protocol.APIErrorEnvelope
import crossy.ui.ArrivalFailure
import crossy.ui.R
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyResolver
import crossy.ui.copy.CopyRuntime
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.io.IOException

/** Answers a string resource with its name (`join_error_not_found`): :app's JVM tests have no
 *  Resources and no English, and a mapping test needs neither. */
internal object KeyNames : CopyResolver {
    private val names: Map<Int, String> = R.string::class.java.fields.associate { it.getInt(null) to it.name }

    override fun string(id: Int): String = names.getValue(id)

    override fun format(id: Int, args: Array<out Any>): String = "${string(id)}(${args.joinToString()})"

    override fun plural(id: Int, count: Int, args: Array<out Any>): String = "${string(id)}[$count](${args.joinToString()})"
}

class HostErrorMappingTests {
    @BeforeEach
    fun install() = CopyRuntime.install(KeyNames)

    private fun envelope(code: String) = APIErrorEnvelope(error = code, message = "server prose $code")

    @Test
    fun apiRejectionCarriesTheStableCodeIntoTheCodedSentence_PROTOCOL12() {
        val failure = CrossyApiError.Api(404, envelope("GAME_NOT_FOUND")).arrivalFailure()
        assertEquals("GAME_NOT_FOUND", failure.code)
        assertEquals(Copy.join.error.notFound, failure.sentence)
    }

    @Test
    fun deniedMapsToTheFinalSentenceTheJoinScreenReads_PROTOCOL12() {
        val failure = CrossyApiError.Api(403, envelope("DENIED")).arrivalFailure()
        assertTrue(failure.isFinal, "DENIED is final: the join screen stops inviting a resubmit")
        assertEquals(Copy.common.removedByHost, failure.sentence)
    }

    @Test
    fun rateLimitedIsStillAnApiRejectionKeyedOnItsCode_PROTOCOL12() {
        val failure = CrossyApiError.RateLimited(retryAfterSeconds = 12.0, envelope("RATE_LIMITED"))
            .arrivalFailure()
        assertEquals("RATE_LIMITED", failure.code)
    }

    @Test
    fun transportWeatherIsTheNullOfflinePath_noServerVerdict() {
        val failure = CrossyApiError.Transport(IOException("no route")).arrivalFailure()
        assertNull(failure.code, "network weather has no §12 code")
        assertEquals(Copy.common.errors.network, failure.sentence)
        assertEquals(ArrivalFailure.offline.sentence, failure.sentence)
    }

    @Test
    fun aTokenlessOrBrokenFrameFailureAlsoDegradesToOffline() {
        assertNull(CrossyApiError.TokenUnavailable(IllegalStateException()).arrivalFailure().code)
        assertNull(CrossyApiError.InvalidResponse(502).arrivalFailure().code)
        assertNull(CrossyApiError.DecodingFailed(200, IllegalStateException()).arrivalFailure().code)
    }

    @Test
    fun theRawServerProseNeverRidesIntoTheSentence_INV() {
        // An envelope carrying a code outside today's vocabulary still surfaces a plain sentence, and
        // neither the code nor the server's message prose ever renders.
        val failure = CrossyApiError.Api(400, envelope("SOME_FUTURE_CODE")).arrivalFailure()
        assertFalse(failure.sentence.contains("SOME_FUTURE_CODE"))
        assertFalse(failure.sentence.contains("server prose"))
        assertEquals(Copy.common.errors.unknown, failure.sentence)
    }

    @Test
    fun startingAGameReadsTheStartFailureMap_PROTOCOL12() {
        // The Puzzles cards and the create screen start a game the same way, so both read one map.
        assertEquals(Copy.common.errors.network, CrossyApiError.Transport(IOException("no route")).startFailureSentence())
        assertEquals(Copy.common.errors.network, IllegalStateException("not an API error").startFailureSentence())
        val expected = mapOf(
            "FULL_ACCOUNT_REQUIRED" to Copy.create.error.fullAccountRequired,
            "UNAUTHORIZED" to Copy.create.error.unauthorized,
            "PUZZLE_NOT_FOUND" to Copy.create.error.puzzleNotFound,
            // Join's codes are not a start's: they read the start map's fallback, never join wording.
            "GAME_NOT_FOUND" to Copy.create.error.unknown,
            "DENIED" to Copy.create.error.unknown,
            "VALIDATION" to Copy.create.error.unknown,
            "RATE_LIMITED" to Copy.create.error.unknown,
            "SOME_FUTURE_CODE" to Copy.create.error.unknown,
        )
        for ((code, sentence) in expected) {
            val failure = CrossyApiError.Api(403, envelope(code))
            assertEquals(sentence, failure.startFailureSentence(), code)
            assertFalse(failure.startFailureSentence().contains("server prose"), code)
        }
    }
}
