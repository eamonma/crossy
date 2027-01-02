// Adding a puzzle from a file over `POST /puzzles`: error digestion only, as RealSlop is. And the phone's own file
// chooser, which Open a file brings.

package crossy.app.files

import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.protocol.APIErrorCode
import crossy.protocol.APIErrorEnvelope
import crossy.ui.files.FileAnswer
import crossy.ui.files.FileRefusal
import crossy.ui.files.PuzzleFilesModel
import crossy.ui.files.PuzzleFilesPort
import kotlinx.coroutines.CancellationException

internal class RealPuzzleFiles(private val api: CrossyApiClient) : PuzzleFilesPort {
    override suspend fun add(body: ByteArray): FileAnswer =
        try {
            FileAnswer.Added(api.addPuzzle(body))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FileAnswer.Refused(fileRefusal(e))
        }
}

internal fun fileRefusal(error: Throwable): FileRefusal {
    fun of(envelope: APIErrorEnvelope) = FileRefusal.Server(envelope.code, envelope.clues, envelope.kind)
    return when (error) {
        is CrossyApiError.Api -> of(error.envelope)
        is CrossyApiError.RateLimited -> of(error.envelope)
        is CrossyApiError.Transport -> FileRefusal.Offline
        is CrossyApiError.TokenUnavailable -> FileRefusal.Server(APIErrorCode.UNAUTHORIZED)
        else -> FileRefusal.Server(null)
    }
}

/** Every file can be chosen, since most providers call a puzzle file application/octet-stream and some call one
 *  text/plain; what was chosen says what it is. */
private class ChooseFiles : ActivityResultContracts.OpenMultipleDocuments() {
    override fun createIntent(context: Context, input: Array<String>): Intent =
        // Without this some things are offered that have no bytes to read.
        super.createIntent(context, input).addCategory(Intent.CATEGORY_OPENABLE)
}

@Composable
internal fun rememberFileChooser(files: PuzzleFilesModel): () -> Unit {
    val context = LocalContext.current.applicationContext
    val chooser = rememberLauncherForActivityResult(ChooseFiles()) { chosen -> files.open(chosen.map { ContentFile(it, context) }) }
    return { chooser.launch(arrayOf("*/*")) }
}
