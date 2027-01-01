package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.BarBreakdownMode
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.ReportDateMode
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DetailsCard
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.OptionDropdown
import com.peterle95.financetracker.ui.components.ToggleRow
import java.io.Serializable
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs

internal enum class DashboardChartStyle(val label: String, val key: String) {
    History("Historical bar chart", "history"),
    Pie("Pie chart", "pie"),
    Line("Line chart", "line"),
    Heatmap("Day-of-week heatmap", "heatmap"),
    Pace("Spending pace", "pace"),
}

internal data class DashboardOptions(
    val style: DashboardChartStyle,
    val dateMode: ReportDateMode,
    val type: TransactionType,
    val includeFixedCosts: Boolean,
    val includeBaseIncome: Boolean,
    val barMode: BarBreakdownMode,
    val barPercentage: Boolean,
    val barLabels: Boolean,
    val barMonths: Int,
    val heatMonths: Int,
    val lineMonths: Int,
    val pieMonth: String,
    val pieStart: String,
    val pieEnd: String,
    val paceMonth: String,
    val pieRange: Boolean = false,
    val piePercentage: Boolean = false,
    val sortPie: Boolean = true,
    val budgetInfo: Boolean = false,
    val lineStart: String = "",
    val lineEnd: String = "",
    val lineCategories: Set<String> = emptySet(),
) : Serializable {
    constructor(settings: BudgetSettings, month: YearMonth) : this(
        style = DashboardChartStyle.entries.firstOrNull { it.key == settings.defaultBehaviors.reportView }
            ?: DashboardChartStyle.Pie,
        dateMode = if (settings.defaultBehaviors.reportDateBasis == "behavior") ReportDateMode.BNPL else ReportDateMode.Normal,
        type = TransactionType.fromLabel(settings.defaultBehaviors.reportType),
        includeFixedCosts = settings.defaultBehaviors.reportIncludeRecurring,
        includeBaseIncome = settings.defaultBehaviors.reportIncludeRecurring,
        barMode = when (settings.defaultBehaviors.reportHistoryMode) {
            "categories" -> BarBreakdownMode.Categories
            "flexible" -> BarBreakdownMode.Flexible
            "over-under" -> BarBreakdownMode.OverUnder
            else -> BarBreakdownMode.Total
        },
        barPercentage = settings.defaultBehaviors.reportHistoryDisplay == "percentage",
        barLabels = settings.defaultBehaviors.reportShowHistoryLabels,
        barMonths = settings.defaultRanges.reportHistoryMonths,
        heatMonths = settings.defaultRanges.reportHistoryMonths,
        lineMonths = settings.defaultRanges.reportLineMonths,
        pieMonth = month.toString(),
        pieStart = month.minusMonths(settings.defaultRanges.reportHistoryMonths.toLong()).toString(),
        pieEnd = month.toString(),
        paceMonth = month.toString(),
    )

    val includeRecurring: Boolean
        get() = if (type == TransactionType.Income) includeBaseIncome else includeFixedCosts

    val period: Int
        get() = when (style) {
            DashboardChartStyle.History -> barMonths
            DashboardChartStyle.Heatmap -> heatMonths
            DashboardChartStyle.Line -> if (lineStart.isEmpty() && lineEnd.isEmpty()) lineMonths else -1
            else -> -1
        }

    fun selectStyle(value: DashboardChartStyle) = if (style == value) this else copy(style = value, lineCategories = emptySet())

    fun selectPeriod(months: Int) = when (style) {
        DashboardChartStyle.History -> copy(barMonths = months)
        DashboardChartStyle.Line -> copy(lineMonths = months, lineStart = "", lineEnd = "")
        DashboardChartStyle.Heatmap -> copy(heatMonths = months)
        else -> this
    }

    fun withRecurring(enabled: Boolean) = if (type == TransactionType.Income) {
        copy(includeBaseIncome = enabled)
    } else {
        copy(includeFixedCosts = enabled)
    }
}

@Composable
internal fun DashboardOptionsDialog(
    initial: DashboardOptions,
    categories: CategoryState,
    transactions: List<FinanceTransaction>,
    scope: ReportScope,
    qualifyCategories: Boolean,
    onDismiss: () -> Unit,
    onApply: (DashboardOptions) -> Unit,
) {
    var draft by rememberSaveable(initial) { mutableStateOf(initial) }
    val style = draft.style
    val currentMonth = YearMonth.now()
    val availableCategories = remember(categories, transactions, scope, qualifyCategories, draft.type) {
        buildSet {
            categories.options.filter { it.owner.type == draft.type && scope.includes(it.owner.scope) }
                .forEach { add(scope.categoryLabel(it.name, it.owner.scope, qualifyCategories)) }
            if (categories.options.isEmpty() && scope.includes(CategoryScope.Home)) {
                categories.forType(draft.type).forEach { add(scope.categoryLabel(it, CategoryScope.Home, qualifyCategories)) }
            }
            transactions.filter { it.type == draft.type && scope.includes(it.scope) }.forEach {
                add(scope.categoryLabel(it.category.ifBlank { "Uncategorized" }, it.scope, qualifyCategories))
            }
        }.sortedWith(String.CASE_INSENSITIVE_ORDER)
    }
    var monthCount by rememberSaveable(style) { mutableStateOf(draft.period.toString()) }
    val barMonthsValid = monthCount.toIntOrNull() in 2..120
    val heatMonthsValid = monthCount.toIntOrNull() in 1..120
    val validation = when (style) {
        DashboardChartStyle.History -> "Enter 2 to 120 months.".takeUnless { barMonthsValid }
        DashboardChartStyle.Pie -> when {
            draft.pieRange && !validRange(draft.pieStart, draft.pieEnd) -> "Enter a month range up to 120 months (YYYY-MM)."
            !draft.pieRange && !validMonth(draft.pieMonth) -> "Enter a month as YYYY-MM."
            else -> null
        }
        DashboardChartStyle.Line -> if (
            !validRange(
                draft.lineStart.ifEmpty { currentMonth.minusMonths(draft.lineMonths - 1L).toString() },
                draft.lineEnd.ifEmpty { currentMonth.toString() },
            )
        ) "Enter a month range up to 120 months (YYYY-MM)." else null
        DashboardChartStyle.Heatmap -> "Enter 1 to 120 months.".takeUnless { heatMonthsValid }
        DashboardChartStyle.Pace -> "Enter a month as YYYY-MM.".takeUnless { validMonth(draft.paceMonth) }
    }
    FinanceDialog("Chart options", onDismiss) {
        ChartOptionPicker("Chart style", style.label, DashboardChartStyle.entries.map { it.label }) {
            draft = draft.selectStyle(DashboardChartStyle.entries[it])
        }
        val dates = listOf("Booked date", "Spending date (BNPL)")
        ChartOptionPicker("Transaction date", dates[if (draft.dateMode == ReportDateMode.BNPL) 1 else 0], dates) {
            draft = draft.copy(dateMode = if (it == 0) ReportDateMode.Normal else ReportDateMode.BNPL)
        }
        if (style != DashboardChartStyle.Pace) {
            val types = listOf("Expenses", "Income")
            ChartOptionPicker("Data type", types[draft.type.ordinal], types) {
                if (draft.type != TransactionType.entries[it]) {
                    draft = draft.copy(type = TransactionType.entries[it], lineCategories = emptySet())
                }
            }
            if (scope.includesRecurring) {
                ToggleRow("Include recurring items", draft.includeRecurring, { draft = draft.withRecurring(it) })
            }
        }
        when (style) {
            DashboardChartStyle.History ->
                ToggleRow("Show percentages", draft.barPercentage, { draft = draft.copy(barPercentage = it) })
            DashboardChartStyle.Pie ->
                ToggleRow("Show percentages", draft.piePercentage, { draft = draft.copy(piePercentage = it) })
            DashboardChartStyle.Line -> {
                val selection = when (draft.lineCategories.size) {
                    0 -> "All categories"
                    1 -> draft.lineCategories.first()
                    else -> "${draft.lineCategories.size} selected"
                }
                ChartOptionPicker("Category", selection, listOf("All categories") + availableCategories) {
                    draft = draft.copy(lineCategories = if (it == 0) emptySet() else setOf(availableCategories[it - 1]))
                }
            }
            else -> Unit
        }
        DetailsCard("Advanced options", "SlidersHorizontal") {
            when (style) {
                DashboardChartStyle.History -> {
                    ChartOptionPicker("Breakdown", draft.barMode.label, BarBreakdownMode.entries.map { it.label }) {
                        draft = draft.copy(barMode = BarBreakdownMode.entries[it])
                    }
                    FinanceField("Number of months", monthCount, { monthCount = it }, keyboardType = KeyboardType.Number)
                    ToggleRow("Show bar labels", draft.barLabels, { draft = draft.copy(barLabels = it) })
                }
                DashboardChartStyle.Pie -> {
                    ToggleRow("Use a date range", draft.pieRange, { draft = draft.copy(pieRange = it) })
                    if (draft.pieRange) {
                        ChartMonthRange(
                            draft.pieStart, draft.pieEnd,
                            { draft = draft.copy(pieStart = it) }, { draft = draft.copy(pieEnd = it) },
                        )
                    } else {
                        FinanceField("Month", draft.pieMonth, { draft = draft.copy(pieMonth = it) }, placeholder = "YYYY-MM")
                    }
                    ToggleRow("Sort by value", draft.sortPie, { draft = draft.copy(sortPie = it) })
                    if (scope.includesRecurring && draft.type == TransactionType.Expense && !draft.pieRange) {
                        ToggleRow("Show budget status", draft.budgetInfo, { draft = draft.copy(budgetInfo = it) })
                    }
                }
                DashboardChartStyle.Line -> {
                    ChartMonthRange(
                        draft.lineStart, draft.lineEnd, { draft = draft.copy(lineStart = it) }, { draft = draft.copy(lineEnd = it) },
                        currentMonth.minusMonths(draft.lineMonths - 1L).toString(), currentMonth.toString(),
                    )
                    Caption("Select multiple categories to compare them.")
                    availableCategories.forEach { category ->
                        ToggleRow(category, category in draft.lineCategories, { enabled ->
                            draft = draft.copy(
                                lineCategories = if (enabled) draft.lineCategories + category else draft.lineCategories - category,
                            )
                        })
                    }
                }
                DashboardChartStyle.Heatmap ->
                    FinanceField("Months of history", monthCount, { monthCount = it }, keyboardType = KeyboardType.Number)
                DashboardChartStyle.Pace ->
                    FinanceField("Month", draft.paceMonth, { draft = draft.copy(paceMonth = it) }, placeholder = "YYYY-MM")
            }
        }
        validation?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        DialogActions(
            "Apply", onDismiss,
            onConfirm = {
                onApply(
                    when (style) {
                        DashboardChartStyle.History -> draft.copy(barMonths = monthCount.toInt())
                        DashboardChartStyle.Heatmap -> draft.copy(heatMonths = monthCount.toInt())
                        else -> draft
                    },
                )
            },
            enabled = validation == null,
        )
    }
}

@Composable
private fun ChartOptionPicker(label: String, selected: String, options: List<String>, onSelect: (Int) -> Unit) {
    OptionDropdown(label, selected, options.indices.toList(), { options[it] }, onSelect)
}

@Composable
private fun ChartMonthRange(
    from: String,
    to: String,
    onFrom: (String) -> Unit,
    onTo: (String) -> Unit,
    fromPlaceholder: String = "YYYY-MM",
    toPlaceholder: String = "YYYY-MM",
) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        FinanceField("From", from, onFrom, Modifier.weight(1f), placeholder = fromPlaceholder)
        FinanceField("To", to, onTo, Modifier.weight(1f), placeholder = toPlaceholder)
    }
}

private fun validMonth(value: String): Boolean = runCatching { YearMonth.parse(value) }.isSuccess

private fun validRange(from: String, to: String): Boolean = runCatching {
    abs(ChronoUnit.MONTHS.between(YearMonth.parse(from), YearMonth.parse(to))) < 120
}.getOrDefault(false)
