package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import com.peterle95.financetracker.domain.formatAmountField
import com.peterle95.financetracker.domain.parseAmountText
import com.peterle95.financetracker.domain.todayIsoDate
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DateField
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.IconTile
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.util.UUID
import kotlin.math.abs

@Composable
fun LoanEditorScreen(viewModel: FinanceViewModel, loanKey: String, onDone: () -> Unit) {
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val creating = loanKey.isEmpty()
    val loan = if (creating) null else settings.loans.firstOrNull { it.key == loanKey || it.id == loanKey }
    val done by rememberUpdatedState(onDone)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val focusManager = LocalFocusManager.current
    val editorId = rememberSaveable(loanKey) { UUID.randomUUID().toString() }
    var borrower by rememberSaveable(loanKey) { mutableStateOf(loan?.borrower.orEmpty()) }
    var amount by rememberSaveable(loanKey) { mutableStateOf(loan?.let { formatAmountField(it.amount) }.orEmpty()) }
    var date by rememberSaveable(loanKey) { mutableStateOf(loan?.date?.ifBlank { todayIsoDate() } ?: todayIsoDate()) }
    var description by rememberSaveable(loanKey) { mutableStateOf(loan?.description.orEmpty()) }
    var notes by rememberSaveable(loanKey) { mutableStateOf(loan?.notes.orEmpty()) }
    var error by rememberSaveable(loanKey) { mutableStateOf<String?>(null) }
    var confirmAmount by rememberSaveable(loanKey) { mutableStateOf(false) }
    val saveState = viewModel.loanSave
    val completed = saveState != null && saveState.editorId == editorId && !saveState.inProgress
    val saving = saveState?.inProgress == true || completed

    LaunchedEffect(editorId, completed, lifecycle) {
        if (completed) {
            lifecycle.withResumed {
                if (viewModel.consumeLoanSave(editorId)) done()
            }
        }
    }

    fun persist() {
        if (saving || (!creating && loan == null)) return
        confirmAmount = false
        viewModel.saveLoan(editorId, loan?.key, borrower, amount, description, date, notes)
    }

    fun save() {
        if (saving) return
        val parsed = parseAmountText(amount)
        error = when {
            borrower.isBlank() -> "Borrower cannot be empty."
            parsed == null || !parsed.isFinite() -> "Amount must be a number."
            parsed == 0.0 -> "Amount cannot be zero."
            runCatching { LocalDate.parse(date) }.isFailure -> "Enter a loan date."
            else -> null
        }
        if (error != null || parsed == null) return
        focusManager.clearFocus()
        if (loan != null && abs(parsed - loan.amount) > 0.000001) {
            confirmAmount = true
        } else {
            persist()
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(pagePadding()),
        verticalArrangement = Arrangement.spacedBy(pageGap()),
    ) {
        PageHeading(if (creating) "Add loan" else "Modify loan", "Budget · Money lent")
        if (loan == null && !creating) {
            Panel { Caption("Loan not found.") }
            ActionButton("Cancel", onDone, Modifier.fillMaxWidth(), enabled = !saving)
            return@Column
        }
        if (loan != null) {
            Panel {
                BudgetEntry(
                    title = loan.borrower.ifBlank { "Unnamed" },
                    subtitle = listOf(
                        if (loan.amount < 0) "Borrowed" else "Lent",
                        budgetShortDate(loan.date),
                    ).filter { it.isNotBlank() }.joinToString(" · "),
                    amount = loan.amount,
                    modifier = Modifier.padding(vertical = 6.dp),
                    leading = { IconTile("HandCoins") },
                )
            }
        }
        Panel {
            Column(verticalArrangement = Arrangement.spacedBy(pageGap())) {
                FinanceField(
                    "Borrower", borrower, {
                        if (it.length <= 60 || it.length < borrower.length) {
                            borrower = it
                            error = null
                        }
                    },
                    enabled = !saving,
                )
                SignedAmountField("Amount (€)", amount, { amount = it; error = null }, enabled = !saving)
                Caption("Use a negative amount for money you borrowed.")
                DateField("Date", date, { date = it; error = null }, enabled = !saving)
                FinanceField("Description", description, { description = it }, enabled = !saving)
                FinanceField("Notes", notes, { notes = it }, placeholder = "Optional", enabled = !saving, singleLine = false)
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton("Cancel", onDone, Modifier.weight(1f), enabled = !saving)
            ActionButton("Done", ::save, Modifier.weight(1f), icon = "Check", primary = true, enabled = !saving)
        }
    }
    if (confirmAmount && loan != null) {
        val newAmount = parseAmountText(amount) ?: loan.amount
        val difference = newAmount - loan.amount
        val dismiss = { confirmAmount = false }
        FinanceDialog("Confirm amount change", dismiss) {
            Column {
                Caption("From ${money(loan.amount)} to ${money(newAmount)}")
                Caption("Difference: ${if (difference >= 0) "+" else "−"}${money(abs(difference))}")
            }
            DialogActions("Confirm and save", dismiss, ::persist)
        }
    }
}
