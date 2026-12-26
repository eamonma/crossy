// The Live Updates switch on the Settings root (design/settings/UX.md, "Live Activity"): the room somebody
// leaves, kept in this phone's notifications. This phone's, never the account's. One switch in a group of its
// own, and when Android has it off, a line that says so and the way there. The twin of iOS
// SettingsLiveActivitySection.

package crossy.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy

/** The switch as Settings draws it. */
class LiveUpdateSwitch(
    /** What happens when a room is left now, never a choice Android overrides. */
    val isOn: Boolean,
    /** Android's settings have it off, and only they can change that. */
    val isOffInSystem: Boolean,
    val onChange: (Boolean) -> Unit,
    val onOpenSystemSettings: () -> Unit,
)

@Composable
internal fun LiveUpdateSection(switch: LiveUpdateSwitch, g: SettingsGround) {
    SettingsGroup(g, footer = { SettingsFooter(Copy.settings.liveUpdate.footer, g) }) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .toggleable(switch.isOn, enabled = !switch.isOffInSystem, role = Role.Switch, onValueChange = switch.onChange)
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                SettingsLabel(Copy.settings.liveUpdate.title, g)
                if (switch.isOffInSystem) SettingsFooter(Copy.settings.liveUpdate.offInSystem, g)
            }
            Switch(checked = switch.isOn, onCheckedChange = null, enabled = !switch.isOffInSystem)
        }
        if (switch.isOffInSystem) {
            SettingsDivider(g)
            SettingsRow(g, switch.onOpenSystemSettings) {
                Text(Copy.notifications.openSettings, fontSize = 17.sp, lineHeight = 22.sp, color = g.ink)
            }
        }
    }
}
