package com.peterle95.financetracker.ui.screens

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.AssetSnapshot
import com.peterle95.financetracker.domain.NetWorthChange
import com.peterle95.financetracker.domain.NetWorthMath
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.ChartKeys
import com.peterle95.financetracker.ui.components.DateField
import com.peterle95.financetracker.ui.components.DetailsCard
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.DonutChart
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.GlyphButton
import com.peterle95.financetracker.ui.components.HeroAmount
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.SectionHeading
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.TextAction
import com.peterle95.financetracker.ui.components.TrendChart
import com.peterle95.financetracker.ui.components.ValueRow
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val chartNames = listOf("Net worth", "Allocation", "Breakdown")
private val accountNames = listOf("Bank", "Wallet", "Savings", "Investments", "Money lent")
private val shortMonth = DateTimeFormatter.ofPattern("MMM", Locale.US)
private val datedMonth = DateTimeFormatter.ofPattern("MMM yyyy", Locale.US)
private val snapshotDateLabel = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)
private val snapshotDatePattern = Regex("\\d{4}-\\d{2}-\\d{2}")

@Composable
fun NetWorthScreen(viewModel: FinanceViewModel, onBudget: () -> Unit = {}) {
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val today = LocalDate.now()
    val summary = remember(settings, today) { NetWorthMath.buildSummary(settings, today) }
    val defaultHistory = settings.defaultNetWorthPeriod ?: 12
    val defaultBreakdown = settings.defaultNetWorthBreakdownPeriod ?: 12
    var chart by rememberSaveable { mutableIntStateOf(0) }
    var historyPeriod by rememberSaveable(defaultHistory) { mutableIntStateOf(defaultHistory) }
    var breakdownPeriod by rememberSaveable(defaultBreakdown) { mutableIntStateOf(defaultBreakdown) }
    var showSnapshot by rememberSaveable { mutableStateOf(false) }
    var showReport by rememberSaveable { mutableStateOf(false) }
    var deleteDate by rememberSaveable { mutableStateOf<String?>(null) }
    val snapshots = remember(summary.snapshots) { summary.snapshots.sortedBy { it.date } }
    val selectedPeriod = if (chart == 2) breakdownPeriod else historyPeriod
    val shownSnapshots = if (selectedPeriod == 0) snapshots else snapshots.takeLast(selectedPeriod)
    val periods = if ((if (chart == 2) defaultBreakdown else defaultHistory) == 24 || selectedPeriod == 24) {
        listOf(3, 6, 12, 24, 0)
    } else {
        listOf(3, 6, 12, 0)
    }
    val prior = snapshots.lastOrNull { it.date < today.withDayOfMonth(1).toString() }
    val balances = with(summary.balances) {
        accountNames.zip(listOf(bankAccount, wallet, savings, investments, moneyLent))
    }
    val orderedBalances = if (chart == 1) balances.sortedByDescending { it.second } else balances

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = pagePadding(),
        verticalArrangement = Arrangement.spacedBy(pageGap()),
    ) {
        item {
            PageHeading("Net worth") {
                ActionButton("Snapshot", onClick = { showSnapshot = true }, icon = "Camera", primary = true)
            }
        }
        item {
            Panel {
                NetWorthIntro(summary.currentNetWorth, prior, today)
                Segments(chartNames, chart, { chart = it }, Modifier.padding(top = 17.dp))
                when {
                    chart == 1 -> DonutChart(orderedBalances)
                    shownSnapshots.size < 2 ->
                        Caption("Record two snapshots to see a trend.", Modifier.padding(top = 17.dp))
                    else -> WorthTrend(shownSnapshots, breakdown = chart == 2)
                }
                if (chart != 1) {
                    Segments(
                        labels = periods.map { if (it == 0) "All" else "${it}M" },
                        selected = periods.indexOf(selectedPeriod),
                        onSelect = { if (chart == 2) breakdownPeriod = periods[it] else historyPeriod = periods[it] },
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }
        }
        item {
            Panel {
                SectionHeading("Account balances") {
                    TextAction("Budget", onBudget, "ChevronRight")
                }
                BalanceRows(orderedBalances)
            }
        }
        item {
            DetailsCard("Changes over time", "ChartLine") {
                ChangeRows(summary.changes)
            }
        }
        item {
            ActionButton("Net worth report", onClick = { showReport = true }, icon = "FileText")
        }
        item {
            Panel {
                SectionHeading("Snapshot history") { Badge("${shownSnapshots.size} records") }
                if (shownSnapshots.isEmpty()) {
                    Caption("No snapshots recorded yet.", Modifier.padding(top = 8.dp))
                } else {
                    shownSnapshots.asReversed().forEachIndexed { index, snapshot ->
                        if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        SnapshotRow(snapshot, onDelete = { deleteDate = snapshot.date })
                    }
                }
            }
        }
    }

    if (showSnapshot) {
        SnapshotDialog(
            netWorth = summary.currentNetWorth,
            today = today.toString(),
            onDismiss = { showSnapshot = false },
            onRecord = { date, note ->
                viewModel.recordAssetSnapshot(date, note)
                showSnapshot = false
            },
        )
    }
    deleteDate?.let { date ->
        val dismiss = { deleteDate = null }
        FinanceDialog("Delete snapshot?", dismiss) {
            Caption(snapshotLabel(date))
            DialogActions("Delete", dismiss, {
                viewModel.deleteAssetSnapshot(date)
                dismiss()
            })
        }
    }
    if (showReport) {
        WealthReport("Net worth report", { showReport = false }, { summary.reportText }) {
            Column {
                NetWorthIntro(summary.currentNetWorth, prior, today)
                Column(Modifier.padding(top = 8.dp)) {
                    BalanceRows(balances)
                    ChangeRows(summary.changes, firstDivider = true)
                }
            }
        }
    }
}

@Composable
private fun NetWorthIntro(netWorth: Double, prior: AssetSnapshot?, today: LocalDate) {
    MetricLabel("Current net worth")
    HeroAmount(money(netWorth))
    val date = prior?.date?.let(::parseSnapshotDate)
    if (prior != null && date != null) {
        val label = date.format(if (today.minusMonths(11).isAfter(date)) datedMonth else shortMonth)
        BalanceDelta(netWorth - prior.netWorth, "since $label")
    }
}

@Composable
private fun WorthTrend(snapshots: List<AssetSnapshot>, breakdown: Boolean) {
    val showYear = (parseSnapshotDate(snapshots.first().date)?.plusYears(1)
        ?.let { firstAnniversary -> parseSnapshotDate(snapshots.last().date)?.isAfter(firstAnniversary) }) == true
    val formatter = if (showYear) DateTimeFormatter.ofPattern("MMM yy", Locale.US) else shortMonth
    val labels = snapshots.map { parseSnapshotDate(it.date)?.format(formatter) ?: it.date }
    if (breakdown) {
        TrendChart(
            labels,
            listOf(
                snapshots.map { it.bankBalance },
                snapshots.map { it.walletBalance },
                snapshots.map { it.savingsBalance },
                snapshots.map { it.investmentBalance },
                snapshots.map { it.moneyLentBalance },
            ),
            "Assets by account",
        )
        ChartKeys(accountNames)
    } else {
        TrendChart(labels, listOf(snapshots.map { it.netWorth }), "Assets over time")
    }
}

@Composable
private fun BalanceRows(balances: List<Pair<String, Double>>) {
    balances.forEachIndexed { index, (name, value) ->
        ValueRow(name, money(value), divider = index > 0)
    }
}

@Composable
private fun ChangeRows(changes: Map<Int, NetWorthChange?>, firstDivider: Boolean = false) {
    Column {
        listOf(1, 3, 6, 12).forEachIndexed { index, months ->
            val value = changes[months]?.let { "${signedWealthMoney(it.change)} · ${Math.round(it.changePercent)}%" }
            ValueRow("${months}M change", value ?: "No data", divider = firstDivider || index > 0)
        }
    }
}

@Composable
private fun SnapshotRow(snapshot: AssetSnapshot, onDelete: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp).padding(vertical = 5.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(snapshotLabel(snapshot.date), style = MaterialTheme.typography.bodyMedium)
            Caption(snapshot.note.ifBlank { "Asset snapshot" })
        }
        Text(money(snapshot.netWorth), style = MaterialTheme.typography.titleMedium)
        GlyphButton("Trash2", "Delete snapshot from ${snapshotLabel(snapshot.date)}", onDelete)
    }
}

@Composable
private fun SnapshotDialog(
    netWorth: Double,
    today: String,
    onDismiss: () -> Unit,
    onRecord: (String, String) -> Unit,
) {
    var date by rememberSaveable { mutableStateOf(today) }
    var note by rememberSaveable { mutableStateOf("") }
    val validDate = date.matches(snapshotDatePattern) && parseSnapshotDate(date) != null
    FinanceDialog("Record snapshot", onDismiss) {
        ValueRow("Current net worth", money(netWorth))
        DateField("Date", date, { date = it })
        FinanceField("Note", note, { note = it }, placeholder = "Optional")
        Caption("A snapshot on the same day replaces the previous one.")
        DialogActions("Record", onDismiss, { onRecord(date, note) }, enabled = validDate)
    }
}

@Composable
internal fun BalanceDelta(value: Double, note: String) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Badge(signedWealthMoney(value), if (value < 0) -1 else 1, if (value < 0) "TrendingDown" else "TrendingUp")
        Caption(note)
    }
}

@Composable
internal fun WealthReport(
    title: String,
    onDismiss: () -> Unit,
    reportText: () -> String,
    content: @Composable ColumnScope.() -> Unit,
) {
    val context = LocalContext.current
    FinanceDialog(title, onDismiss) {
        content()
        ActionButton(
            "Share report",
            onClick = {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, title)
                    putExtra(Intent.EXTRA_TEXT, reportText())
                }
                context.startActivity(Intent.createChooser(intent, "Share report"))
            },
            modifier = Modifier.fillMaxWidth(),
            icon = "Upload",
            primary = true,
        )
    }
}

internal fun signedWealthMoney(value: Double): String = (if (value > 0) "+" else "") + money(value)

internal fun parseSnapshotDate(date: String): LocalDate? = runCatching { LocalDate.parse(date) }.getOrNull()

private fun snapshotLabel(date: String): String = parseSnapshotDate(date)?.format(snapshotDateLabel) ?: date
