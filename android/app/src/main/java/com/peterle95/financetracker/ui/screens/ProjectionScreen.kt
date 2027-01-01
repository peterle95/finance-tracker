package com.peterle95.financetracker.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.KeyboardType
import com.peterle95.financetracker.domain.ProjectionMode
import com.peterle95.financetracker.domain.ProjectionResult
import com.peterle95.financetracker.domain.ProjectionService
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DetailsCard
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.HeroAmount
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.SectionHeading
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.TrendChart
import com.peterle95.financetracker.ui.components.ValueRow
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.launch

private val projectionModes = listOf("Target savings", "Net worth trend")
private val monthHeading = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.US)
private val axisMonth = DateTimeFormatter.ofPattern("MMM", Locale.US)
private val axisMonthWithYear = DateTimeFormatter.ofPattern("MMM yy", Locale.US)
private const val maxProjectionMonths = 120

@Composable
fun ProjectionScreen(viewModel: FinanceViewModel) {
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val defaults = settings.defaultRanges
    val defaultMode = if (settings.defaultBehaviors.projectionMode == "net-worth") 1 else 0
    val today = LocalDate.now()
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    var months by rememberSaveable(defaults.projectionMonths) { mutableStateOf(defaults.projectionMonths.toString()) }
    var history by rememberSaveable(defaults.projectionHistoryMonths) { mutableStateOf(defaults.projectionHistoryMonths.toString()) }
    var selectedMode by rememberSaveable(defaultMode) { mutableIntStateOf(defaultMode) }
    var appliedMonths by rememberSaveable(defaults.projectionMonths) { mutableIntStateOf(defaults.projectionMonths) }
    var appliedHistory by rememberSaveable(defaults.projectionHistoryMonths) { mutableIntStateOf(defaults.projectionHistoryMonths) }
    var appliedMode by rememberSaveable(defaultMode) { mutableIntStateOf(defaultMode) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var showReport by rememberSaveable { mutableStateOf(false) }
    val mode = ProjectionMode.entries[appliedMode]
    val result = remember(settings, appliedMonths, appliedHistory, appliedMode, today) {
        ProjectionService.calculate(settings, appliedMonths, mode, appliedHistory, today)
    }

    fun applyProjection(nextMode: Int): Boolean {
        val monthCount = months.trim().toIntOrNull()?.takeIf { it in 1..maxProjectionMonths }
        val historyCount = history.trim().toIntOrNull()?.takeIf { it in 1..maxProjectionMonths }
        error = when {
            monthCount == null -> "Enter 1 to $maxProjectionMonths months to project."
            nextMode == 1 && historyCount == null -> "Enter 1 to $maxProjectionMonths months to analyze."
            else -> null
        }
        if (error != null || monthCount == null) return false
        appliedMonths = monthCount
        appliedHistory = historyCount ?: defaults.projectionHistoryMonths
        appliedMode = nextMode
        return true
    }

    val sourceDate = result?.sourceSnapshot?.date?.let(::parseSnapshotDate)
    val sourceMonth = YearMonth.from(sourceDate ?: today).format(monthHeading)
    val headingNote = if (sourceDate == null) "Based on $sourceMonth balances" else "Based on $sourceMonth snapshot"
    val endMonth = result?.points?.lastOrNull()?.month?.format(monthHeading)

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(scroll).padding(pagePadding()),
        verticalArrangement = Arrangement.spacedBy(pageGap()),
    ) {
        PageHeading("Projection", headingNote)
        Panel {
            if (result != null && endMonth != null) {
                ProjectionOverview(result, endMonth, settings.dailySavingsGoal)
            } else {
                Caption("Record two net worth snapshots to project a trend.")
            }
        }
        Panel {
            Column(verticalArrangement = Arrangement.spacedBy(pageGap())) {
                SectionHeading("Assumptions")
                Segments(projectionModes, selectedMode, {
                    selectedMode = it
                    applyProjection(it)
                })
                FinanceField(
                    label = "Months to project",
                    value = months,
                    onValueChange = { months = it; error = null },
                    modifier = Modifier.fillMaxWidth(),
                    keyboardType = KeyboardType.Number,
                )
                if (selectedMode == 1) {
                    FinanceField(
                        label = "Months to analyze",
                        value = history,
                        onValueChange = { history = it; error = null },
                        modifier = Modifier.fillMaxWidth(),
                        keyboardType = KeyboardType.Number,
                    )
                } else {
                    ValueRow("Daily savings goal", money(settings.dailySavingsGoal))
                }
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                ActionButton(
                    "Generate projection",
                    onClick = {
                        if (applyProjection(selectedMode)) {
                            focusManager.clearFocus()
                            scope.launch { scroll.animateScrollTo(0) }
                            Toast.makeText(context, "Projection updated", Toast.LENGTH_SHORT).show()
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    icon = "TrendingUp",
                    primary = true,
                )
            }
        }
        if (result != null && endMonth != null) {
            DetailsCard("Projection details", "ChartLine") {
                ProjectionRows(result)
            }
            ActionButton(
                "Share projection",
                onClick = { showReport = true },
                modifier = Modifier.fillMaxWidth(),
                icon = "Upload",
            )
        }
    }

    if (showReport && result != null && endMonth != null) {
        WealthReport(
            title = "Projection · $endMonth",
            onDismiss = { showReport = false },
            reportText = { ProjectionService.projectionText(settings, appliedMonths, mode, appliedHistory, today) },
        ) {
            ProjectionRows(result)
        }
    }
}

@Composable
private fun ProjectionOverview(result: ProjectionResult, endMonth: String, dailyGoal: Double) {
    val lastBalance = result.points.last().balance
    val count = result.points.size
    val monthUnit = if (count == 1) "month" else "months"
    val formatter = if (count > 18) axisMonthWithYear else axisMonth
    MetricLabel("Net worth · $endMonth")
    HeroAmount(money(lastBalance))
    BalanceDelta(lastBalance - result.startingBalance, "in $count $monthUnit")
    TrendChart(
        labels = listOf(if (result.sourceSnapshot == null) "Now" else "Latest") + result.points.map { it.month.format(formatter) },
        series = listOf(listOf(result.startingBalance) + result.points.map { it.balance }),
        description = "Projected net worth",
    )
    Caption(
        if (result.sourceSnapshot == null) {
            "Based on saving ${money(dailyGoal)} a day."
        } else {
            val intervalCount = result.intervals.size
            val intervalUnit = if (intervalCount == 1) "interval" else "intervals"
            "Based on ${signedWealthMoney(result.averageMonthlyChange)} per month over $intervalCount snapshot $intervalUnit."
        },
    )
}

@Composable
private fun ProjectionRows(result: ProjectionResult) {
    Column {
        val startingLabel = if (result.sourceSnapshot == null) "Current net worth" else "Latest snapshot net worth"
        ValueRow(startingLabel, money(result.startingBalance))
        result.points.forEach { point ->
            ValueRow(point.month.format(monthHeading), money(point.balance), divider = true)
        }
    }
}
