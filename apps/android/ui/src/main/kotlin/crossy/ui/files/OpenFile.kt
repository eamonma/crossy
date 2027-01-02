// Open a file, at the top of Puzzles and of New game: a card like those under it. While files are being added the same
// card says so, and has the way to stop. Under it stands what has to be read of the last ones, until it is put away.

package crossy.ui.files

import androidx.annotation.DrawableRes
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.R
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewCloseButton
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewMainButton
import crossy.ui.currentGround
import crossy.ui.inplace.noticePaper

/** What a page with puzzles needs to open files. [onOpen] brings the phone's own file chooser. */
class FilesOnPage(val files: PuzzleFilesModel, val onOpen: () -> Unit)

@Composable
internal fun OpenFileRow(on: FilesOnPage, modifier: Modifier = Modifier) {
    val adding = on.files.adding
    Card(modifier.fillMaxWidth()) {
        if (adding == null) {
            FileRowLine(
                Copy.create.add.openFile,
                Modifier.clickable(role = Role.Button, onClick = on.onOpen),
            ) { FileIcon(R.drawable.open_file) }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                val words = if (adding.count > 1) Copy.create.add.addingMany(number = adding.number, count = adding.count) else Copy.create.add.adding
                FileRowLine(words, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onSurface)
                }
                CrewCloseButton(Copy.create.add.stop, Modifier.padding(end = 4.dp), on.files::stop)
            }
        }
    }
}

@Composable
private fun FileRowLine(words: String, modifier: Modifier, picture: @Composable () -> Unit) {
    Row(
        modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) { picture() }
        Text(words, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun FileIcon(@DrawableRes icon: Int, modifier: Modifier = Modifier, isQuiet: Boolean = false) = Icon(
    painterResource(icon), contentDescription = null, modifier,
    tint = if (isQuiet) CrewColors.quiet(currentGround()) else MaterialTheme.colorScheme.onSurface,
)

/** What became of the files somebody opened: each file's name, and under it what is wrong and what to do, or what was
 *  left out. */
@Composable
internal fun FileNewsCard(news: FileNews, files: PuzzleFilesModel, modifier: Modifier = Modifier) {
    Card(modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }) {
        Row(Modifier.padding(start = 16.dp, end = 4.dp)) {
            Column(Modifier.weight(1f).padding(vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                news.head?.let {
                    Text(it, Modifier.semantics { heading() }, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                }
                news.lines.forEach { FileNewsLine(it) }
                if (news.canTryAgain) CrewMainButton(Copy.create.add.again, isWide = false, onClick = files::tryAgain)
            }
            CrewCloseButton(Copy.create.add.closeFiles, onClick = files::close)
        }
    }
}

private val FileLine = 20.sp

@Composable
private fun FileNewsLine(line: FileNews.Line) {
    Row(Modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        // As tall as the first line of words, so that it stands beside that one at any text size.
        Box(Modifier.height(with(LocalDensity.current) { FileLine.toDp() }), contentAlignment = Alignment.Center) {
            FileIcon(if (line.isRefusal) R.drawable.file_refused else R.drawable.file_info, Modifier.size(18.dp), isQuiet = !line.isRefusal)
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (line.file.isNotEmpty()) {
                Text(
                    line.file, fontSize = 14.sp, lineHeight = FileLine, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            Text(line.says, fontSize = 14.sp, lineHeight = FileLine, color = CrewColors.quiet(currentGround()))
        }
    }
}

/** A puzzle file opened by somebody who is not signed in: it waits, and the sign-in screen says so. */
@Composable
fun FilesAtSignIn(files: PuzzleFilesModel, modifier: Modifier = Modifier) {
    val waiting = files.waiting
    val news = files.news
    Box(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), contentAlignment = Alignment.TopCenter) {
        if (waiting.isNotEmpty()) {
            Text(
                Copy.create.add.waits(count = waiting.size, file = waiting.first()),
                Modifier.noticePaper(currentGround()).semantics { liveRegion = LiveRegionMode.Polite }.padding(horizontal = 16.dp, vertical = 10.dp),
                fontSize = 14.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.onSurface,
            )
        } else if (news != null) {
            FileNewsCard(news, files, Modifier.widthIn(max = 480.dp))
        }
    }
}
