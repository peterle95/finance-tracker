package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.peterle95.financetracker.domain.CategoryOption
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.TransactionDraft
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.domain.parseAmountText
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DateField
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.OptionDropdown
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.ToggleRow
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import com.peterle95.financetracker.ui.components.transactionDateLabel
import kotlinx.coroutines.launch

@Composable
fun AddTransactionScreen(viewModel: FinanceViewModel, onDone: () -> Unit = {}) {
    val syncStatus by viewModel.syncStatus.collectAsState()
    val catalog by viewModel.recordingCatalog.collectAsState()
    val draft = viewModel.transactionDraft
    val saving = viewModel.savingTransaction
    val mode = catalog.travelMode.recordingMode
    val scope = draft.entryScope(mode)
    val differentDirectory = draft.belongsToOtherDirectory(catalog.directoryUri)
    val options = catalog.categories.forEntry(draft.type, scope)
    val selected = draft.selectedCategory(options)
    val connected = syncStatus.isConnected && catalog.directoryUri != null
    val coroutineScope = rememberCoroutineScope()
    val completion = rememberTransactionCompletion { bookedDate ->
        viewModel.transactionListMonthAfterSave = bookedDate?.take(7)
        onDone()
    }

    TransactionForm(
        title = "Add transaction",
        recordingMode = if (connected) scope.label else "Not synced",
        synced = connected && !differentDirectory && syncStatus.lastError == null,
        type = draft.type,
        onTypeChange = { value -> viewModel.changeTransactionDraft { it.changeType(value) } },
        amount = draft.amount,
        onAmountChange = { value -> viewModel.changeTransactionDraft { it.copy(amount = value) } },
        categoryLabel = "${scope.label} category",
        category = selected,
        categoryOptions = options,
        onCategoryChange = { option ->
            catalog.directoryUri?.let { uri ->
                viewModel.changeTransactionDraft { it.selectCategory(option, mode, uri) }
            }
        },
        categoryEnabled = connected && !differentDirectory,
        categoryError = !differentDirectory && draft.owner != null && selected == null,
        description = draft.description,
        onDescriptionChange = { value -> viewModel.changeTransactionDraft { it.copy(description = value) } },
        date = draft.date,
        onDateChange = { value -> viewModel.changeTransactionDraft { it.copy(date = value) } },
        busy = saving,
        canSave = connected && selected != null && !differentDirectory,
        secondaryAction = "Discard",
        onSecondaryAction = {
            viewModel.changeTransactionDraft { TransactionDraft(type = draft.type) }
            coroutineScope.launch { viewModel.messages.emit("Draft discarded.") }
        },
        primaryAction = "Save",
        onPrimaryAction = {
            val bookedDate = runCatching {
                TransactionUiLogic.bookingDatesFor(draft.type, draft.date, draft.isBnpl).date
            }.getOrNull()
            viewModel.addTransaction(completion(bookedDate))
        },
        notice = when {
            differentDirectory -> "This draft belongs to another synced directory. Discard it before recording here."
            scope != mode -> "This draft stays in ${scope.label}. Discard it to use ${mode.label}."
            !connected -> "Connect the synced finance data directory in Settings before adding transactions."
            else -> null
        },
        expenseFields = {
            ToggleRow(
                "Pay next month",
                draft.isBnpl,
                { value -> viewModel.changeTransactionDraft { it.copy(isBnpl = value) } },
                note = "Keep the original spending date.",
                enabled = !saving,
            )
            if (draft.isBnpl) {
                runCatching { TransactionUiLogic.bookedDateForBnpl(draft.date) }.getOrNull()?.let {
                    Caption("Books on ${transactionDateLabel(it, "MMM d, yyyy")}.")
                }
            }
        },
    )
}

@Composable
fun EditTransactionScreen(viewModel: FinanceViewModel, transaction: FinanceTransaction, onDone: () -> Unit = {}) {
    key(transaction) {
        TransactionEditor(viewModel, transaction, onDone)
    }
}

@Composable
private fun TransactionEditor(viewModel: FinanceViewModel, transaction: FinanceTransaction, onDone: () -> Unit) {
    val syncStatus by viewModel.syncStatus.collectAsState()
    val catalog by viewModel.recordingCatalog.collectAsState()
    val rows by viewModel.transactions.collectAsState()
    val directory = rememberSaveable { mutableStateOf(catalog.directoryUri) }.value
    val canWrite = directory != null && catalog.directoryUri == directory && syncStatus.uri == directory &&
        rows.any { it == transaction } && !transaction.exportId.isNullOrBlank()
    fun stillCurrent() = canWrite && viewModel.recordingCatalog.value.directoryUri == directory &&
        viewModel.syncStatus.value.uri == directory && viewModel.transactions.value.any { it == transaction }

    var type by rememberSaveable { mutableStateOf(transaction.type) }
    var amount by rememberSaveable { mutableStateOf(editAmount(transaction.amount)) }
    var description by rememberSaveable { mutableStateOf(transaction.description) }
    var date by rememberSaveable { mutableStateOf(transaction.date) }
    var behaviorDate by rememberSaveable { mutableStateOf(transaction.behaviorDate.orEmpty()) }
    var fileKey by rememberSaveable { mutableStateOf(transaction.owner?.fileKey) }
    var busy by remember { mutableStateOf(false) }
    var showDelete by rememberSaveable { mutableStateOf(false) }
    val options = catalog.categories.forEntry(type, transaction.scope)
    val selected = options.firstOrNull { it.owner.fileKey == fileKey }
    val completion = rememberTransactionCompletion { bookedDate ->
        if (bookedDate != null) viewModel.transactionListMonthAfterSave = bookedDate.take(7)
        onDone()
    }

    TransactionForm(
        title = "Edit transaction",
        recordingMode = transaction.scope.label,
        synced = canWrite && syncStatus.lastError == null,
        type = type,
        onTypeChange = { value ->
            type = value
            fileKey = if (value == transaction.type) transaction.owner?.fileKey else null
        },
        amount = amount,
        onAmountChange = { amount = it },
        categoryLabel = "${transaction.scope.label} category",
        category = selected,
        categoryOptions = options,
        onCategoryChange = { fileKey = it.owner.fileKey },
        categoryEnabled = canWrite,
        categoryError = fileKey != null && selected == null,
        description = description,
        onDescriptionChange = { description = it },
        date = date,
        onDateChange = { date = it },
        dateLabel = "Booked date",
        busy = busy,
        canSave = canWrite && selected != null,
        secondaryAction = "Cancel",
        onSecondaryAction = onDone,
        primaryAction = "Update",
        onPrimaryAction = {
            if (!busy && selected != null && stillCurrent()) {
                busy = true
                val complete = completion(date)
                viewModel.updateTransaction(
                    transaction = transaction,
                    type = type,
                    amountText = amount,
                    owner = selected.owner,
                    description = description,
                    date = date,
                    behaviorDate = behaviorDate.takeIf {
                        it.isNotBlank() && (type == TransactionType.Expense || type == transaction.type)
                    },
                ) { saved ->
                    busy = false
                    complete(saved)
                }
            }
        },
        notice = when {
            transaction.exportId.isNullOrBlank() -> "This transaction has no JSON id and cannot be changed from Android."
            !canWrite && !busy -> "This transaction is no longer current. Go back and reopen it before making changes."
            else -> null
        },
        expenseFields = {
            DateField("Spending date (optional)", behaviorDate, { behaviorDate = it }, enabled = !busy)
        },
        footer = {
            Box(
                Modifier.fillMaxWidth().heightIn(min = 44.dp)
                    .clickable(enabled = canWrite && !busy, role = Role.Button) { showDelete = true },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "Delete transaction",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.error.copy(alpha = if (canWrite && !busy) 1f else .5f),
                )
            }
        },
    )

    if (showDelete) {
        FinanceDialog("Delete transaction?", { if (!busy) showDelete = false }) {
            Text("${transaction.description.ifBlank { transaction.category }} · ${money(transaction.amount)}")
            DialogActions(
                confirmText = "Delete",
                onDismiss = { if (!busy) showDelete = false },
                onConfirm = {
                    if (!busy && stillCurrent()) {
                        busy = true
                        val complete = completion(null)
                        viewModel.deleteTransaction(transaction) { deleted ->
                            busy = false
                            if (deleted) showDelete = false
                            complete(deleted)
                        }
                    }
                },
                enabled = canWrite && !busy,
            )
        }
    }
}

@Composable
private fun TransactionForm(
    title: String,
    recordingMode: String,
    synced: Boolean,
    type: TransactionType,
    onTypeChange: (TransactionType) -> Unit,
    amount: String,
    onAmountChange: (String) -> Unit,
    categoryLabel: String,
    category: CategoryOption?,
    categoryOptions: List<CategoryOption>,
    onCategoryChange: (CategoryOption) -> Unit,
    categoryEnabled: Boolean,
    categoryError: Boolean,
    description: String,
    onDescriptionChange: (String) -> Unit,
    date: String,
    onDateChange: (String) -> Unit,
    busy: Boolean,
    canSave: Boolean,
    secondaryAction: String,
    onSecondaryAction: () -> Unit,
    primaryAction: String,
    onPrimaryAction: () -> Unit,
    notice: String?,
    expenseFields: @Composable () -> Unit,
    dateLabel: String = "Date",
    footer: @Composable () -> Unit = {},
) {
    val gap = pageGap()
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(pagePadding()),
        verticalArrangement = Arrangement.spacedBy(gap),
    ) {
        PageHeading(title, "Recording mode · $recordingMode") {
            if (synced) Badge("Synced", tone = 1, icon = "Check")
        }
        if (notice != null) Caption(notice)
        Segments(
            labels = listOf("Expense", "Income"),
            selected = type.ordinal,
            onSelect = { if (!busy && type.ordinal != it) onTypeChange(TransactionType.entries[it]) },
            modifier = Modifier.alpha(if (busy) .5f else 1f),
            icons = listOf("ArrowDownRight", "ArrowUpRight"),
        )
        AmountInput(amount, onAmountChange, enabled = !busy)
        Panel {
            Column(verticalArrangement = Arrangement.spacedBy(gap)) {
                OptionDropdown(
                    label = categoryLabel,
                    selected = category?.name.orEmpty(),
                    options = categoryOptions,
                    labelFor = { it.name },
                    onSelected = onCategoryChange,
                    enabled = !busy && categoryEnabled && categoryOptions.isNotEmpty(),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (categoryError) {
                    Text(
                        "Selected category is unavailable. Choose a replacement.",
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                } else if (categoryOptions.isEmpty()) {
                    Caption("No ${type.label.lowercase()} categories available.")
                }
                FinanceField(
                    "Description",
                    description,
                    onDescriptionChange,
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = "What was this for?",
                    enabled = !busy,
                )
                DateField(dateLabel, date, onDateChange, modifier = Modifier.fillMaxWidth(), enabled = !busy)
                if (type == TransactionType.Expense) {
                    HorizontalDivider()
                    expenseFields()
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton(secondaryAction, onSecondaryAction, Modifier.weight(1f), enabled = !busy)
            ActionButton(
                primaryAction,
                onPrimaryAction,
                Modifier.weight(1f),
                icon = "Check",
                primary = true,
                enabled = canSave && !busy && parseAmountText(amount)?.let { it.isFinite() && it > 0 } == true,
            )
        }
        footer()
    }
}

@Composable
private fun AmountInput(amount: String, onAmountChange: (String) -> Unit, enabled: Boolean) {
    var focused by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val valid = parseAmountText(amount)?.let { it.isFinite() && it > 0 } == true
    val invalid = enabled && amount.isNotBlank() && !focused && !valid
    val style = MaterialTheme.typography.headlineLarge.copy(
        fontSize = 41.sp,
        lineHeight = 48.sp,
        letterSpacing = (-2).sp,
        fontWeight = FontWeight.SemiBold,
        color = colors.onSurface,
        textAlign = TextAlign.Center,
    )
    Column(
        Modifier.fillMaxWidth().padding(vertical = 11.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        MetricLabel("Amount (€)")
        BasicTextField(
            value = amount,
            onValueChange = onAmountChange,
            modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }
                .semantics { contentDescription = "Amount in euros" },
            enabled = enabled,
            textStyle = style,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
            cursorBrush = SolidColor(colors.primary),
            decorationBox = { input ->
                Box(
                    Modifier.fillMaxWidth().heightIn(min = 79.dp)
                        .border(
                            1.dp,
                            if (focused) colors.primary else if (invalid) colors.error else colors.outline,
                            RoundedCornerShape(11.dp),
                        )
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (amount.isEmpty()) Text("0,00", style = style, color = colors.onSurfaceVariant)
                    input()
                }
            },
        )
        if (invalid) {
            Text("Enter an amount above zero.", style = MaterialTheme.typography.bodySmall, color = colors.error)
        }
    }
}

private fun editAmount(amount: Double): String =
    if (amount.isFinite()) {
        val decimal = amount.toBigDecimal()
        if (decimal.scale() > 2) decimal.toPlainString() else decimal.setScale(2).toPlainString().replace('.', ',')
    } else {
        amount.toString()
    }

@Composable
private fun rememberTransactionCompletion(onDone: (String?) -> Unit): (String?) -> (Boolean) -> Unit {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val latestOnDone by rememberUpdatedState(onDone)
    var generation by remember(lifecycle) { mutableIntStateOf(0) }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) generation++
        }
        lifecycle.addObserver(observer)
        onDispose {
            generation++
            lifecycle.removeObserver(observer)
        }
    }
    return { date ->
        val startedIn = generation
        val complete: (Boolean) -> Unit = { success ->
            if (success && startedIn == generation && lifecycle.currentState == Lifecycle.State.RESUMED) {
                latestOnDone(date)
            }
        }
        complete
    }
}
