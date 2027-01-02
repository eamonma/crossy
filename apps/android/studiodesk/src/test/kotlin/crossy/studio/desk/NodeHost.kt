package crossy.studio.desk

import crossy.studio.NodeProcess
import crossy.studio.NodeScriptFailed
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import java.util.concurrent.CompletionException

/** Node in the place of Android's sandbox. */
class NodeHost : ScriptHost {
    override suspend fun start(): ScriptProcess = object : ScriptProcess {
        private val node = NodeProcess()
        private var engines = 0
        override fun engine(): ScriptEngine = Engine(node, engines++)
        override fun end() = node.close()
    }

    private class Engine(private val node: NodeProcess, private val id: Int) : ScriptEngine {
        override fun run(script: String): Deferred<String> {
            val answer = CompletableDeferred<String>()
            node.run(id, script).whenComplete { text, error ->
                val why = if (error is CompletionException) error.cause else error
                if (why == null) answer.complete(text)
                else answer.completeExceptionally(if (why is NodeScriptFailed) ScriptFailed(why.text) else ProcessEnded())
            }
            return answer
        }

        override fun give(name: String, bytes: ByteArray) = node.give(id, name, bytes)
    }
}

/** A desk over node, with the program the app ships with. */
fun onDesk(words: WordList = WordList { null }, test: suspend TestDesk.() -> Unit) =
    onDesk(NodeHost(), StudioFiles({ NodeProcess.PROGRAM }, words), test = test)
