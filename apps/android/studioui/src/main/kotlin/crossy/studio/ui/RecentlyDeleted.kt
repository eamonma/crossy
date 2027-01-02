package crossy.studio.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.ui.copy.Copy
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds

/** Puzzles deleted in the last 30 days, each a press from being back. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RecentlyDeleted(home: StudioHome, paint: StudioPaint, onBack: () -> Unit) {
    val listing by home.listing.collectAsStateWithLifecycle()
    val snacks = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    // The last of them is back, and there is nothing to see here.
    LaunchedEffect(listing) { if (listing.isRead && listing.deleted.isEmpty()) onBack() }
    Scaffold(
        topBar = {
            TopAppBar(
                { Text(Copy.studio.trash.title, fontWeight = FontWeight.SemiBold) },
                navigationIcon = { IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, Copy.settings.back) } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = paint.canvas),
            )
        },
        snackbarHost = { Snacks(snacks, paint) }, containerColor = paint.canvas,
    ) { inside ->
        LazyColumn(Modifier.fillMaxSize(), contentPadding = inside) {
            items(listing.deleted, key = { it.id }) { puzzle ->
                val face = @Composable { modifier: Modifier ->
                    PuzzleFace(puzzle, paint, modifier, PuzzleNote(Copy.studio.trash.left(daysLeft(puzzle.deletedAt ?: 0, System.currentTimeMillis()))))
                }
                val restore = @Composable {
                    StudioButton(Copy.studio.trash.restore, paint, spoken = Copy.studio.trash.restoreNamed(puzzle.title)) {
                        scope.launch { home.restore(puzzle.id)?.let { snacks.showSnackbar(it.words) } }
                    }
                }
                val room = Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 10.dp, bottom = 10.dp)
                // Large text leaves no room for the puzzle beside its button.
                if (LocalDensity.current.fontScale > LARGE) {
                    Column(room, Arrangement.spacedBy(8.dp)) {
                        face(Modifier.fillMaxWidth())
                        Box(Modifier.padding(start = 70.dp)) { restore() }
                    }
                } else {
                    Row(room, verticalAlignment = Alignment.CenterVertically) {
                        face(Modifier.weight(1f))
                        restore()
                    }
                }
            }
        }
    }
}

/** A day that has begun is a day left, and there is one until the puzzle goes. */
internal fun daysLeft(deletedAt: Long, now: Long): Int =
    (KEPT - (now - deletedAt).milliseconds.inWholeDays).toInt().coerceIn(1, KEPT)
private const val KEPT = 30
private const val LARGE = 1.4f
