package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.DashboardCharts
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.CategoryDropdown
import com.peterle95.financetracker.ui.components.OptionDropdown
import com.peterle95.financetracker.ui.components.ReportScopeDropdown
import com.peterle95.financetracker.ui.components.money
import java.time.YearMonth

@Composable
fun TransactionsScreen(viewModel: FinanceViewModel) {
    val rows by viewModel.transactions.collectAsState()
    val categories by viewModel.categories.collectAsState()
    val travelMode by viewModel.travelMode.collectAsState()
    val currentMonth = remember { YearMonth.now() }
    var selectedMonthKey by remember { mutableStateOf(currentMonth.toString()) }
    var typeFilter by remember { mutableStateOf<TransactionType?>(null) }
    var scopeOverride by rememberSaveable { mutableStateOf<ReportScope?>(null) }
    val scope = scopeOverride ?: travelMode.defaultReportingScope
    var categoryFilter by remember { mutableStateOf<Pair<CategoryScope, String>?>(null) }
    var search by remember { mutableStateOf("") }
    var showTransactions by remember { mutableStateOf(false) }
    var editingTransaction by remember { mutableStateOf<FinanceTransaction?>(null) }
    val budgetSettings by viewModel.budgetSettings.collectAsState()
    val monthOptions = listOf(TransactionUiLogic.ALL_MONTHS_KEY) +
        TransactionUiLogic.availableMonthKeys(rows.filter { scope.includes(it.scope) }, currentMonth)
    val monthLabels = monthOptions.associateWith { TransactionUiLogic.monthLabel(it) }
    val monthLabelToKey = monthLabels.entries.associate { (key, label) -> label to key }
    val qualify = categories.options.any { it.owner.scope == CategoryScope.Travel }
    val categoryOptions = categories.options
        .filter { scope.includes(it.owner.scope) }
        .map { it.owner.scope to it.name }
        .distinct()
        .sortedBy { it.second }
    val selectedCategory = categoryFilter?.takeIf { it in categoryOptions }
    val categoryLabel: (Pair<CategoryScope, String>?) -> String = {
        it?.let { (categoryScope, name) -> scope.categoryLabel(name, categoryScope, qualify) } ?: "All categories"
    }

    val filtered = TransactionUiLogic.filterTransactions(
        transactions = rows,
        selectedMonthKey = selectedMonthKey,
        categoryFilter = selectedCategory?.second.orEmpty(),
        typeFilter = typeFilter,
        searchText = search,
        scope = scope,
        categoryScopeFilter = selectedCategory?.first,
    )
    val selectedMonth = selectedMonthKey.takeUnless { it == TransactionUiLogic.ALL_MONTHS_KEY }
    val recurringMonth = selectedMonth.takeIf { scope.includesRecurring }
    val flexibleCosts = filtered
        .filter { it.type == TransactionType.Expense }
        .sumOf { it.amount }
    val flexibleIncome = filtered
        .filter { it.type == TransactionType.Income }
        .sumOf { it.amount }
    val totalIncome = flexibleIncome + (recurringMonth?.let {
        DashboardCharts.activeMonthlyIncome(budgetSettings, it)
    } ?: 0.0)
    val totalCosts = flexibleCosts + (recurringMonth?.let {
        DashboardCharts.activeFixedCosts(budgetSettings, it).sumOf { cost -> cost.amount }
    } ?: 0.0)
    val totalIncomeDifference = totalIncome - totalCosts

    editingTransaction?.let { transaction ->
        EditTransactionDialog(
            transaction = transaction,
            categories = categories,
            onDismiss = { editingTransaction = null },
            onSave = { type, amount, owner, description, date, behaviorDate, onComplete ->
                viewModel.updateTransaction(
                    transaction = transaction,
                    type = type,
                    amountText = amount,
                    owner = owner,
                    description = description,
                    date = date,
                    behaviorDate = behaviorDate.ifBlank { null },
                ) { saved ->
                    onComplete()
                    if (saved) editingTransaction = null
                }
            },
        )
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Column(
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("Transactions", style = MaterialTheme.typography.headlineMedium)
                ReportScopeDropdown(scope) {
                    scopeOverride = it
                    categoryFilter = null
                }
                CategoryDropdown(
                    label = "Month",
                    selected = TransactionUiLogic.monthLabel(selectedMonthKey),
                    categories = monthOptions.map { monthLabels.getValue(it) },
                    onSelected = { selectedMonthKey = monthLabelToKey.getValue(it) },
                )
                OptionDropdown(
                    label = "Category",
                    selected = categoryLabel(selectedCategory),
                    options = listOf(null) + categoryOptions,
                    labelFor = categoryLabel,
                    onSelected = { categoryFilter = it },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = typeFilter == null, onClick = { typeFilter = null }, label = { Text("All") })
                    TransactionType.entries.forEach { item ->
                        FilterChip(
                            selected = typeFilter == item,
                            onClick = { typeFilter = item },
                            label = { Text(item.label) },
                        )
                    }
                }
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    label = { Text("Search description") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        item {
            Card {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SummaryValue(
                        label = "Flexible costs",
                        value = money(flexibleCosts),
                        detail = if (search.isNotBlank() || typeFilter != null || selectedCategory != null) {
                            "Matching filters"
                        } else {
                            selectedMonth?.let { "In $it" } ?: "Matching transactions"
                        },
                    )
                    SummaryValue(
                        label = "Total income - total costs",
                        value = money(totalIncomeDifference),
                        detail = "Total income minus total costs",
                        valueColor = if (totalIncomeDifference < 0.0) {
                            MaterialTheme.colorScheme.error
                        } else {
                            Color(0xFF2E7D32)
                        },
                    )
                }
            }
        }
        item {
            Button(
                onClick = { showTransactions = !showTransactions },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (showTransactions) "Hide transactions" else "Show transactions")
            }
        }
        if (showTransactions) {
            items(filtered, key = { it.uiKey }) { transaction ->
                TransactionRow(
                    transaction = transaction,
                    categoryLabel = scope.categoryLabel(transaction.category, transaction.scope, qualify),
                    onDelete = { viewModel.deleteTransaction(transaction) },
                    onModify = { editingTransaction = transaction },
                )
            }
        }
    }
}

@Composable
private fun SummaryValue(
    label: String,
    value: String,
    detail: String,
    valueColor: Color = Color.Unspecified,
) {
    Column {
        Text(label, style = MaterialTheme.typography.labelLarge)
        Text(value, style = MaterialTheme.typography.headlineSmall, color = valueColor)
        Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun TransactionRow(
    transaction: FinanceTransaction,
    categoryLabel: String,
    onDelete: () -> Unit,
    onModify: () -> Unit,
) {
    Card {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(Modifier.weight(1f)) {
                Text(transaction.description.ifBlank { categoryLabel }, style = MaterialTheme.typography.titleMedium)
                val dateText = transaction.behaviorDate?.takeIf { it.isNotBlank() }?.let {
                    "Booked: ${transaction.date} \u00B7 Spent: $it"
                } ?: "${transaction.date} - ${transaction.type.label} - $categoryLabel"
                Text(
                    dateText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (!transaction.behaviorDate.isNullOrBlank()) {
                    Text(
                        "${transaction.type.label} - $categoryLabel",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    money(transaction.amount),
                    style = MaterialTheme.typography.labelLarge,
                    color = if (transaction.type == TransactionType.Expense) MaterialTheme.colorScheme.error else Color(0xFF2E7D32),
                )
                OutlinedButton(onClick = onModify) {
                    Text("Modify")
                }
                IconButton(onClick = onDelete) {
                    Icon(Icons.Outlined.Delete, contentDescription = "Delete")
                }
            }
        }
    }
}

@Composable
private fun EditTransactionDialog(
    transaction: FinanceTransaction,
    categories: CategoryState,
    onDismiss: () -> Unit,
    onSave: (
        type: TransactionType,
        amount: String,
        owner: CategoryOwner,
        description: String,
        date: String,
        behaviorDate: String,
        onComplete: () -> Unit,
    ) -> Unit,
) {
    var type by remember(transaction.uiKey) { mutableStateOf(transaction.type) }
    var amount by remember(transaction.uiKey) { mutableStateOf(transaction.amount.toString()) }
    var owner by remember(transaction.uiKey) { mutableStateOf(transaction.owner) }
    var description by remember(transaction.uiKey) { mutableStateOf(transaction.description) }
    var date by remember(transaction.uiKey) { mutableStateOf(transaction.date) }
    var behaviorDate by remember(transaction.uiKey) { mutableStateOf(transaction.behaviorDate.orEmpty()) }
    var saving by remember(transaction.uiKey) { mutableStateOf(false) }
    val options = categories.forEntry(type, transaction.scope)
    val selected = options.firstOrNull { it.owner == owner }

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Edit Transaction") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TransactionType.entries.forEach { item ->
                        FilterChip(
                            selected = type == item,
                            onClick = {
                                if (type != item) {
                                    type = item
                                    owner = null
                                }
                            },
                            enabled = !saving,
                            label = { Text(item.label) },
                        )
                    }
                }
                OutlinedTextField(
                    value = amount,
                    onValueChange = { amount = it },
                    enabled = !saving,
                    label = { Text("Amount") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OptionDropdown(
                    label = "${transaction.scope.label} category",
                    selected = selected?.name.orEmpty(),
                    options = options,
                    labelFor = { it.name },
                    onSelected = { owner = it.owner },
                    enabled = !saving,
                )
                if (owner != null && selected == null) {
                    Text("Selected category is unavailable. Choose a replacement.", color = MaterialTheme.colorScheme.error)
                }
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    enabled = !saving,
                    label = { Text("Description") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = date,
                    onValueChange = { date = it },
                    enabled = !saving,
                    label = { Text("Date") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = behaviorDate,
                    onValueChange = { behaviorDate = it },
                    enabled = !saving,
                    label = { Text("Behavior date (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    selected?.owner?.let { target ->
                        if (!saving) {
                            saving = true
                            onSave(type, amount, target, description, date, behaviorDate) { saving = false }
                        }
                    }
                },
                enabled = selected != null && !saving,
            ) {
                Text("Update")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !saving) {
                Text("Cancel")
            }
        },
    )
}
