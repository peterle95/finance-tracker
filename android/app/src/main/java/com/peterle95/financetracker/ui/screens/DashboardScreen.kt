package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.domain.BarBreakdownMode
import com.peterle95.financetracker.domain.BudgetMath
import com.peterle95.financetracker.domain.BudgetReport
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.ChartDisplayMode
import com.peterle95.financetracker.domain.DashboardCharts
import com.peterle95.financetracker.domain.FinanceAggregator
import com.peterle95.financetracker.domain.FinanceTotals
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.NetWorthMath
import com.peterle95.financetracker.domain.ReportDateMode
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.ChartKeys
import com.peterle95.financetracker.ui.components.DonutChart
import com.peterle95.financetracker.ui.components.GlyphButton
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.Picker
import com.peterle95.financetracker.ui.components.ProgressTrack
import com.peterle95.financetracker.ui.components.ReportScopeDropdown
import com.peterle95.financetracker.ui.components.SectionHeading
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.TextAction
import com.peterle95.financetracker.ui.components.TransactionEntry
import com.peterle95.financetracker.ui.components.TrendChart
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePad
import com.peterle95.financetracker.ui.components.pagePadding
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs

private val dayFormat = DateTimeFormatter.ofPattern("EEEE, MMMM d, uuuu", Locale.US)
private val fullMonthFormat = DateTimeFormatter.ofPattern("MMMM uuuu", Locale.US)
private val monthFormat = DateTimeFormatter.ofPattern("MMMM", Locale.US)
private val monthAbbreviation = DateTimeFormatter.ofPattern("MMM", Locale.US)
private val quickPeriods = listOf(3, 6, 12)

@Composable
fun DashboardScreen(
    viewModel: FinanceViewModel,
    onBudget: () -> Unit = {},
    onTransactions: () -> Unit = {},
    onEdit: (FinanceTransaction) -> Unit = {},
) {
    val transactions by viewModel.transactions.collectAsState()
    val budgetJson by viewModel.budgetSettings.collectAsState()
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val categories by viewModel.categories.collectAsState()
    val travelMode by viewModel.travelMode.collectAsState()
    var scopeOverride by rememberSaveable { mutableStateOf<ReportScope?>(null) }
    val scope = scopeOverride ?: travelMode.defaultReportingScope
    val today = LocalDate.now()
    val month = YearMonth.from(today)
    var options by rememberSaveable(settings.defaultBehaviors, settings.defaultRanges, month) {
        mutableStateOf(DashboardOptions(settings, month))
    }
    var showOptions by rememberSaveable { mutableStateOf(false) }
    var notice by remember { mutableStateOf<Pair<Int, String>?>(null) }
    val showNotice: (String) -> Unit = { notice = ((notice?.first ?: 0) + 1) to it }
    LaunchedEffect(notice) {
        if (notice != null) {
            delay(2_400)
            notice = null
        }
    }
    val totals = remember(transactions, budgetJson, month, scope) {
        FinanceAggregator.buildInsightsSummary(transactions, budgetJson, month, scope = scope).totals
    }
    val prior = remember(transactions, budgetJson, month, scope) {
        FinanceAggregator.buildInsightsSummary(transactions, budgetJson, month.minusMonths(1), scope = scope).totals
    }
    val budget = remember(transactions, settings, month, today) {
        BudgetMath.generateDailyBudgetReport(
            settings, transactions, month.toString(),
            includeNegativeCarryover = settings.defaultBehaviors.includeNegativeCarryover,
            carryoverMonths = settings.defaultRanges.carryoverMonths,
            today = today,
        )
    }
    val recent = remember(transactions, month, scope) {
        TransactionUiLogic.filterTransactions(transactions, month.toString(), "", null, "", scope).take(4)
    }
    val qualifyCategories = remember(categories, transactions) {
        categories.options.any { it.owner.scope == CategoryScope.Travel } ||
            transactions.any { it.scope == CategoryScope.Travel }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = pagePadding(),
            verticalArrangement = Arrangement.spacedBy(pageGap()),
        ) {
            item {
                PageHeading("Dashboard", today.format(dayFormat)) {
                    ReportScopeDropdown(scope) {
                        scopeOverride = it
                        options = options.copy(lineCategories = emptySet())
                        notice = null
                    }
                }
            }
            item {
                DashboardMetrics(
                    totals, prior, month, budget.remainingFlexibleBudget,
                    NetWorthMath.currentNetWorth(settings).takeIf { settings.balances.hasAnyBalanceField },
                )
            }
            item {
                DashboardChartCard(
                    options, today, transactions, budgetJson, settings, categories, scope,
                    qualifyCategories, onOptions = { showOptions = true },
                    onChange = {
                        options = it
                        notice = null
                    },
                    onInspect = showNotice,
                )
            }
            item { DailyBudgetCard(budget, onBudget) }
            if (options.style != DashboardChartStyle.Pie) {
                item {
                    val spending = remember(transactions, budgetJson, month, scope) {
                        DashboardCharts.buildPieChart(
                            transactions, budgetJson, month.toString(), type = TransactionType.Expense,
                            includeFixedCosts = false, includeBaseIncome = false, showBudgetStatus = false,
                            sortByValue = true, dateMode = ReportDateMode.Normal, scope = scope,
                        ).entries.map { it.label to it.value }
                    }
                    Panel {
                        SectionHeading("Top spending") { Caption(month.format(monthFormat)) }
                        DonutChart(spending)
                    }
                }
            }
            item {
                Panel {
                    SectionHeading("Recent transactions") { TextAction("View all", onTransactions) }
                    if (recent.isEmpty()) {
                        Caption("No activity.")
                    } else {
                        recent.forEachIndexed { index, transaction ->
                            if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                            TransactionEntry(transaction) { onEdit(transaction) }
                        }
                    }
                }
            }
        }
        notice?.let { (_, text) ->
            Surface(
                modifier = Modifier.align(Alignment.BottomCenter).padding(start = 16.dp, end = 16.dp, bottom = 15.dp)
                    .widthIn(max = 400.dp).semantics { liveRegion = LiveRegionMode.Polite },
                shape = RoundedCornerShape(13.dp),
                color = MaterialTheme.colorScheme.inverseSurface,
                contentColor = MaterialTheme.colorScheme.surface,
            ) {
                Text(
                    text, modifier = Modifier.padding(horizontal = 16.dp, vertical = 11.dp),
                    style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center,
                )
            }
        }
    }

    if (showOptions) {
        DashboardOptionsDialog(
            initial = options,
            categories = categories,
            transactions = transactions,
            scope = scope,
            qualifyCategories = qualifyCategories,
            onDismiss = { showOptions = false },
            onApply = {
                options = it
                notice = null
                showOptions = false
            },
        )
    }
}

@Composable
private fun DashboardMetrics(
    totals: FinanceTotals,
    prior: FinanceTotals,
    month: YearMonth,
    flexibleBalance: Double,
    netWorth: Double?,
) {
    Column(verticalArrangement = Arrangement.spacedBy(11.dp)) {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(11.dp)) {
            DashboardMetric("Income", money(totals.income), Modifier.weight(1f).fillMaxHeight()) {
                ChangeBadge(totals.income, prior.income, month, income = true)
            }
            DashboardMetric("Expenses", money(totals.expenses), Modifier.weight(1f).fillMaxHeight()) {
                ChangeBadge(totals.expenses, prior.expenses, month, income = false)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(11.dp)) {
            DashboardMetric("Flexible balance", money(flexibleBalance), Modifier.weight(1f))
            DashboardMetric("Net worth", netWorth?.let(::money) ?: "—", Modifier.weight(1f))
        }
    }
}

@Composable
private fun DashboardMetric(
    label: String,
    value: String,
    modifier: Modifier,
    detail: @Composable ColumnScope.() -> Unit = {},
) {
    Panel(modifier, padding = if (pagePad() == 12.dp) 11.dp else 14.dp) {
        MetricLabel(label)
        Spacer(Modifier.height(8.dp))
        StatAmount(value)
        detail()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChangeBadge(amount: Double, previous: Double, month: YearMonth, income: Boolean) {
    Spacer(Modifier.height(7.dp))
    if (previous == 0.0) {
        Caption("${month.format(monthFormat)} to date")
        return
    }
    val change = (amount / previous - 1.0) * 100.0
    val up = change >= 0.0
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Badge(
            String.format(Locale.US, "%.1f%%", abs(change)),
            tone = if (income == up) 1 else -1,
            icon = if (up) "TrendingUp" else "TrendingDown",
        )
        Caption("vs ${month.minusMonths(1).format(monthAbbreviation)}", Modifier.align(Alignment.CenterVertically))
    }
}

@Composable
private fun StatAmount(value: String, modifier: Modifier = Modifier) {
    val size = (LocalConfiguration.current.screenWidthDp * 0.0555f).coerceIn(18.9f, 24.2f)
    Text(
        value, modifier = modifier,
        style = MaterialTheme.typography.headlineSmall.copy(
            fontSize = size.sp, letterSpacing = (-0.045f * size).sp, lineHeight = (size * 1.25f).sp,
        ),
        color = MaterialTheme.colorScheme.onSurface,
    )
}

@Composable
private fun DailyBudgetCard(report: BudgetReport, onBudget: () -> Unit) {
    val spent = report.days.sumOf { it.spent }
    val limit = report.remainingFlexibleBudget + spent
    Panel {
        SectionHeading("Daily budget") { TextAction("View budget", onBudget, "ChevronRight") }
        Row(
            Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StatAmount(money(report.adjustedDailyTarget), Modifier.weight(1f, fill = false))
            Caption("${report.remainingDays} days left")
        }
        ProgressTrack(if (limit > 0.0) (spent / limit).toFloat().coerceIn(0f, 1f) else 0f)
        Caption("${money(spent)} of ${money(limit)} spent")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DashboardChartCard(
    options: DashboardOptions,
    today: LocalDate,
    transactions: List<FinanceTransaction>,
    budgetJson: JsonObject,
    settings: BudgetSettings,
    categories: CategoryState,
    scope: ReportScope,
    qualifyCategories: Boolean,
    onOptions: () -> Unit,
    onChange: (DashboardOptions) -> Unit,
    onInspect: (String) -> Unit,
) {
    val style = options.style
    val month = YearMonth.from(today)
    val income = options.type == TransactionType.Income
    val title = when (style) {
        DashboardChartStyle.History -> if (income) "Income overview" else "Spending overview"
        DashboardChartStyle.Pie -> if (income) "Income sources" else "Top spending"
        DashboardChartStyle.Line -> "Monthly trend"
        DashboardChartStyle.Heatmap -> "Day of week"
        DashboardChartStyle.Pace -> "Spending pace"
    }
    Panel {
        SectionHeading(title) {
            GlyphButton("SlidersHorizontal", "Chart options", onOptions)
        }
        FlowRow(
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Picker(
                style.label, DashboardChartStyle.entries.map { it.label },
                { onChange(options.selectStyle(DashboardChartStyle.entries[it])) },
                modifier = Modifier.align(Alignment.CenterVertically),
            )
            when (style) {
                DashboardChartStyle.Pie -> Caption(
                    if (options.pieRange) {
                        "${shortMonth(options.pieStart)} – ${shortMonth(options.pieEnd)}"
                    } else {
                        YearMonth.parse(options.pieMonth).format(fullMonthFormat)
                    },
                    Modifier.align(Alignment.CenterVertically),
                )
                DashboardChartStyle.Pace -> Caption(
                    YearMonth.parse(options.paceMonth).format(fullMonthFormat),
                    Modifier.align(Alignment.CenterVertically),
                )
                else -> Segments(
                    listOf("3M", "6M", "1Y"),
                    quickPeriods.indexOf(options.period),
                    { onChange(options.selectPeriod(quickPeriods[it])) },
                    modifier = Modifier.align(Alignment.CenterVertically).width(if (pagePad() == 12.dp) 101.dp else 116.dp),
                )
            }
        }
        when (style) {
            DashboardChartStyle.History -> {
                val model = remember(transactions, budgetJson, options, month, scope, categories) {
                    DashboardCharts.buildHistoricalBarChart(
                        transactions = transactions, budgetSettings = budgetJson, categories = categories,
                        numMonths = options.barMonths, endMonth = month, type = options.type,
                        includeFixedCosts = options.includeFixedCosts, includeBaseIncome = options.includeBaseIncome,
                        breakdownMode = options.barMode,
                        displayMode = if (options.barPercentage) ChartDisplayMode.Percentage else ChartDisplayMode.Value,
                        dateMode = options.dateMode, scope = scope,
                    )
                }
                HistoricalBars(
                    model, options.barMode, options.barLabels, onInspect,
                    onToggleDisplay = if (options.barMode == BarBreakdownMode.Total) null else {
                        { onChange(options.copy(barPercentage = !options.barPercentage)) }
                    },
                )
            }
            DashboardChartStyle.Pie -> {
                val model = remember(transactions, budgetJson, options, scope) {
                    DashboardCharts.buildPieChart(
                        transactions, budgetJson, if (options.pieRange) options.pieStart else options.pieMonth,
                        rangeEndMonth = options.pieEnd.takeIf { options.pieRange }, type = options.type,
                        includeFixedCosts = options.includeFixedCosts, includeBaseIncome = options.includeBaseIncome,
                        showBudgetStatus = options.budgetInfo, sortByValue = options.sortPie, dateMode = options.dateMode,
                        scope = scope,
                    )
                }
                DonutChart(model.entries.map { it.label to it.value }, percentage = options.piePercentage)
                model.budgetInfo.forEach { Caption(it, Modifier.padding(top = 8.dp)) }
            }
            DashboardChartStyle.Line -> {
                val model = remember(transactions, settings, options, scope, qualifyCategories, month) {
                    DashboardCharts.buildLineChart(
                        transactions,
                        startMonth = options.lineStart.ifEmpty { month.minusMonths(options.lineMonths - 1L).toString() },
                        endMonth = options.lineEnd.ifEmpty { month.toString() },
                        selectedCategories = options.lineCategories, dateMode = options.dateMode, scope = scope,
                        qualifyCategories = qualifyCategories, type = options.type,
                        includeAllCategories = options.lineCategories.isEmpty(),
                        recurringSettings = settings.takeIf { options.includeRecurring },
                    )
                }
                if (model.series.isEmpty()) {
                    Caption("No matching activity.", Modifier.padding(top = 17.dp))
                } else {
                    TrendChart(model.labels.map(::shortMonth), model.series.map { it.values }, "Monthly totals")
                    ChartKeys(model.series.map { it.label })
                }
            }
            DashboardChartStyle.Heatmap -> {
                val model = remember(transactions, today, options, scope, settings) {
                    DashboardCharts.buildDayOfWeekHeatmap(
                        transactions, options.heatMonths, today, options.dateMode, scope, options.type,
                        settings.takeIf { options.includeRecurring },
                    )
                }
                DayOfWeekHeatmap(model, onInspect)
            }
            DashboardChartStyle.Pace -> {
                val model = remember(transactions, budgetJson, today, options, scope) {
                    DashboardCharts.buildSpendingPaceChart(transactions, budgetJson, options.paceMonth, today, options.dateMode, scope)
                }
                if (model.days.isEmpty()) {
                    Caption("No data yet for this month.", Modifier.padding(top = 17.dp))
                } else {
                    val hasBudget = model.monthlyBudget != null
                    TrendChart(
                        model.days.map(Int::toString),
                        if (hasBudget) listOf(model.cumulativeSpending, model.budgetPace) else listOf(model.cumulativeSpending),
                        "Spending and budget pace",
                    )
                    ChartKeys(if (hasBudget) listOf("Actual spending", "Budget pace") else listOf("Actual spending"))
                }
            }
        }
    }
}

internal fun shortMonth(value: String): String = YearMonth.parse(value).format(monthAbbreviation)
