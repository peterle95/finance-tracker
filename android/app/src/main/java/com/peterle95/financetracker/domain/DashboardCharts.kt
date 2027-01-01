package com.peterle95.financetracker.domain

import kotlinx.serialization.json.JsonObject
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

enum class ReportDateMode(val label: String) {
    BNPL("BNPL"),
    Normal("Normal"),
}

enum class BarBreakdownMode(val label: String) {
    Total("Total"),
    Categories("Categories"),
    Flexible("Flexible"),
    OverUnder("Over/Under"),
}

enum class ChartDisplayMode(val label: String) {
    Value("Euro"),
    Percentage("Percent"),
}

data class ChartEntry(
    val label: String,
    val value: Double,
)

data class ChartSeries(
    val label: String,
    val values: List<Double>,
)

data class PieChartModel(
    val title: String,
    val entries: List<ChartEntry>,
    val budgetInfo: List<String> = emptyList(),
)

data class HistoricalBarChartModel(
    val title: String,
    val labels: List<String>,
    val series: List<ChartSeries>,
    val displayMode: ChartDisplayMode,
)

data class LineChartModel(
    val title: String,
    val labels: List<String>,
    val series: List<ChartSeries>,
)

data class DayOfWeekChartModel(
    val title: String,
    val labels: List<String>,
    val averages: List<Double>,
    val counts: List<Int>,
)

data class DayOfWeekHeatmapModel(
    val months: List<YearMonth>,
    val weekdays: List<String>,
    val totals: List<List<Double>>,
)

data class SpendingPaceChartModel(
    val title: String,
    val days: List<Int>,
    val cumulativeSpending: List<Double>,
    val budgetPace: List<Double>,
    val monthlyBudget: Double?,
)

object DashboardCharts {
    private val weekdays = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

    fun buildPieChart(
        transactions: List<FinanceTransaction>,
        budgetSettings: JsonObject,
        month: String,
        rangeEndMonth: String? = null,
        type: TransactionType,
        includeFixedCosts: Boolean,
        includeBaseIncome: Boolean,
        showBudgetStatus: Boolean,
        sortByValue: Boolean,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
    ): PieChartModel {
        val settings = BudgetSettings.fromJson(budgetSettings)
        val months = if (rangeEndMonth.isNullOrBlank()) {
            listOf(month)
        } else {
            monthRange(month, rangeEndMonth)
        }
        val totals = linkedMapOf<String, Double>()

        if (scope.includesRecurring && type == TransactionType.Expense && includeFixedCosts) {
            val totalFixed = months.sumOf { BudgetMath.activeFixedCosts(settings, it).sumOf { row -> row.amount } }
            if (totalFixed > 0.0) totals["Fixed Costs"] = totalFixed
        }
        if (scope.includesRecurring && type == TransactionType.Income && includeBaseIncome) {
            val totalBase = months.sumOf { BudgetMath.activeMonthlyIncome(settings, it) }
            if (totalBase > 0.0) totals["Base Income"] = totalBase
        }

        val monthSet = months.toSet()
        val qualify = transactions.any { it.scope == CategoryScope.Travel }
        val matchingRows = transactions.filter { it.type == type && scope.includes(it.scope) && it.reportMonth(dateMode) in monthSet }
        matchingRows.forEach { row ->
            val category = row.categoryLabel(scope, qualify)
            totals[category] = (totals[category] ?: 0.0) + row.amount
        }

        val entries = totals.entries
            .map { ChartEntry(it.key, it.value) }
            .let { rows -> if (sortByValue) rows.sortedByDescending { it.value } else rows }

        val title = when {
            rangeEndMonth.isNullOrBlank() && type == TransactionType.Expense -> "Expenses for $month"
            rangeEndMonth.isNullOrBlank() -> "Incomes for $month"
            type == TransactionType.Expense -> "Expenses for ${months.first()} to ${months.last()}"
            else -> "Incomes for ${months.first()} to ${months.last()}"
        }

        val budgetInfo = if (
            showBudgetStatus &&
            scope.includesRecurring &&
            rangeEndMonth.isNullOrBlank() &&
            type == TransactionType.Expense
        ) {
            val budgetEntries = if (scope == ReportScope.All && qualify) {
                matchingRows.filter { it.scope == CategoryScope.Home }
                    .groupBy { it.category.ifBlank { "Uncategorized" } }
                    .map { (category, rows) -> ChartEntry(category, rows.sumOf { it.amount }) } +
                    entries.filter { it.label == "Fixed Costs" }
            } else {
                entries
            }
            buildBudgetStatus(
                budgetEntries, settings, transactions.filter { it.scope == CategoryScope.Home }, month, dateMode,
            ) { scope.categoryLabel(it, CategoryScope.Home, qualify) }
        } else {
            emptyList()
        }

        return PieChartModel(title = title, entries = entries, budgetInfo = budgetInfo)
    }

    fun buildHistoricalBarChart(
        transactions: List<FinanceTransaction>,
        budgetSettings: JsonObject,
        categories: CategoryState,
        numMonths: Int,
        endMonth: YearMonth,
        type: TransactionType,
        includeFixedCosts: Boolean,
        includeBaseIncome: Boolean,
        breakdownMode: BarBreakdownMode,
        displayMode: ChartDisplayMode,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
    ): HistoricalBarChartModel {
        val months = historicalMonths(numMonths, endMonth)
        val title = if (type == TransactionType.Expense) {
            "Historical Expenses for the Last ${months.size} Months"
        } else {
            "Historical Incomes for the Last ${months.size} Months"
        }

        val scopedTransactions = transactions.filter { scope.includes(it.scope) }
        val fixedCosts = includeFixedCosts && scope.includesRecurring
        val baseIncome = includeBaseIncome && scope.includesRecurring
        val series = when (breakdownMode) {
            BarBreakdownMode.Total -> listOf(
                ChartSeries(
                    "Monthly Totals",
                    months.map { month ->
                        baseMonthlyValue(budgetSettings, month, type, fixedCosts, baseIncome) +
                            scopedTransactions
                                .filter { it.type == type && it.reportMonth(dateMode) == month }
                                .sumOf { it.amount }
                    },
                ),
            )

            BarBreakdownMode.Categories -> categorySeries(
                scopedTransactions,
                budgetSettings,
                categories,
                months,
                type,
                fixedCosts,
                baseIncome,
                displayMode,
                dateMode,
                scope,
            )

            BarBreakdownMode.Flexible -> flexibleSeries(scopedTransactions, months, displayMode, dateMode)
            BarBreakdownMode.OverUnder -> overUnderSeries(
                scopedTransactions, budgetSettings, months, displayMode, dateMode, scope.includesRecurring,
            )
        }

        return HistoricalBarChartModel(
            title = title,
            labels = months,
            series = series,
            displayMode = displayMode,
        )
    }

    fun buildLineChart(
        transactions: List<FinanceTransaction>,
        startMonth: String,
        endMonth: String,
        selectedCategories: Set<String>,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
        selectedCategoryOwners: Set<CategoryOwner> = emptySet(),
        qualifyCategories: Boolean = transactions.any { it.scope == CategoryScope.Travel },
        type: TransactionType = TransactionType.Expense,
        includeAllCategories: Boolean = false,
        recurringSettings: BudgetSettings? = null,
    ): LineChartModel {
        val months = monthRange(startMonth, endMonth)
        val indexByMonth = months.withIndex().associate { it.value to it.index }
        val seriesByCategory = selectedCategories.associateWith { MutableList(months.size) { 0.0 } }
            .toMutableMap()
        val allCategories = "All categories"
        if (includeAllCategories) {
            seriesByCategory[allCategories] = months.map { month ->
                if (scope.includesRecurring && recurringSettings != null) {
                    recurringValue(recurringSettings, month, type)
                } else {
                    0.0
                }
            }.toMutableList()
        }

        transactions
            .filter { it.type == type && scope.includes(it.scope) }
            .forEach { row ->
                val monthIndex = indexByMonth[row.reportMonth(dateMode)] ?: return@forEach
                val label = row.categoryLabel(scope, qualifyCategories)
                val values = when {
                    includeAllCategories -> seriesByCategory.getValue(allCategories)
                    row.owner?.let(selectedCategoryOwners::contains) == true ->
                        seriesByCategory.getOrPut(label) { MutableList(months.size) { 0.0 } }
                    else -> seriesByCategory[label] ?: return@forEach
                }
                values[monthIndex] += row.amount
            }

        val series = seriesByCategory
            .map { ChartSeries(it.key, it.value) }
            .filter { includeAllCategories || it.values.any { value -> value != 0.0 } }

        return LineChartModel(
            title = "${type.label} Categories from ${months.firstOrNull().orEmpty()} to ${months.lastOrNull().orEmpty()}",
            labels = months,
            series = series,
        )
    }

    fun buildDayOfWeekChart(
        transactions: List<FinanceTransaction>,
        monthsBack: Int,
        today: LocalDate,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
    ): DayOfWeekChartModel {
        val cutoff = today.minusMonths(monthsBack.coerceAtLeast(1).toLong())
        val totals = MutableList(7) { 0.0 }
        val uniqueDates = List(7) { mutableSetOf<String>() }

        transactions
            .filter { it.type == TransactionType.Expense && scope.includes(it.scope) }
            .forEach { row ->
                val dateText = row.reportDate(dateMode)
                val date = dateText.parseIsoDateOrNull() ?: return@forEach
                if (date < cutoff || date > today) return@forEach
                val index = date.dayOfWeek.mondayIndex()
                totals[index] += row.amount
                uniqueDates[index].add(dateText)
            }

        val counts = uniqueDates.map { it.size }
        val averages = totals.mapIndexed { index, total ->
            if (counts[index] == 0) 0.0 else total / counts[index]
        }

        return DayOfWeekChartModel(
            title = "Average Spending by Day of Week (last ${monthsBack.coerceAtLeast(1)} months)",
            labels = weekdays,
            averages = averages,
            counts = counts,
        )
    }

    fun buildDayOfWeekHeatmap(
        transactions: List<FinanceTransaction>,
        monthsBack: Int,
        today: LocalDate,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
        type: TransactionType = TransactionType.Expense,
        recurringSettings: BudgetSettings? = null,
    ): DayOfWeekHeatmapModel {
        val currentMonth = YearMonth.from(today)
        val months = (monthsBack.coerceAtLeast(1) - 1 downTo 0).map { currentMonth.minusMonths(it.toLong()) }
        val byMonth = months.associateWith { MutableList(weekdays.size) { 0.0 } }
        if (scope.includesRecurring && recurringSettings != null) {
            byMonth.forEach { (month, totals) ->
                totals[month.atDay(1).dayOfWeek.mondayIndex()] += recurringValue(recurringSettings, month.toString(), type)
            }
        }
        transactions.forEach { row ->
            if (row.type != type || !scope.includes(row.scope)) return@forEach
            val date = row.reportDate(dateMode).parseIsoDateOrNull() ?: return@forEach
            if (date > today) return@forEach
            val totals = byMonth[YearMonth.from(date)] ?: return@forEach
            totals[date.dayOfWeek.mondayIndex()] += row.amount
        }
        return DayOfWeekHeatmapModel(months, weekdays, byMonth.values.toList())
    }

    fun buildSpendingPaceChart(
        transactions: List<FinanceTransaction>,
        budgetSettings: JsonObject,
        month: String,
        today: LocalDate,
        dateMode: ReportDateMode,
        scope: ReportScope = ReportScope.All,
    ): SpendingPaceChartModel {
        val settings = BudgetSettings.fromJson(budgetSettings)
        val yearMonth = YearMonth.parse(month)
        val daysInMonth = yearMonth.lengthOfMonth()
        val dailySavingsGoal = settings.dailySavingsGoal
        val monthlyBudget = if (scope.includesRecurring) {
            BudgetMath.activeMonthlyIncome(settings, month) -
                BudgetMath.activeFixedCosts(settings, month).sumOf { it.amount } -
                (dailySavingsGoal * daysInMonth)
        } else null
        val dailySpend = mutableMapOf<Int, Double>()

        transactions
            .filter { it.type == TransactionType.Expense && scope.includes(it.scope) && it.reportMonth(dateMode) == month }
            .forEach { row ->
                val day = row.reportDate(dateMode).parseIsoDateOrNull()?.dayOfMonth ?: return@forEach
                dailySpend[day] = (dailySpend[day] ?: 0.0) + row.amount
            }

        val days = mutableListOf<Int>()
        val cumulative = mutableListOf<Double>()
        val pace = mutableListOf<Double>()
        var running = 0.0
        for (day in 1..daysInMonth) {
            val date = yearMonth.atDay(day)
            if (date > today) break
            running += dailySpend[day] ?: 0.0
            days += day
            cumulative += running
            if (monthlyBudget != null) pace += monthlyBudget * (day.toDouble() / daysInMonth.toDouble())
        }

        return SpendingPaceChartModel(
            title = "Spending Pace - $month",
            days = days,
            cumulativeSpending = cumulative,
            budgetPace = pace,
            monthlyBudget = monthlyBudget,
        )
    }

    fun activeFixedCosts(budgetSettings: JsonObject, month: String): List<FixedCost> =
        BudgetMath.activeFixedCosts(BudgetSettings.fromJson(budgetSettings), month)

    fun activeMonthlyIncome(budgetSettings: JsonObject, month: String): Double =
        BudgetMath.activeMonthlyIncome(BudgetSettings.fromJson(budgetSettings), month)

    private fun recurringValue(settings: BudgetSettings, month: String, type: TransactionType): Double =
        when (type) {
            TransactionType.Expense -> BudgetMath.activeFixedCosts(settings, month).sumOf { it.amount }
            TransactionType.Income -> BudgetMath.activeMonthlyIncome(settings, month)
        }

    fun computeNetAvailableForSpending(budgetSettings: JsonObject, transactions: List<FinanceTransaction>, month: String, dateMode: ReportDateMode): Double {
        return BudgetMath.computeNetAvailableForSpending(
            settings = BudgetSettings.fromJson(budgetSettings),
            transactions = transactions,
            month = month,
            dateMode = dateMode,
        )
    }

    private fun categorySeries(
        transactions: List<FinanceTransaction>,
        budgetSettings: JsonObject,
        categories: CategoryState,
        months: List<String>,
        type: TransactionType,
        includeFixedCosts: Boolean,
        includeBaseIncome: Boolean,
        displayMode: ChartDisplayMode,
        dateMode: ReportDateMode,
        scope: ReportScope,
    ): List<ChartSeries> {
        val qualify = transactions.any { it.scope == CategoryScope.Travel }
        val categoryNames = if (categories.options.isEmpty() && scope.includes(CategoryScope.Home)) {
            categories.forType(type)
        } else {
            categories.options.filter { it.owner.type == type && scope.includes(it.owner.scope) }
                .map { scope.categoryLabel(it.name, it.owner.scope, qualify) }
        }
        val valuesByCategory = categoryNames.associateWith { MutableList(months.size) { 0.0 } }.toMutableMap()
        val monthIndex = months.withIndex().associate { it.value to it.index }

        transactions
            .filter { it.type == type }
            .forEach { row ->
                val index = monthIndex[row.reportMonth(dateMode)] ?: return@forEach
                valuesByCategory.getOrPut(row.categoryLabel(scope, qualify)) { MutableList(months.size) { 0.0 } }[index] += row.amount
            }

        if (type == TransactionType.Expense && includeFixedCosts) {
            valuesByCategory["Fixed Costs"] = months.map {
                activeFixedCosts(budgetSettings, it).sumOf { row -> row.amount }
            }.toMutableList()
        }
        if (type == TransactionType.Income && includeBaseIncome) {
            valuesByCategory["Base Income"] = months.map { activeMonthlyIncome(budgetSettings, it) }.toMutableList()
        }

        val nonEmpty = valuesByCategory
            .filterValues { it.sum() > 0.0 }
            .map { ChartSeries(it.key, it.value) }

        if (displayMode == ChartDisplayMode.Value) return nonEmpty

        val totalsByMonth = months.indices.map { index -> nonEmpty.sumOf { it.values[index] } }
        return nonEmpty.map { series ->
            series.copy(
                values = series.values.mapIndexed { index, value ->
                    if (totalsByMonth[index] > 0.0) (value / totalsByMonth[index]) * 100.0 else 0.0
                },
            )
        }
    }

    private fun flexibleSeries(
        transactions: List<FinanceTransaction>,
        months: List<String>,
        displayMode: ChartDisplayMode,
        dateMode: ReportDateMode,
    ): List<ChartSeries> {
        val income = months.map { month ->
            transactions.filter { it.type == TransactionType.Income && it.reportMonth(dateMode) == month }.sumOf { it.amount }
        }
        val costs = months.map { month ->
            transactions.filter { it.type == TransactionType.Expense && it.reportMonth(dateMode) == month }.sumOf { it.amount }
        }
        return if (displayMode == ChartDisplayMode.Percentage) {
            listOf(
                ChartSeries(
                    "Flexible Costs as % of Income",
                    income.zip(costs) { inc, cost -> if (inc > 0.0) (cost / inc) * 100.0 else if (cost > 0.0) 100.0 else 0.0 },
                ),
            )
        } else {
            listOf(
                ChartSeries("Flexible Income", income),
                ChartSeries("Flexible Costs", costs),
            )
        }
    }

    private fun overUnderSeries(
        transactions: List<FinanceTransaction>,
        budgetSettings: JsonObject,
        months: List<String>,
        displayMode: ChartDisplayMode,
        dateMode: ReportDateMode,
        includeRecurring: Boolean,
    ): List<ChartSeries> {
        val totalIncome = months.map { month ->
            (if (includeRecurring) activeMonthlyIncome(budgetSettings, month) else 0.0) +
                transactions.filter { it.type == TransactionType.Income && it.reportMonth(dateMode) == month }.sumOf { it.amount }
        }
        val totalExpenses = months.map { month ->
            (if (includeRecurring) activeFixedCosts(budgetSettings, month).sumOf { it.amount } else 0.0) +
                transactions.filter { it.type == TransactionType.Expense && it.reportMonth(dateMode) == month }.sumOf { it.amount }
        }
        return if (displayMode == ChartDisplayMode.Percentage) {
            listOf(ChartSeries("Net Result", totalIncome.zip(totalExpenses) { inc, exp -> inc - exp }))
        } else {
            listOf(
                ChartSeries("Total Income", totalIncome),
                ChartSeries("Total Expenses", totalExpenses),
            )
        }
    }

    private fun buildBudgetStatus(
        entries: List<ChartEntry>,
        settings: BudgetSettings,
        transactions: List<FinanceTransaction>,
        month: String,
        dateMode: ReportDateMode,
        labelFor: (String) -> String,
    ): List<String> {
        val expenseBudgets = settings.categoryBudgets.expense
        val nav = BudgetMath.computeNetAvailableForSpending(settings, transactions, month, dateMode)
        if (nav <= 0.0) return emptyList()

        return entries.mapNotNull { entry ->
            val percentLimit = expenseBudgets[entry.label] ?: 0.0
            if (percentLimit <= 0.0) return@mapNotNull null
            val budgetAmount = (percentLimit / 100.0) * nav
            val usedPercent = if (budgetAmount > 0.0) (entry.value / budgetAmount) * 100.0 else 0.0
            val remaining = maxOf(budgetAmount - entry.value, 0.0)
            "${labelFor(entry.label)}: ${usedPercent.toInt()}% of budget, left ${"%.2f".format(remaining)}"
        }
    }

    private fun baseMonthlyValue(
        budgetSettings: JsonObject,
        month: String,
        type: TransactionType,
        includeFixedCosts: Boolean,
        includeBaseIncome: Boolean,
    ): Double =
        when {
            type == TransactionType.Expense && includeFixedCosts -> activeFixedCosts(budgetSettings, month).sumOf { it.amount }
            type == TransactionType.Income && includeBaseIncome -> activeMonthlyIncome(budgetSettings, month)
            else -> 0.0
        }

    private fun historicalMonths(numMonths: Int, endMonth: YearMonth): List<String> {
        val count = numMonths.coerceAtLeast(2)
        return (count - 1 downTo 0).map { endMonth.minusMonths(it.toLong()).toString() }
    }

    private fun monthRange(startMonth: String, endMonth: String): List<String> {
        var start = YearMonth.parse(startMonth)
        var end = YearMonth.parse(endMonth)
        if (start > end) start = end.also { end = start }
        val count = ChronoUnit.MONTHS.between(start, end).toInt()
        return (0..count).map { start.plusMonths(it.toLong()).toString() }
    }

    private fun FinanceTransaction.reportDate(mode: ReportDateMode): String =
        if (mode == ReportDateMode.BNPL) behaviorDate?.takeIf { it.isNotBlank() } ?: date else date

    private fun FinanceTransaction.categoryLabel(scope: ReportScope, qualify: Boolean): String =
        scope.categoryLabel(category.ifBlank { "Uncategorized" }, this.scope, qualify)

    private fun FinanceTransaction.reportMonth(mode: ReportDateMode): String =
        reportDate(mode).take(7)

    private fun DayOfWeek.mondayIndex(): Int =
        (value + 6) % 7

    private fun String.parseIsoDateOrNull(): LocalDate? =
        runCatching { LocalDate.parse(this) }.getOrNull()
}
