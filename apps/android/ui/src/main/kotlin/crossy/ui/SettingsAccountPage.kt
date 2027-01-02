// The Account page (design/settings/UX.md, "Account"; twin of apps/ios SettingsAccountPage.swift): who
// you are signed in as, a plain Sign out row with its consequence in the group footer, and Delete
// account… in its own group at the bottom as destructive text, never a filled button or a capsule.
// Delete opens the platform confirmation (a Material3 AlertDialog, the twin of iOS's
// confirmationDialog), which names what this account has (DeleteAccountBody.kt). In flight the row shows a spinner beside an unchanged label; a failure renders
// inline under the row, retryable, never silent, and never claims nothing changed (the API commits
// the tombstone before the vendor call, so a retry completes it).

package crossy.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import crossy.ui.copy.Copy

@Composable
internal fun SettingsAccountPage(
    provider: AccountProvider?,
    isGuest: Boolean,
    features: List<String>?,
    onSignOut: () -> Unit,
    onDeleteAccount: (suspend () -> DeleteAccountResult)?,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var confirmingDelete by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    // The failure's code, and whether one stands (a null code is network weather, still a failure).
    var failureCode by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }

    SettingsPage(title = Copy.settings.account.title, g = g, onBack = onBack) {
        SettingsGroup(g) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = if (isGuest) 12.dp else 15.dp)) {
                SettingsLabel(
                    if (isGuest) Copy.settings.account.guest else ArrivalCopy.settingsSignedInLine(provider),
                    g,
                )
                if (isGuest) {
                    Text(
                        Copy.settings.account.guestExplanation,
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        color = g.explanation,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }
        }

        SettingsGroup(
            g,
            footer = {
                SettingsFooter(
                    if (isGuest) Copy.settings.account.signOutGuestFooter else Copy.settings.account.signOutFooter,
                    g,
                )
            },
        ) {
            SettingsRow(g, onClick = onSignOut, enabled = !deleting) {
                SettingsLabel(Copy.common.signOut, g)
            }
        }

        if (onDeleteAccount != null) {
            SettingsGroup(
                g,
                footer = if (failed) {
                    { SettingsErrorLine(ArrivalCopy.deleteFailure(failureCode)) }
                } else {
                    null
                },
            ) {
                SettingsRow(
                    g,
                    onClick = { confirmingDelete = true },
                    enabled = !deleting,
                    trailing = if (deleting) {
                        {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = g.explanation,
                            )
                        }
                    } else {
                        null
                    },
                ) { SettingsLabel(Copy.settings.account.delete, g, color = MaterialTheme.colorScheme.error) }
            }
        }
    }

    if (confirmingDelete && onDeleteAccount != null) {
        AlertDialog(
            onDismissRequest = { confirmingDelete = false },
            title = { Text(Copy.settings.account.deleteConfirm.title) },
            text = { Text(deleteAccountBody(features)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    failed = false
                    failureCode = null
                    deleting = true
                    scope.launch {
                        // Success is the parent's navigation to sign-in (its closure purges the local
                        // tokens); a failure renders inline and stays retryable.
                        when (val result = onDeleteAccount()) {
                            is DeleteAccountResult.Failure -> {
                                failureCode = result.code
                                failed = true
                            }
                            DeleteAccountResult.Success -> Unit
                        }
                        deleting = false
                    }
                }) {
                    Text(Copy.settings.account.deleteConfirm.action, color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmingDelete = false }) {
                    Text(Copy.settings.account.deleteConfirm.cancel, color = g.ink)
                }
            },
            containerColor = g.cell,
            titleContentColor = g.ink,
            textContentColor = g.explanation,
        )
    }
}
