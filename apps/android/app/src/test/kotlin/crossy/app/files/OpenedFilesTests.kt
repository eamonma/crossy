// Which files of other apps Crossy is offered (AndroidManifest.xml), what it takes of an intent, and reading what was lent.

package crossy.app.files

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import crossy.app.CrossyApplication
import crossy.protocol.APIErrorCode
import crossy.protocol.PuzzleDocument
import crossy.ui.files.FileRead
import crossy.ui.files.FileRefusal
import java.io.File
import java.io.FileNotFoundException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Somebody else's provider. */
class LendingProvider : ContentProvider() {
    class Lent(val name: String?, val size: Long?, val bytes: ByteArray?)

    override fun onCreate() = true
    override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?): Cursor? {
        val lent = files[uri.lastPathSegment] ?: return null
        return MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)).apply { addRow(arrayOf<Any?>(lent.name, lent.size)) }
    }
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        opened += uri
        val bytes = files[uri.lastPathSegment]?.bytes ?: throw FileNotFoundException()
        val file = File.createTempFile("lent", null).apply { writeBytes(bytes) }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun getType(uri: Uri) = "application/octet-stream"
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun delete(uri: Uri, where: String?, args: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?) = 0

    companion object {
        val files = HashMap<String, Lent>()
        val opened = mutableListOf<Uri>()
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 35], application = CrossyApplication::class)
class OpenedFilesTests {
    private val context = RuntimeEnvironment.getApplication()

    @Before
    fun lend() {
        LendingProvider.files.clear()
        LendingProvider.opened.clear()
        Robolectric.setupContentProvider(LendingProvider::class.java, "files.example")
    }

    private fun address(name: String) = Uri.parse("content://files.example/$name")

    // MARK: What the app is offered

    private fun isOffered(intent: Intent) = context.packageManager.queryIntentActivities(intent.setPackage(context.packageName), 0).isNotEmpty()
    private fun opens(address: String, type: String) = isOffered(Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(address), type))
    private fun shares(type: String, action: String = Intent.ACTION_SEND) = isOffered(Intent(action).setType(type))

    @Test
    fun aFileNobodyKnowsTheKindOf_isOffered_andSoIsOneCalledAPuzzle() {
        assertTrue(opens("content://downloads/document/31", "application/octet-stream"))
        assertTrue(opens("content://downloads/document/31", "application/x-crossword"))
        for (name in listOf("friday.puz", "FRIDAY.PUZ", "friday.ipuz", "Jan.%201.2027.puz", "primary%3ADownload%2Ffriday.ipuz")) {
            assertTrue(name, opens("content://files/document/$name", "text/plain"))
            assertTrue(name, opens("content://files/document/$name", "application/json"))
        }
        for (action in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) {
            assertTrue(action, shares("application/octet-stream", action))
            assertTrue(action, shares("application/x-crossword", action))
        }
    }

    @Test
    fun aFileWithAKindOfItsOwn_isNeverClaimed() {
        for (type in listOf("application/json", "application/pdf", "image/png", "text/plain", "application/zip")) {
            assertFalse(type, opens("content://files/document/31", type))
            assertFalse(type, opens("content://files/document/notes.json", type))
            assertFalse(type, shares(type))
        }
    }

    // MARK: What is taken of an intent

    @Test
    fun openWithBringsOneFile_andShareOneOrSeveral() {
        val (a, b) = address("a") to address("b")
        assertEquals(listOf(a), OpenedFiles.of(Intent(Intent.ACTION_VIEW, a), context))
        assertEquals(listOf(a), OpenedFiles.of(Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, a), context))
        val both = Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, arrayListOf(a, b))
        assertEquals(listOf(a, b), OpenedFiles.of(both, context))
    }

    @Test
    fun aLink_aFileOfThisAppsOwn_andAnIntentFromTheRecentApps_bringNothing() {
        for (intent in listOf(
            null, Intent(Intent.ACTION_MAIN), Intent(Intent.ACTION_VIEW, Uri.parse("crossy://game/a?code=AB23CD45")), Intent(Intent.ACTION_SEND),
            Intent(Intent.ACTION_VIEW, Uri.parse("file:///data/data/${context.packageName}/a.puz")),
            Intent(Intent.ACTION_VIEW, Uri.parse("content://${context.packageName}.fileprovider/a.puz")),
            // Android reads what is before the @ as whose phone profile it is, and the provider is the same one.
            Intent(Intent.ACTION_VIEW, Uri.parse("content://0@${context.packageName}.fileprovider/a.puz")),
            Intent(Intent.ACTION_VIEW, address("a")).addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY),
        )) assertEquals("$intent", emptyList<Uri>(), OpenedFiles.of(intent, context))
    }

    // MARK: Reading one

    private fun read(name: String, isOnline: Boolean = true): FileRead =
        runBlocking { ContentFile(address(name), context.contentResolver, isOnline = { isOnline }).read() }

    @Test
    fun aFileIsReadWhole_byTheNameItsAppGivesIt() {
        LendingProvider.files["31"] = LendingProvider.Lent("friday.puz", 3, byteArrayOf(1, 2, 3))
        val file = (read("31") as FileRead.Whole).file
        assertEquals("friday.puz", file.name)
        assertArrayEquals(byteArrayOf(1, 2, 3), file.bytes)
    }

    @Test
    fun aNameOrASizeThatIsNotThere_isNoReasonNotToRead() {
        LendingProvider.files["a.puz"] = LendingProvider.Lent(null, null, byteArrayOf(1))
        assertEquals("a.puz", (read("a.puz") as FileRead.Whole).file.name)
    }

    @Test
    fun overAMegabyte_itIsNeverOpened_andOneThatLiesAboutItsSizeIsTooBigAllTheSame() {
        val tooBig = FileRefusal.Server(APIErrorCode.FILE_TOO_BIG)
        LendingProvider.files["big"] = LendingProvider.Lent("big.puz", PuzzleDocument.MAX_FILE_BYTES + 1L, ByteArray(1))
        assertEquals(FileRead.Failed("big.puz", tooBig), read("big"))
        assertEquals(emptyList<Uri>(), LendingProvider.opened)
        LendingProvider.files["liar"] = LendingProvider.Lent("liar.puz", 1, ByteArray(PuzzleDocument.MAX_FILE_BYTES + 1))
        assertEquals(FileRead.Failed("liar.puz", tooBig), read("liar"))
        LendingProvider.files["most"] = LendingProvider.Lent("most.puz", null, ByteArray(PuzzleDocument.MAX_FILE_BYTES))
        assertEquals(PuzzleDocument.MAX_FILE_BYTES, (read("most") as FileRead.Whole).file.bytes.size)
    }

    @Test
    fun aFileThatWillNotOpen_isTheNetworksWhereThereIsNone() {
        LendingProvider.files["gone"] = LendingProvider.Lent("gone.puz", 3, null)
        assertEquals(FileRead.Failed("gone.puz", FileRefusal.Unreadable), read("gone"))
        assertEquals(FileRead.Failed("gone.puz", FileRefusal.Offline), read("gone", isOnline = false))
    }
}
