package crossy.api

import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What the socket is told of who is signed in: nobody is null, and a failure is a failure (INV-11). */
class BearerTokenProviderTests {
    private fun provider(answer: () -> String) = object : BearerTokenProvider {
        override suspend fun currentToken(): String = answer()
    }

    @Test
    fun whoeverIsSignedInHasAToken() = runBlocking {
        assertEquals("jwt", InjectedTokenProvider("jwt").tokenIfSignedIn())
    }

    @Test
    fun nobodySignedInIsNull() = runBlocking {
        assertNull(provider { throw SignedOutError() }.tokenIfSignedIn())
    }

    @Test
    fun aTokenThatCouldNotBeReadIsNotASignOut_INV11() = runBlocking {
        val error = runCatching { provider { throw IOException("offline") }.tokenIfSignedIn() }.exceptionOrNull()
        assertTrue(error is IOException)
    }
}
