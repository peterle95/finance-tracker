package com.peterle95.financetracker.domain

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs

enum class ProjectionMode {
    TargetSavings,
    NetWorthTrend,
}

internal data class ProjectionPoint(val month: YearMonth, val change: Double, val balance: Double)

internal data class ProjectionResult(
    val startingBalance: Double,
    val points: List<ProjectionPoint>,
    val sourceSnapshot: AssetSnapshot?,
    val intervals: List<NetWorthInterval>,
    val averageMonthlyChange: Double,
)

internal data class NetWorthInterval(val fromDate: String, val toDate: String, val change: Double)

object ProjectionService {
    fun projectionText(
        budgetSettings: BudgetSettings,
        numMonths: Int,
        mode: ProjectionMode = ProjectionMode.TargetSavings,
        historyMonths: Int = 12,
        today: LocalDate = LocalDate.now(),
    ): String {
        val result = calculate(budgetSettings, numMonths, mode, historyMonths, today)
        return when (mode) {
            ProjectionMode.TargetSavings -> buildTargetSavingsProjection(budgetSettings, checkNotNull(result))
            ProjectionMode.NetWorthTrend -> buildNetWorthTrendProjection(budgetSettings, historyMonths, result)
        }
    }

    internal fun calculate(
        settings: BudgetSettings,
        numMonths: Int,
        mode: ProjectionMode,
        historyMonths: Int,
        today: LocalDate,
    ): ProjectionResult? {
        val snapshots = if (mode == ProjectionMode.NetWorthTrend) settings.assetSnapshots.sortedBy { it.date } else emptyList()
        if (mode == ProjectionMode.NetWorthTrend && snapshots.size < 2) return null
        val intervals = snapshots.zipWithNext { first, second ->
            NetWorthInterval(first.date, second.date, second.netWorth - first.netWorth)
        }.takeLast(historyMonths.coerceAtLeast(1))
        val average = if (intervals.isEmpty()) 0.0 else intervals.map { it.change }.average()
        val source = snapshots.lastOrNull()
        val startingBalance = source?.netWorth ?: settings.balances.netWorth
        var balance = startingBalance
        var date = today
        val points = List(numMonths.coerceAtLeast(0)) {
            val nextDate = date.plusMonths(1)
            val change = if (source == null) settings.dailySavingsGoal * ChronoUnit.DAYS.between(date, nextDate) else average
            date = nextDate
            balance += change
            ProjectionPoint(YearMonth.from(date), change, balance)
        }
        return ProjectionResult(startingBalance, points, source, intervals, average)
    }

    private fun buildTargetSavingsProjection(settings: BudgetSettings, result: ProjectionResult): String {
        val bank = settings.balances.bankAccount
        val wallet = settings.balances.wallet
        val savings = settings.balances.savings
        val investments = settings.balances.investments
        val moneyLent = settings.balances.moneyLent
        val dailyGoal = settings.dailySavingsGoal

        return buildString {
            appendLine("=".repeat(80))
            appendLine("FINANCIAL PROJECTION (TARGET SAVINGS)")
            appendLine("=".repeat(80))
            appendLine()
            appendLine("This report projects your total financial balance (Bank + Wallet + Savings + Investments + Money Lent).")
            appendLine("It assumes you will meet your daily savings goal every day.")
            appendLine()
            appendLine("Bank Account Balance:       ${eurPadded(bank, 10)}")
            appendLine("Wallet Balance:             ${eurPadded(wallet, 10)}")
            appendLine("Current Savings Balance:    ${eurPadded(savings, 10)}")
            appendLine("Current Investment Balance: ${eurPadded(investments, 10)}")
            appendLine("Money Lent Balance:         ${eurPadded(moneyLent, 10)}")
            appendLine("-----------------------------------------")
            appendLine("Total Starting Balance:     ${eurPadded(result.startingBalance, 10)}")
            appendLine("Target Daily Savings Goal:  ${eurPadded(dailyGoal, 10)}")
            appendLine("-".repeat(80))
            appendLine()
            appendLine(formatRow("Projection period", "Projected Monthly Savings", "Projected Total Balance"))
            appendLine("-".repeat(80))

            result.points.forEach { point ->
                appendLine(formatRow(projectionPeriod(point.month), eur(point.change), eur(point.balance)))
            }

            appendLine("-".repeat(80))
        }
    }

    private fun buildNetWorthTrendProjection(
        settings: BudgetSettings,
        historyMonths: Int,
        result: ProjectionResult?,
    ): String {
        return buildString {
            appendLine("=".repeat(80))
            appendLine("FINANCIAL PROJECTION (NET WORTH TREND)")
            appendLine("=".repeat(80))
            appendLine()
            appendLine("This report projects your net worth using the average month-by-month change from your snapshot history.")
            appendLine()

            if (result == null || result.sourceSnapshot == null) {
                appendLine("Not enough snapshot history to calculate a month-by-month trend.")
                appendLine("Please record at least two net worth snapshots and try again.")
                return@buildString
            }

            val latestSnapshot = result.sourceSnapshot
            appendLine("Snapshots available: ${settings.assetSnapshots.size}")
            appendLine("Month-to-month changes available: ${settings.assetSnapshots.size - 1}")
            appendLine("Months requested for analysis: ${historyMonths.coerceAtLeast(1)}")
            appendLine("Months used for analysis: ${result.intervals.size}")
            appendLine("Latest snapshot date: ${latestSnapshot.date}")
            appendLine("Latest net worth: ${eur(latestSnapshot.netWorth)}")
            appendLine("-".repeat(80))
            appendLine("AVERAGE CALCULATION DETAILS")
            appendLine(formatRow("Period", "Net Worth Change"))
            appendLine("-".repeat(80))

            for (interval in result.intervals) {
                val period = "${interval.fromDate} \u2192 ${interval.toDate}"
                appendLine(formatRow(period, signedEur(interval.change)))
            }

            val changeTerms = result.intervals.joinToString(" + ") { eur(it.change) }
            appendLine("-".repeat(80))
            appendLine("Average month-by-month change = ($changeTerms) / ${result.intervals.size}")
            appendLine("Average month-by-month change = ${signedEur(result.averageMonthlyChange)}")
            appendLine("-".repeat(80))
            appendLine()
            appendLine(formatRow("Projection period", "Projected Net Worth Change", "Projected Net Worth"))
            appendLine("-".repeat(80))

            result.points.forEach { point ->
                appendLine(
                    formatRow(projectionPeriod(point.month), signedEur(point.change), eur(point.balance)),
                )
            }

            appendLine("-".repeat(80))
        }
    }

    private fun projectionPeriod(month: YearMonth): String = "${month.minusMonths(1)} \u2192 $month"

    private fun formatRow(col1: String, col2: String, col3: String = ""): String {
        val padded1 = col1.padEnd(21)
        val padded2 = col2.padEnd(30)
        return if (col3.isEmpty()) "$padded1 $padded2" else "$padded1 $padded2 $col3"
    }

    private fun eur(value: Double): String {
        val sign = if (value < 0) "-" else ""
        return "$sign\u20AC%,.2f".format(abs(value))
    }

    private fun eurPadded(value: Double, width: Int): String {
        val sign = if (value < 0) "-" else ""
        val num = "$sign\u20AC%,.2f".format(abs(value))
        return num.padStart(width + 1)
    }

    private fun signedEur(value: Double): String {
        val sign = if (value >= 0) "+" else "-"
        return "$sign\u20AC%,.2f".format(abs(value))
    }
}
