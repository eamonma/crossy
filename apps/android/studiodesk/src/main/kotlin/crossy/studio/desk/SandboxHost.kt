package crossy.studio.desk

import android.content.Context
import androidx.concurrent.futures.await
import androidx.javascriptengine.EvaluationFailedException
import androidx.javascriptengine.JavaScriptIsolate
import androidx.javascriptengine.JavaScriptSandbox
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import java.util.concurrent.ExecutionException

/**
 * Android's JavaScript sandbox: V8 out of the phone's WebView, in a process of its own and with no view.
 *
 * An isolate is never closed by itself. Closing one while another is open ends the whole process, more often than not, in the
 * WebView it was tried on (133): 69 times out of 120, with nothing running and however long after its last work. Closing the
 * sandbox ends the process cleanly, so that is the one way out, and memory comes back with it.
 *
 * It needs WebView 113, from the spring of 2023: the sandbox came with 104, and scripts and answers past what Android carries
 * between processes with 113. It is asked what it can do, and never which version it is.
 */
class SandboxHost(context: Context) : ScriptHost {
    private val context = context.applicationContext

    /** To the end, whoever stops waiting: a sandbox given up half way would leave no way to another. */
    override suspend fun start(): ScriptProcess = withContext(NonCancellable) {
        if (!JavaScriptSandbox.isSupported()) throw NoEngine(EngineTrouble.OLD_WEBVIEW)
        // Android has room for one in the whole app.
        turn.lock()
        val sandbox = try {
            JavaScriptSandbox.createConnectedInstanceAsync(context).await()
        } catch (_: Exception) {
            turn.unlock()
            throw NoEngine(EngineTrouble.BROKEN)
        }
        val process = Sandbox(sandbox, hasEnded = turn::unlock)
        if (!NEEDED.all(sandbox::isFeatureSupported)) {
            process.end()
            throw NoEngine(EngineTrouble.OLD_WEBVIEW)
        }
        process
    }

    private companion object {
        val turn = Mutex()
        val NEEDED = listOf(
            JavaScriptSandbox.JS_FEATURE_PROVIDE_CONSUME_ARRAY_BUFFER,
            JavaScriptSandbox.JS_FEATURE_PROMISE_RETURN,
            JavaScriptSandbox.JS_FEATURE_EVALUATE_WITHOUT_TRANSACTION_LIMIT,
        )
    }
}

/** The only owner of the sandbox and its isolates: once it has ended, none of them is called again. */
private class Sandbox(private val sandbox: JavaScriptSandbox, private val hasEnded: () -> Unit) : ScriptProcess {
    private var isOpen = true

    /** Null once it has ended. */
    @Synchronized
    private fun <T> whileOpen(work: () -> T): T? = if (isOpen) work() else null

    override fun engine(): ScriptEngine = Engine(whileOpen { sandbox.createIsolate() })

    @Synchronized
    override fun end() {
        if (!isOpen) return
        isOpen = false
        sandbox.close()
        hasEnded()
    }

    private inner class Engine(private val isolate: JavaScriptIsolate?) : ScriptEngine {
        override fun run(script: String): Deferred<String> {
            val answer = CompletableDeferred<String>()
            val future = whileOpen { isolate?.evaluateJavaScriptAsync(script) }
            if (future == null) answer.completeExceptionally(ProcessEnded())
            else future.addListener({ answer.take(future) }, Runnable::run)
            return answer
        }

        override fun give(name: String, bytes: ByteArray) {
            whileOpen { isolate?.provideNamedData(name, bytes) }
        }
    }
}

private fun CompletableDeferred<String>.take(future: ListenableFuture<String>) {
    try {
        complete(future.get())
    } catch (e: ExecutionException) {
        val cause = e.cause
        val isOurs = cause is EvaluationFailedException
        completeExceptionally(if (isOurs) ScriptFailed(cause?.message.orEmpty()) else ProcessEnded())
    }
}
