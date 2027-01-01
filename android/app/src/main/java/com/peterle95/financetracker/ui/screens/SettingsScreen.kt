package com.peterle95.financetracker.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.CategoryOption
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.GlyphButton
import com.peterle95.financetracker.ui.components.IconTile
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.SectionHeading
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.ToggleRow
import com.peterle95.financetracker.ui.components.ValueRow
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

@Composable
fun SettingsScreen(
    viewModel: FinanceViewModel,
    darkTheme: Boolean,
    onThemeChange: (Boolean) -> Unit,
) {
    val categories by viewModel.categories.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val travelMode by viewModel.travelMode.collectAsState()
    val transactions by viewModel.transactions.collectAsState()
    val scope = travelMode.recordingMode
    var type by rememberSaveable { mutableStateOf(TransactionType.Expense) }
    var newCategory by rememberSaveable(scope) { mutableStateOf("") }
    var categoryToDelete by remember { mutableStateOf<CategoryOption?>(null) }
    val current = categories.forEntry(type, scope)
    val focusManager = LocalFocusManager.current
    val connectLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        uri?.let(viewModel::connectSyncedDirectory)
    }
    val gap = pageGap()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = pagePadding(),
        verticalArrangement = Arrangement.spacedBy(gap),
    ) {
        item { PageHeading("Settings", "Sync and appearance") }
        item {
            Panel {
                SectionHeading("Synced directory") {
                    when {
                        syncStatus.isLoading -> Badge("Syncing")
                        syncStatus.isConnected -> Badge("Connected", tone = 1, icon = "Check")
                        else -> Badge("Not connected")
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconTile("FolderOpen")
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            syncStatus.fileName ?: "Choose a directory",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                        )
                        Caption("Shared finance directory")
                    }
                }
                ValueRow("Last loaded", syncTime(syncStatus.lastLoadedAt))
                ValueRow("Last written", syncTime(syncStatus.lastWrittenAt), divider = true)
                ValueRow("Recording mode", if (syncStatus.lastLoadedAt == null) "Not synced" else scope.label, divider = true)
                (listOfNotNull(syncStatus.lastError) + syncStatus.warnings).forEach {
                    Text(
                        it,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    ActionButton(
                        "Connect",
                        onClick = { connectLauncher.launch(null) },
                        modifier = Modifier.weight(1f),
                        icon = "FolderOpen",
                        enabled = !syncStatus.isLoading,
                    )
                    ActionButton(
                        "Reload",
                        onClick = { viewModel.reloadFromSyncedFile() },
                        modifier = Modifier.weight(1f),
                        icon = "RefreshCw",
                        primary = true,
                        enabled = syncStatus.isConnected && !syncStatus.isLoading,
                    )
                }
            }
        }
        item {
            Panel {
                ToggleRow("Dark theme", darkTheme, onThemeChange, note = "Applies on this device.")
            }
        }
        item {
            Panel {
                Column(verticalArrangement = Arrangement.spacedBy(gap)) {
                    SectionHeading("${scope.label} categories")
                    Segments(
                        labels = TransactionType.entries.map { it.label },
                        selected = type.ordinal,
                        onSelect = { type = TransactionType.entries[it] },
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                        FinanceField(
                            "New category",
                            newCategory,
                            { newCategory = it.take(40) },
                            modifier = Modifier.weight(1f),
                            placeholder = "Category name",
                        )
                        ActionButton(
                            "Add",
                            onClick = {
                                val name = newCategory.trim()
                                focusManager.clearFocus()
                                viewModel.addCategory(type, scope, name) {
                                    if (newCategory.trim() == name) newCategory = ""
                                }
                            },
                            icon = "Plus",
                            primary = true,
                            enabled = syncStatus.isConnected && newCategory.isNotBlank(),
                        )
                    }
                    if (current.isNotEmpty()) {
                        Column {
                            current.forEachIndexed { index, category ->
                                if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                Row(
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp).padding(vertical = 10.dp),
                                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    IconTile(categoryGlyph(category.name))
                                    Text(
                                        category.name,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.weight(1f),
                                    )
                                    GlyphButton("Trash2", "Delete ${category.name}", { categoryToDelete = category })
                                }
                            }
                        }
                    }
                }
            }
        }
        item {
            Panel {
                SectionHeading("Shared preferences")
                Caption(
                    "Set chart periods and recording mode in the desktop app. Your phone uses the last synced settings.",
                    Modifier.padding(top = gap),
                )
            }
        }
    }

    categoryToDelete?.takeIf { it in current }?.let { category ->
        val inUse = transactions.any { it.owner == category.owner }
        val dismiss = { categoryToDelete = null }
        FinanceDialog(if (inUse) "Category in use" else "Delete category?", onDismiss = dismiss) {
            if (inUse) {
                Caption("Move the transactions in this category before deleting it.")
                ActionButton("Close", dismiss, modifier = Modifier.fillMaxWidth())
            } else {
                Caption("Remove ${category.name} from ${scope.label} categories? Its empty transaction file will be removed.")
                DialogActions(
                    "Delete",
                    onDismiss = dismiss,
                    onConfirm = { viewModel.deleteCategory(category.owner, dismiss) },
                )
            }
        }
    }
}

private fun syncTime(value: String?): String {
    if (value == null) return "Never"
    val dateTime = runCatching { LocalDateTime.parse(value.replace(' ', 'T')) }.getOrNull() ?: return value
    return if (dateTime.toLocalDate() == LocalDate.now()) {
        "Today, ${dateTime.format(DateTimeFormatter.ofPattern("HH:mm"))}"
    } else {
        dateTime.format(DateTimeFormatter.ofPattern("MMM d, HH:mm"))
    }
}

private fun categoryGlyph(name: String): String = when (name.lowercase()) {
    "groceries" -> "ShoppingCart"
    "dining" -> "Utensils"
    "transport" -> "TrainFront"
    "shopping" -> "ShoppingBag"
    "travel" -> "Plane"
    "salary", "freelance" -> "Briefcase"
    "other" -> "CircleDollarSign"
    else -> "Coins"
}
