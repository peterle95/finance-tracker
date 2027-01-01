package com.peterle95.financetracker

import com.peterle95.financetracker.domain.BarBreakdownMode
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.ChartDisplayMode
import com.peterle95.financetracker.domain.DashboardCharts
import com.peterle95.financetracker.domain.FinanceAggregator
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.ReportDateMode
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionType
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth

class DashboardChartsTest {
    @Test
    fun pieChartUsesBehaviorDateInBnplModeAndBookedDateInNormalMode() {
        val bnplPie = DashboardCharts.buildPieChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            month = "2026-06",
            type = TransactionType.Expense,
            includeFixedCosts = false,
            includeBaseIncome = false,
            showBudgetStatus = false,
            sortByValue = true,
            dateMode = ReportDateMode.BNPL,
        )
        val normalPie = DashboardCharts.buildPieChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            month = "2026-06",
            type = TransactionType.Expense,
            includeFixedCosts = false,
            includeBaseIncome = false,
            showBudgetStatus = false,
            sortByValue = true,
            dateMode = ReportDateMode.Normal,
        )

        assertEquals(75.0, bnplPie.entries.first { it.label == "Shopping" }.value, 0.0)
        assertTrue(normalPie.entries.none { it.label == "Shopping" })
    }

    @Test
    fun pieChartMatchesDesktopTotalsWithFixedCostsAndBaseIncome() {
        val expensePie = DashboardCharts.buildPieChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            month = "2026-06",
            type = TransactionType.Expense,
            includeFixedCosts = true,
            includeBaseIncome = false,
            showBudgetStatus = true,
            sortByValue = false,
            dateMode = ReportDateMode.BNPL,
        )
        val incomePie = DashboardCharts.buildPieChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            month = "2026-06",
            type = TransactionType.Income,
            includeFixedCosts = false,
            includeBaseIncome = true,
            showBudgetStatus = false,
            sortByValue = false,
            dateMode = ReportDateMode.BNPL,
        )

        assertEquals(500.0, expensePie.entries.first { it.label == "Fixed Costs" }.value, 0.0)
        assertEquals(65.0, expensePie.entries.first { it.label == "Food" }.value, 0.0)
        assertTrue(expensePie.budgetInfo.any { it.startsWith("Food:") })
        assertEquals(1500.0, incomePie.entries.first { it.label == "Base Income" }.value, 0.0)
        assertEquals(200.0, incomePie.entries.first { it.label == "Side Gig" }.value, 0.0)
    }

    @Test
    fun historicalBarCoversRequestedMonthsAndOptionalBaseValues() {
        val chart = DashboardCharts.buildHistoricalBarChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            categories = categories,
            numMonths = 2,
            endMonth = YearMonth.of(2026, 7),
            type = TransactionType.Expense,
            includeFixedCosts = true,
            includeBaseIncome = false,
            breakdownMode = BarBreakdownMode.Total,
            displayMode = ChartDisplayMode.Value,
            dateMode = ReportDateMode.BNPL,
        )

        assertEquals(listOf("2026-06", "2026-07"), chart.labels)
        assertEquals(listOf(640.0, 560.0), chart.series.single().values)
    }

    @Test
    fun historicalBarSupportsCategoryFlexibleAndOverUnderBreakdowns() {
        val categoryChart = DashboardCharts.buildHistoricalBarChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            categories = categories,
            numMonths = 2,
            endMonth = YearMonth.of(2026, 7),
            type = TransactionType.Expense,
            includeFixedCosts = true,
            includeBaseIncome = false,
            breakdownMode = BarBreakdownMode.Categories,
            displayMode = ChartDisplayMode.Value,
            dateMode = ReportDateMode.BNPL,
        )
        val flexibleChart = DashboardCharts.buildHistoricalBarChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            categories = categories,
            numMonths = 2,
            endMonth = YearMonth.of(2026, 7),
            type = TransactionType.Expense,
            includeFixedCosts = false,
            includeBaseIncome = false,
            breakdownMode = BarBreakdownMode.Flexible,
            displayMode = ChartDisplayMode.Value,
            dateMode = ReportDateMode.BNPL,
        )
        val overUnderChart = DashboardCharts.buildHistoricalBarChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            categories = categories,
            numMonths = 2,
            endMonth = YearMonth.of(2026, 7),
            type = TransactionType.Expense,
            includeFixedCosts = false,
            includeBaseIncome = false,
            breakdownMode = BarBreakdownMode.OverUnder,
            displayMode = ChartDisplayMode.Percentage,
            dateMode = ReportDateMode.BNPL,
        )

        assertTrue(categoryChart.series.any { it.label == "Fixed Costs" })
        assertEquals(listOf("Flexible Income", "Flexible Costs"), flexibleChart.series.map { it.label })
        assertEquals(listOf("Net Result"), overUnderChart.series.map { it.label })
    }

    @Test
    fun dayOfWeekAverageUsesUniqueSpendingDays() {
        val chart = DashboardCharts.buildDayOfWeekChart(
            transactions = transactions,
            monthsBack = 1,
            today = LocalDate.of(2026, 6, 30),
            dateMode = ReportDateMode.BNPL,
        )
        val mondayIndex = chart.labels.indexOf("Mon")

        assertEquals(2, chart.counts[mondayIndex])
        assertEquals(57.5, chart.averages[mondayIndex], 0.0)
    }

    @Test
    fun heatmapUsesCalendarMonthsAndTheSelectedDateBasis() {
        val today = LocalDate.of(2026, 6, 26)
        val settings = BudgetSettings.fromJson(budgetSettings)
        val booked = DashboardCharts.buildDayOfWeekHeatmap(
            transactions, 2, today, ReportDateMode.Normal, recurringSettings = settings,
        )
        val spending = DashboardCharts.buildDayOfWeekHeatmap(
            transactions, 2, today, ReportDateMode.BNPL, recurringSettings = settings,
        )
        assertEquals(listOf(YearMonth.of(2026, 5), YearMonth.of(2026, 6)), spending.months)
        assertEquals(500.0, spending.totals.first()[spending.weekdays.indexOf("Fri")], 0.0)
        assertEquals(540.0, booked.totals.last()[booked.weekdays.indexOf("Mon")], 0.0)
        assertEquals(615.0, spending.totals.last()[spending.weekdays.indexOf("Mon")], 0.0)
        assertEquals(25.0, spending.totals.last()[spending.weekdays.indexOf("Tue")], 0.0)
    }

    @Test
    fun monthlyIncomeTrendIncludesRecurringOnlyInTheCombinedSelectionAndNonTravelScope() {
        val settings = BudgetSettings.fromJson(budgetSettings)
        fun trend(scope: ReportScope, categories: Set<String>) = DashboardCharts.buildLineChart(
            transactions, "2026-05", "2026-06", categories, ReportDateMode.Normal,
            scope = scope, type = TransactionType.Income, includeAllCategories = categories.isEmpty(),
            recurringSettings = settings,
        ).series.single().values

        assertEquals(listOf(1500.0, 1700.0), trend(ReportScope.All, emptySet()))
        assertEquals(listOf(0.0, 200.0), trend(ReportScope.All, setOf("Side Gig")))
        assertEquals(listOf(0.0, 0.0), trend(ReportScope.Travel, emptySet()))
    }

    @Test
    fun spendingPaceCalculatesCumulativeSpendingAndBudgetPace() {
        val chart = DashboardCharts.buildSpendingPaceChart(
            transactions = transactions,
            budgetSettings = budgetSettings,
            month = "2026-06",
            today = LocalDate.of(2026, 6, 2),
            dateMode = ReportDateMode.BNPL,
        )

        assertEquals(listOf(1, 2), chart.days)
        assertEquals(900.0, requireNotNull(chart.monthlyBudget), 0.0)
        assertEquals(listOf(40.0, 65.0), chart.cumulativeSpending)
        assertEquals(900.0 / 30.0, chart.budgetPace[0], 0.0001)
        assertEquals(900.0 * 2.0 / 30.0, chart.budgetPace[1], 0.0001)
    }

    @Test
    fun spendingPaceUsesScopedBookedIncomeIndependentOfTheSpendingDateFilter() {
        val homeIncome = transactions.last()
        val rows = transactions + listOf(
            homeIncome.copy(date = "2026-07-01", behaviorDate = "2026-06-20", amount = 300.0),
            homeIncome.copy(owner = CategoryOwner(TransactionType.Income, "travel-gift", CategoryScope.Travel), amount = 100.0),
        )
        val today = LocalDate.of(2026, 6, 30)
        fun chart(scope: ReportScope, mode: ReportDateMode) =
            DashboardCharts.buildSpendingPaceChart(rows, budgetSettings, "2026-06", today, mode, scope)

        val homeBooked = chart(ReportScope.Home, ReportDateMode.Normal)
        val homeSpending = chart(ReportScope.Home, ReportDateMode.BNPL)
        val allSpending = chart(ReportScope.All, ReportDateMode.BNPL)
        assertEquals(900.0, homeBooked.budgetPace.last(), 0.0)
        assertEquals(homeBooked.budgetPace, homeSpending.budgetPace)
        assertEquals(1_000.0, allSpending.budgetPace.last(), 0.0)
        assertEquals(65.0, homeBooked.cumulativeSpending.last(), 0.0)
        assertEquals(140.0, homeSpending.cumulativeSpending.last(), 0.0)
        assertTrue(chart(ReportScope.Travel, ReportDateMode.BNPL).budgetPace.isEmpty())
    }

    @Test
    fun allReportsKeepSameNamedCategoriesSeparateAndBudgetStatusHomeOnly() {
        val home = CategoryOwner(TransactionType.Expense, "food", CategoryScope.Home)
        val travel = CategoryOwner(TransactionType.Expense, "travel-food-demo", CategoryScope.Travel)
        val rows = listOf(
            transactions[0].copy(owner = home),
            transactions[1].copy(owner = travel),
        )
        val chart = DashboardCharts.buildPieChart(
            rows, budgetSettings, "2026-06", type = TransactionType.Expense,
            includeFixedCosts = true, includeBaseIncome = false, showBudgetStatus = true,
            sortByValue = false, dateMode = ReportDateMode.Normal, scope = ReportScope.All,
        )
        assertEquals(mapOf("Fixed Costs" to 500.0, "Food (Home)" to 40.0, "Food (Travel)" to 25.0),
            chart.entries.associate { it.label to it.value },
        )
        assertTrue(chart.budgetInfo.single().startsWith("Food (Home):"))

        val line = DashboardCharts.buildLineChart(
            rows, "2026-06", "2026-06", emptySet(), ReportDateMode.Normal,
            scope = ReportScope.All, selectedCategoryOwners = setOf(travel),
        )
        assertEquals("Food (Travel)", line.series.single().label)
        assertEquals(listOf(25.0), line.series.single().values)
    }

    @Test
    fun travelReportsNeverIncludeRecurringOrTargets() {
        val travel = CategoryOwner(TransactionType.Expense, "travel-food-demo", CategoryScope.Travel)
        val rows = transactions + transactions[1].copy(owner = travel, amount = 5.0)
        val month = YearMonth.of(2026, 6)
        val pie = DashboardCharts.buildPieChart(
            rows, budgetSettings, month.toString(), type = TransactionType.Expense,
            includeFixedCosts = true, includeBaseIncome = true, showBudgetStatus = true,
            sortByValue = false, dateMode = ReportDateMode.Normal, scope = ReportScope.Travel,
        )
        assertEquals("Food", pie.entries.single().label)
        assertEquals(5.0, pie.entries.single().value, 0.0)
        assertTrue(pie.budgetInfo.isEmpty())

        val bar = DashboardCharts.buildHistoricalBarChart(
            rows, budgetSettings, categories, 2, month, TransactionType.Expense,
            true, true, BarBreakdownMode.OverUnder, ChartDisplayMode.Value, ReportDateMode.Normal, ReportScope.Travel,
        )
        assertEquals(listOf(0.0, 5.0), bar.series.map { it.values.last() })
        val pace = DashboardCharts.buildSpendingPaceChart(
            rows, budgetSettings, month.toString(), month.atDay(2), ReportDateMode.Normal, ReportScope.Travel,
        )
        assertNull(pace.monthlyBudget)
        assertTrue(pace.budgetPace.isEmpty())
        assertEquals(listOf(0.0, 5.0), pace.cumulativeSpending)

        val travelTotals = FinanceAggregator.buildInsightsSummary(rows, budgetSettings, month, scope = ReportScope.Travel).totals
        val homeTotals = FinanceAggregator.buildInsightsSummary(rows, budgetSettings, month, scope = ReportScope.Home).totals
        assertEquals(5.0, travelTotals.expenses, 0.0)
        assertEquals(0.0, travelTotals.income, 0.0)
        assertEquals(565.0, homeTotals.expenses, 0.0)
        assertEquals(1700.0, homeTotals.income, 0.0)
    }

    private val categories = CategoryState(
        expenses = listOf("Food", "Shopping", "Travel"),
        incomes = listOf("Side Gig", "Gift"),
    )

    private val transactions = listOf(
        FinanceTransaction("food-1", "food-1", TransactionType.Expense, "2026-06-01", 40.0, "Food", "Groceries", null),
        FinanceTransaction("food-2", "food-2", TransactionType.Expense, "2026-06-02", 25.0, "Food", "Lunch", null),
        FinanceTransaction("bnpl", "bnpl", TransactionType.Expense, "2026-07-01", 75.0, "Shopping", "BNPL shoes", "2026-06-22"),
        FinanceTransaction("travel", "travel", TransactionType.Expense, "2026-07-03", 60.0, "Travel", "Train", null),
        FinanceTransaction("side", "side", TransactionType.Income, "2026-06-05", 200.0, "Side Gig", "Project", null),
    )

    private val budgetSettings = Json.parseToJsonElement(
        """
        {
          "monthly_income": [
            { "amount": 1500, "description": "Base", "start_date": "2026-01-01", "end_date": null }
          ],
          "fixed_costs": [
            { "amount": 500, "desc": "Rent", "start_date": "2026-01-01", "end_date": null }
          ],
          "daily_savings_goal": 10,
          "category_budgets": {
            "Expense": {
              "Food": 40,
              "Shopping": 20
            }
          }
        }
        """.trimIndent(),
    ).jsonObject
}
