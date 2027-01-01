// The switch for the sound of a finished puzzle, on the Settings root (design/settings/UX.md, "Sound"). One switch in
// a group of its own, in place, as Live Updates is. Turning it on plays the piece once, softly, so people know what
// they turned on. The twin of iOS SettingsFinishSoundSection.

package crossy.ui.finishsound

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.finishsound.FinishGrid
import crossy.ui.SettingsFooter
import crossy.ui.SettingsGround
import crossy.ui.SettingsGroup
import crossy.ui.copy.Copy

/** A puzzle with no black square, whose tune is the same upside down. */
private val PLAIN = FinishGrid(5, 5, emptySet())
private const val SOFTLY = 0.4f

/** The files are read with this press. */
private const val WITHIN_MS = 3000L

@Composable
internal fun FinishSoundSection(g: SettingsGround) {
    val context = LocalContext.current.applicationContext
    val speaker = remember(context) { FinishSpeaker(context) }
    FinishSoundSection(g, speaker)
}

@Composable
internal fun FinishSoundSection(g: SettingsGround, speaker: FinishPlaying) {
    val context = LocalContext.current
    val isOn = rememberFinishSoundOn()
    DisposableEffect(speaker) { onDispose { speaker.stop() } }
    SettingsGroup(g, footer = { SettingsFooter(Copy.settings.sound.deviceFooter, g) }) {
        Row(
            Modifier
                .fillMaxWidth()
                .toggleable(isOn, role = Role.Switch) { next ->
                    FinishSoundPreference.of(context).edit().putBoolean(FinishSoundPreference.KEY, next).apply()
                    if (next) speaker.play(PLAIN, SOFTLY, WITHIN_MS) else speaker.stop()
                }
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(Copy.settings.sound.finish.title, fontSize = 17.sp, lineHeight = 22.sp, color = g.ink)
                SettingsFooter(if (isOn) Copy.settings.sound.finish.on else Copy.settings.sound.finish.off, g)
            }
            Switch(checked = isOn, onCheckedChange = null)
        }
    }
}
