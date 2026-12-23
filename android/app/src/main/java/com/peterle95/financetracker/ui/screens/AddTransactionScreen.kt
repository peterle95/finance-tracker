package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TransactionDraft
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.OptionDropdown

@Composable
fun AddTransactionScreen(viewModel: FinanceViewModel) {
    val syncStatus by viewModel.syncStatus.collectAsState()
    val catalog by viewModel.recordingCatalog.collectAsState()
    val draft = viewModel.transactionDraft
    val saving = viewModel.savingTransaction
    val mode = catalog.travelMode.recordingMode
    val scope = draft.entryScope(mode)
    val differentDirectory = draft.belongsToOtherDirectory(catalog.directoryUri)
    val options = catalog.categories.forEntry(draft.type, scope)
    val selected = draft.selectedCategory(options)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Add Transaction", style = MaterialTheme.typography.headlineMedium)
        Text("Recording mode (last synced): ${if (catalog.directoryUri == null) "Not synced" else mode.label}")
        if (differentDirectory) {
            Text("This draft belongs to another synced directory. Discard it before recording here.")
        } else if (scope != mode) {
            Text("This draft stays in ${scope.label}. Discard it to use ${mode.label}.")
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TransactionType.entries.forEach { item ->
                FilterChip(
                    selected = draft.type == item,
                    onClick = { viewModel.changeTransactionDraft { it.changeType(item) } },
                    enabled = !saving,
                    label = { Text(item.label) },
                )
            }
        }
        OutlinedTextField(
            value = draft.amount,
            onValueChange = { value -> viewModel.changeTransactionDraft { it.copy(amount = value) } },
            enabled = !saving,
            label = { Text("Amount") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        OptionDropdown(
            label = "${scope.label} category",
            selected = selected?.name.orEmpty(),
            options = options,
            labelFor = { it.name },
            onSelected = { option ->
                catalog.directoryUri?.let { uri ->
                    viewModel.changeTransactionDraft { it.selectCategory(option, catalog.travelMode.recordingMode, uri) }
                }
            },
            enabled = !saving && !differentDirectory && catalog.directoryUri != null,
        )
        if (!differentDirectory && draft.owner != null && selected == null) {
            Text("Selected category is unavailable. Choose a replacement.", color = MaterialTheme.colorScheme.error)
        } else if (options.isEmpty()) {
            Text("No ${scope.label} categories for ${draft.type.label.lowercase()}.")
        }
        OutlinedTextField(
            value = draft.description,
            onValueChange = { value -> viewModel.changeTransactionDraft { it.copy(description = value) } },
            enabled = !saving,
            label = { Text("Description") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = draft.date,
            onValueChange = { value -> viewModel.changeTransactionDraft { it.copy(date = value) } },
            enabled = !saving,
            label = { Text("Date") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        if (draft.type == TransactionType.Expense) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Checkbox(
                    checked = draft.isBnpl,
                    onCheckedChange = { value -> viewModel.changeTransactionDraft { it.copy(isBnpl = value) } },
                    enabled = !saving,
                )
                Text("BNPL / Pay next month", style = MaterialTheme.typography.labelLarge)
            }
            Text(
                "Books this expense on the 1st of next month while keeping the original spending date.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Button(
            onClick = viewModel::addTransaction,
            enabled = syncStatus.isConnected && selected != null && !saving && !differentDirectory,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Save")
        }
        TextButton(
            onClick = { viewModel.changeTransactionDraft { TransactionDraft() } },
            enabled = !saving,
        ) { Text("Discard") }
        if (!syncStatus.isConnected) {
            Text("Connect the synced finance data directory in Settings before adding transactions.")
        }
    }
}
