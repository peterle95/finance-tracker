package com.peterle95.financetracker.ui.screens

import android.content.Intent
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.domain.AssetBalances
import com.peterle95.financetracker.domain.BudgetMath
import com.peterle95.financetracker.domain.BudgetReport
import com.peterle95.financetracker.domain.Loan
import com.peterle95.financetracker.domain.formatAmountField
import com.peterle95.financetracker.domain.parseAmountText
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.ChartKeys
import com.peterle95.financetracker.ui.components.DateField
import com.peterle95.financetracker.ui.components.DetailsCard
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.Glyph
import com.peterle95.financetracker.ui.components.HeroAmount
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.ProgressTrack
import com.peterle95.financetracker.ui.components.SectionHeading
import com.peterle95.financetracker.ui.components.ToggleRow
import com.peterle95.financetracker.ui.components.TrendChart
import com.peterle95.financetracker.ui.components.ValueRow
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun BudgetScreen(viewModel: FinanceViewModel, onModifyLoan: (String) -> Unit = {}) {
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val transactions by viewModel.transactions.collectAsState()
    val context = LocalContext.current
    var monthText by rememberSaveable { mutableStateOf(YearMonth.now().toString()) }
    val month = YearMonth.parse(monthText)
    val defaultCarryover = settings.defaultBehaviors.includeNegativeCarryover
    var carryoverOverride by rememberSaveable { mutableStateOf<Boolean?>(null) }
    val includeCarryover = carryoverOverride ?: defaultCarryover
    val today = LocalDate.now()
    val report = remember(settings, transactions, monthText, includeCarryover, today) {
        BudgetMath.generateDailyBudgetReport(
            settings = settings,
            transactions = transactions,
            month = monthText,
            includeNegativeCarryover = includeCarryover,
            carryoverMonths = settings.defaultRanges.carryoverMonths,
            today = today,
        )
    }
    val spent = report.days.sumOf { it.spent }
    val spendingLimit = report.remainingFlexibleBudget + spent
    val planRows = listOf(
        "Base income" to report.baseMonthlyIncome,
        "Flexible income" to report.flexibleIncomeThisMonth,
        "Fixed costs" to (0.0 - report.fixedCosts),
        "Daily savings × ${month.lengthOfMonth()}" to (0.0 - report.monthlySavingsGoal),
    ) + (if (includeCarryover) listOf("Prior balance" to report.carryoverAmount) else emptyList()) +
        ("Flexible budget" to (report.netMonthlyFlexibleBudget + report.flexibleIncomeThisMonth))
    val income = remember(settings, monthText) {
        BudgetMath.activeMonthlyIncomeSources(settings, monthText).map {
            RecurringEntry(it.key, it.description, it.amount, it.startDate, it.endDate.orEmpty())
        }
    }
    val costs = remember(settings, monthText) {
        BudgetMath.activeFixedCosts(settings, monthText).map {
            RecurringEntry(it.key, it.description, it.amount, it.startDate, it.endDate.orEmpty())
        }
    }
    var showSavings by rememberSaveable { mutableStateOf(false) }
    var showBalances by rememberSaveable { mutableStateOf(false) }
    var showReport by rememberSaveable { mutableStateOf(false) }
    var returningLoanKey by rememberSaveable { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = pagePadding(),
        verticalArrangement = Arrangement.spacedBy(pageGap()),
    ) {
        item("heading") {
            PageHeading("Budget") {
                MonthControl(
                    report.monthLabel,
                    onPrevious = { monthText = month.minusMonths(1).toString() },
                    onNext = { monthText = month.plusMonths(1).toString() },
                )
            }
        }
        item("overview") {
            BudgetOverview(report, spent, spendingLimit)
        }
        item("depletion") {
            Panel {
                SectionHeading("Budget depletion") { Badge(report.monthLabel) }
                if (report.days.isEmpty()) {
                    Caption("No daily data for this month yet.", Modifier.padding(top = 12.dp))
                } else {
                    val labels = report.days.map { it.date.takeLast(2).trimStart('0') }
                    TrendChart(
                        labels = labels,
                        series = listOf(
                            report.days.map { it.cumulativeFlexibleBalance },
                            report.days.indices.map { spendingLimit * (1.0 - (it + 1.0) / month.lengthOfMonth()) },
                        ),
                        description = "Remaining flexible budget by day",
                    )
                    ChartKeys(listOf("Balance", "Daily target"))
                }
            }
        }
        item("plan") {
            Panel {
                SectionHeading("Monthly plan") {
                    Row(
                        modifier = Modifier.heightIn(min = 28.dp).clickable(role = Role.Button, onClick = { showSavings = true }),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Glyph("Pencil", size = 17.dp)
                        Text(
                            "Savings",
                            style = MaterialTheme.typography.bodySmall,
                            fontSize = 13.44.sp,
                            fontWeight = FontWeight(570),
                        )
                    }
                }
                PlanRows(planRows)
                ToggleRow("Include prior balances", includeCarryover, { carryoverOverride = it })
            }
        }
        item("daily-report") {
            DetailsCard("Daily budget report", "FileText") {
                ActionButton("Share report", { showReport = true }, Modifier.fillMaxWidth(), icon = "Upload")
                DailyReportRows(report)
            }
        }
        item("balances") {
            DetailsCard("Account balances", "WalletCards") {
                Column {
                    balanceRows(settings.balances).forEachIndexed { index, (label, amount) ->
                        ValueRow(label, money(amount), divider = index > 0)
                    }
                    ValueRow("Money lent", money(settings.balances.moneyLent), divider = true)
                    ActionButton("Edit balances", { showBalances = true }, Modifier.fillMaxWidth(), icon = "Pencil")
                }
            }
        }
        item("loans") {
            LendingPanel(
                loans = settings.loans,
                total = settings.balances.moneyLent,
                onModifyLoan = onModifyLoan,
                onReturn = { returningLoanKey = it },
            )
        }
        item("income") {
            RecurringSection(income, month, isIncome = true, viewModel = viewModel)
        }
        item("costs") {
            RecurringSection(costs, month, isIncome = false, viewModel = viewModel)
        }
    }

    if (showSavings) {
        SavingsDialog(settings.dailySavingsGoal, onDismiss = { showSavings = false }, onSave = viewModel::setDailySavingsGoal)
    }
    if (showBalances) {
        BalancesDialog(settings.balances, onDismiss = { showBalances = false }, onSave = viewModel::updateBalances)
    }
    if (showReport) {
        FinanceDialog("Budget · ${report.monthLabel}", { showReport = false }) {
            Column { PlanRows(planRows) }
            DailyReportRows(report)
            ActionButton(
                "Share report",
                {
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, "Budget report ${report.month}")
                        putExtra(Intent.EXTRA_TEXT, report.textReport)
                    }
                    context.startActivity(Intent.createChooser(intent, "Share budget report"))
                },
                Modifier.fillMaxWidth(),
                icon = "Upload",
                primary = true,
            )
        }
    }
    settings.loans.firstOrNull { it.key == returningLoanKey }?.let { loan ->
        val dismiss = { returningLoanKey = null }
        FinanceDialog("Mark as returned?", dismiss) {
            Caption("${loan.borrower} · ${money(loan.amount)}")
            DialogActions("Returned", dismiss, {
                viewModel.returnLoan(loan.key)
                dismiss()
            })
        }
    }
}

@Composable
private fun MonthControl(label: String, onPrevious: () -> Unit, onNext: () -> Unit) {
    Row(
        modifier = Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(13.dp)),
        horizontalArrangement = Arrangement.spacedBy(1.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        MonthArrow("ChevronLeft", "Previous month", onPrevious)
        Text(label, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
        MonthArrow("ChevronRight", "Next month", onNext)
    }
}

@Composable
private fun MonthArrow(icon: String, label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(40.dp, 46.dp)
            .semantics { contentDescription = label }
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Glyph(icon, size = 19.dp, tint = MaterialTheme.colorScheme.secondary)
    }
}

@Composable
private fun BudgetOverview(report: BudgetReport, spent: Double, spendingLimit: Double) {
    val fraction = (spent / spendingLimit).takeIf { it.isFinite() } ?: 0.0
    Panel {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MetricLabel("Flexible balance")
            Badge("${(fraction * 100).roundToInt()}% spent", tone = if (report.remainingFlexibleBudget < 0) -1 else 1)
        }
        HeroAmount(money(report.remainingFlexibleBudget))
        ProgressTrack(fraction.toFloat().coerceIn(0f, 1f))
        Caption("${money(spent)} of ${money(spendingLimit)} spent")
        HorizontalDivider(Modifier.padding(top = 15.dp), color = MaterialTheme.colorScheme.outlineVariant)
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Daily budget", style = MaterialTheme.typography.titleMedium)
                Caption(
                    when (report.remainingDays) {
                        0 -> "Month ended"
                        1 -> "1 day left"
                        else -> "${report.remainingDays} days left"
                    },
                )
            }
            Text(
                if (report.remainingDays == 0) "—" else money(report.adjustedDailyTarget),
                style = MaterialTheme.typography.titleLarge,
            )
        }
    }
}

@Composable
private fun PlanRows(rows: List<Pair<String, Double>>) {
    rows.forEachIndexed { index, (label, amount) ->
        val prefix = if (label == "Prior balance" && amount > 0) "+" else ""
        ValueRow(label, prefix + money(amount), divider = index > 0)
    }
}

@Composable
private fun DailyReportRows(report: BudgetReport) {
    Column {
        report.days.forEachIndexed { index, day ->
            if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            BudgetEntry(
                title = budgetShortDate(day.date, includeYear = false),
                subtitle = "${money(day.spent)} spent",
                amount = day.cumulativeFlexibleBalance,
                modifier = Modifier.heightIn(min = 44.dp).padding(vertical = 8.dp),
            )
        }
        if (report.days.isEmpty()) Caption("No daily data for this month yet.")
    }
}

@Composable
private fun LendingPanel(loans: List<Loan>, total: Double, onModifyLoan: (String) -> Unit, onReturn: (String) -> Unit) {
    Panel {
        SectionHeading("Money lent") {
            ActionButton("Add loan", { onModifyLoan("") }, icon = "Plus")
        }
        ValueRow("Total lent / owed", money(total))
        Caption("Negative amounts are money you owe.")
        if (loans.isEmpty()) Caption("No active loans.", Modifier.padding(top = 10.dp))
        loans.forEach { loan ->
            BudgetEntry(
                title = loan.borrower.ifBlank { "Unnamed" },
                subtitle = listOf(loan.description, budgetShortDate(loan.date)).filter { it.isNotBlank() }.joinToString(" · "),
                amount = loan.amount,
                modifier = Modifier.heightIn(min = 54.dp).padding(vertical = 12.dp),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ActionButton("Modify", { onModifyLoan(loan.key) }, Modifier.weight(1f), icon = "Pencil")
                ActionButton("Returned", { onReturn(loan.key) }, Modifier.weight(1f), icon = "Check")
            }
        }
    }
}

@Composable
internal fun BudgetEntry(
    title: String,
    subtitle: String,
    amount: Double,
    modifier: Modifier = Modifier,
    leading: @Composable () -> Unit = {},
    trailing: @Composable () -> Unit = {},
) {
    Row(modifier.fillMaxWidth(), Arrangement.spacedBy(11.dp), Alignment.CenterVertically) {
        leading()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            if (subtitle.isNotBlank()) Caption(subtitle)
        }
        Text(money(amount), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
        trailing()
    }
}

private val shortBudgetDate = DateTimeFormatter.ofPattern("MMM d", Locale.US)
private val fullBudgetDate = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

internal fun budgetShortDate(value: String, includeYear: Boolean = true): String =
    runCatching { LocalDate.parse(value) }.getOrNull()?.let { date ->
        date.format(if (includeYear && date.year != LocalDate.now().year) fullBudgetDate else shortBudgetDate)
    } ?: value

private fun balanceRows(balances: AssetBalances): List<Pair<String, Double>> = listOf(
    "Bank" to balances.bankAccount,
    "Wallet" to balances.wallet,
    "Savings" to balances.savings,
    "Investments" to balances.investments,
)

@Composable
private fun BalancesDialog(
    balances: AssetBalances,
    onDismiss: () -> Unit,
    onSave: (AssetBalances, AssetBalances) -> Unit,
) {
    val rows = balanceRows(balances)
    val baseline = rememberSaveable { rows.map { it.second }.toDoubleArray() }
    val initialValues = baseline.map(::formatAmountField)
    val stale = rows.indices.any { rows[it].second != baseline[it] }
    var values by rememberSaveable { mutableStateOf(initialValues.toTypedArray()) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    FinanceDialog("Account balances", onDismiss) {
        rows.forEachIndexed { index, (label, _) ->
            SignedAmountField("$label (€)", values[index], { value ->
                values = values.copyOf().apply { this[index] = value }
                error = null
            }, enabled = !stale)
        }
        val message = if (stale) "Balances changed. Reopen the editor to see current values." else error
        message?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        DialogActions("Save", onDismiss, {
            val parsed = values.map(::parseAmountText)
            val invalidIndex = parsed.indexOfFirst { it?.isFinite() != true }
            if (invalidIndex >= 0) {
                error = "${rows[invalidIndex].first} balance must be a number."
            } else if (!stale) {
                val updated = DoubleArray(baseline.size) { index ->
                    val value = requireNotNull(parsed[index])
                    if (value == parseAmountText(initialValues[index])) baseline[index] else value
                }
                onSave(accountBalances(baseline), accountBalances(updated))
                onDismiss()
            }
        }, enabled = !stale)
    }
}

private fun accountBalances(values: DoubleArray) = AssetBalances(
    bankAccount = values[0],
    wallet = values[1],
    savings = values[2],
    investments = values[3],
)

@Composable
private fun SavingsDialog(value: Double, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var amount by rememberSaveable { mutableStateOf(formatAmountField(value)) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    FinanceDialog("Daily savings goal", onDismiss) {
        FinanceField("Amount per day (€)", amount, { amount = it; error = null }, placeholder = "0.00", keyboardType = KeyboardType.Decimal)
        error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        DialogActions("Save", onDismiss, {
            val parsed = parseAmountText(amount)
            if (parsed == null || !parsed.isFinite() || parsed < 0) {
                error = "Enter an amount of zero or more."
            } else {
                onSave(amount)
                onDismiss()
            }
        })
    }
}

@Composable
internal fun SignedAmountField(label: String, value: String, onChange: (String) -> Unit, enabled: Boolean = true) {
    FinanceField(label, value, onChange, placeholder = "0.00", keyboardType = KeyboardType.Ascii, enabled = enabled)
}

private data class RecurringEntry(val key: String, val name: String, val amount: Double, val start: String, val end: String)

@Composable
private fun RecurringSection(entries: List<RecurringEntry>, month: YearMonth, isIncome: Boolean, viewModel: FinanceViewModel) {
    val label = if (isIncome) "income source" else "fixed cost"
    var editingKey by rememberSaveable { mutableStateOf<String?>(null) }
    var adding by rememberSaveable { mutableStateOf(false) }
    DetailsCard(if (isIncome) "Income sources" else "Fixed costs", if (isIncome) "Briefcase" else "ReceiptText") {
        if (entries.isNotEmpty()) {
            Column {
                entries.forEachIndexed { index, entry ->
                    if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    BudgetEntry(
                        title = entry.name,
                        subtitle = "Since ${budgetShortDate(entry.start)}",
                        amount = entry.amount,
                        modifier = Modifier
                            .clickable(role = Role.Button) { editingKey = entry.key }
                            .heightIn(min = 54.dp)
                            .padding(vertical = 12.dp),
                        trailing = { Glyph("Pencil") },
                    )
                }
            }
        }
        ActionButton("Add $label", { adding = true }, Modifier.fillMaxWidth(), icon = "Plus")
    }
    val edited = entries.firstOrNull { it.key == editingKey }
    if (adding || edited != null) {
        RecurringEditor(
            label = label,
            entry = edited,
            month = month,
            onDismiss = { adding = false; editingKey = null },
            onSave = { amount, name, start, end ->
                if (isIncome) {
                    if (edited == null) viewModel.addIncomeSource(amount, name, start, end)
                    else viewModel.updateIncomeSource(edited.key, amount, name, start, end)
                } else {
                    if (edited == null) viewModel.addFixedCost(amount, name, start, end)
                    else viewModel.updateFixedCost(edited.key, amount, name, start, end)
                }
            },
            onArchive = { key, end ->
                if (isIncome) viewModel.archiveIncomeSource(key, end) else viewModel.archiveFixedCost(key, end)
            },
            onDelete = { key ->
                if (isIncome) viewModel.deleteIncomeSource(key) else viewModel.deleteFixedCost(key)
            },
        )
    }
}

@Composable
private fun RecurringEditor(
    label: String,
    entry: RecurringEntry?,
    month: YearMonth,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String) -> Unit,
    onArchive: (String, String) -> Unit,
    onDelete: (String) -> Unit,
) {
    var name by rememberSaveable(entry?.key) { mutableStateOf(entry?.name.orEmpty()) }
    var amount by rememberSaveable(entry?.key) { mutableStateOf(entry?.let { formatAmountField(it.amount) }.orEmpty()) }
    var start by rememberSaveable(entry?.key) { mutableStateOf(entry?.start ?: month.atDay(1).toString()) }
    var end by rememberSaveable(entry?.key) { mutableStateOf(entry?.end.orEmpty()) }
    var error by rememberSaveable(entry?.key) { mutableStateOf<String?>(null) }
    var confirmDelete by rememberSaveable(entry?.key) { mutableStateOf(false) }
    var archiveDate by rememberSaveable(entry?.key) { mutableStateOf<String?>(null) }
    val confirmedEnd = archiveDate
    if (confirmDelete && entry != null) {
        val back = { confirmDelete = false }
        FinanceDialog("Delete $label?", back) {
            Caption(entry.name)
            DialogActions("Delete", back, { onDelete(entry.key); onDismiss() })
        }
    } else if (confirmedEnd != null && entry != null) {
        val back = { archiveDate = null }
        FinanceDialog("Archive $label?", back) {
            Caption(entry.name)
            Caption(
                "Last active day: ${LocalDate.parse(confirmedEnd).format(fullBudgetDate)}. " +
                    "This $label will no longer count in later months, even when viewing past budgets.",
            )
            DialogActions("Archive", back, { onArchive(entry.key, confirmedEnd); onDismiss() })
        }
    } else {
        FinanceDialog(if (entry == null) "Add $label" else "Edit $label", onDismiss) {
            FinanceField("Name", name, { name = it; error = null })
            FinanceField("Amount (€)", amount, { amount = it; error = null }, placeholder = "0.00", keyboardType = KeyboardType.Decimal)
            DateField("Start", start, { start = it; error = null })
            DateField("End (optional)", end, { end = it; error = null })
            if (entry != null) {
                val monthEnd = month.atEndOfMonth()
                val existingEnd = runCatching { LocalDate.parse(entry.end) }.getOrNull()
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ActionButton(
                        "Archive",
                        { archiveDate = monthEnd.toString() },
                        Modifier.weight(1f),
                        icon = "Archive",
                        enabled = existingEnd == null || existingEnd > monthEnd,
                    )
                    ActionButton("Delete", { confirmDelete = true }, Modifier.weight(1f), icon = "Trash2", destructive = true)
                }
            }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            DialogActions("Save", onDismiss, {
                val parsed = parseAmountText(amount)
                val startDate = runCatching { LocalDate.parse(start) }.getOrNull()
                val endDate = runCatching { LocalDate.parse(end) }.getOrNull()
                error = when {
                    name.isBlank() -> "Enter a name."
                    parsed == null || !parsed.isFinite() -> "Amount must be a number."
                    parsed < 0.01 && amount != entry?.let { formatAmountField(it.amount) } -> "Amount must be at least 0.01 €."
                    startDate == null -> "Enter a start date."
                    end.isNotBlank() && endDate == null -> "Enter a valid end date."
                    endDate != null && endDate < startDate -> "End date cannot be before start date."
                    else -> null
                }
                if (error == null) {
                    onSave(amount, name, start, end)
                    onDismiss()
                }
            })
        }
    }
}
