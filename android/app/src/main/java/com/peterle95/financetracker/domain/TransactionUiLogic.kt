package com.peterle95.financetracker.domain

import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

data class TransactionBookingDates(
    val date: String,
    val behaviorDate: String?,
)

data class TransactionDraft(
    val type: TransactionType = TransactionType.Expense,
    val amount: String = "",
    val description: String = "",
    val date: String = todayIsoDate(),
    val isBnpl: Boolean = false,
    val scope: CategoryScope? = null,
    val owner: CategoryOwner? = null,
    val directoryUri: String? = null,
    val transactionId: String = UUID.randomUUID().toString(),
    val saveAttempted: Boolean = false,
) {
    fun entryScope(recordingMode: CategoryScope): CategoryScope = scope ?: recordingMode

    fun selectCategory(option: CategoryOption, recordingMode: CategoryScope, directoryUri: String): TransactionDraft {
        if (belongsToOtherDirectory(directoryUri) || option.owner.type != type || option.owner.scope != entryScope(recordingMode)) {
            return this
        }
        return copy(scope = option.owner.scope, owner = option.owner, directoryUri = directoryUri)
    }

    fun belongsToOtherDirectory(directoryUri: String?): Boolean = this.directoryUri != null && this.directoryUri != directoryUri

    fun changeType(type: TransactionType): TransactionDraft =
        if (this.type == type) this else copy(type = type, owner = null, isBnpl = false)

    fun selectedCategory(options: List<CategoryOption>): CategoryOption? = options.firstOrNull { it.owner == owner }
}

object TransactionUiLogic {
    const val ALL_MONTHS_KEY = "ALL"

    private val monthFormatter = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH)

    fun bookingDatesFor(type: TransactionType, selectedDate: String, isBnpl: Boolean): TransactionBookingDates {
        require(!(isBnpl && type != TransactionType.Expense)) { "BNPL is only available for expenses." }
        return if (isBnpl) {
            TransactionBookingDates(
                date = bookedDateForBnpl(selectedDate),
                behaviorDate = selectedDate,
            )
        } else {
            TransactionBookingDates(date = selectedDate, behaviorDate = null)
        }
    }

    fun bookedDateForBnpl(selectedDate: String): String =
        LocalDate.parse(selectedDate)
            .plusMonths(1)
            .withDayOfMonth(1)
            .toString()

    fun availableMonthKeys(
        transactions: List<FinanceTransaction>,
        currentMonth: YearMonth = YearMonth.now(),
    ): List<String> =
        (transactions.mapNotNull { transaction ->
            runCatching { YearMonth.parse(transaction.date.take(7)) }.getOrNull()
        } + currentMonth)
            .distinct()
            .sortedDescending()
            .map { it.toString() }

    fun monthLabel(monthKey: String): String =
        if (monthKey == ALL_MONTHS_KEY) {
            "All months"
        } else {
            YearMonth.parse(monthKey).format(monthFormatter)
        }

    fun listKeys(transactions: List<FinanceTransaction>): List<String> {
        val occurrences = mutableMapOf<String, Int>()
        return transactions.map { transaction ->
            val identity = transaction.uiKey
            val occurrence = occurrences.getOrDefault(identity, 0)
            occurrences[identity] = occurrence + 1
            "$occurrence:$identity"
        }
    }

    fun filterTransactions(
        transactions: List<FinanceTransaction>,
        selectedMonthKey: String,
        categoryFilter: String,
        typeFilter: TransactionType?,
        searchText: String,
        scope: ReportScope = ReportScope.All,
        categoryScopeFilter: CategoryScope? = null,
    ): List<FinanceTransaction> {
        val normalizedSearch = searchText.trim()
        return transactions
            .filter { row ->
                val rowMonth = row.date.take(7)
                (selectedMonthKey == ALL_MONTHS_KEY || rowMonth == selectedMonthKey) &&
                    scope.includes(row.scope) &&
                    (typeFilter == null || row.type == typeFilter) &&
                    (categoryScopeFilter == null || row.scope == categoryScopeFilter) &&
                    (categoryFilter.isBlank() || (categoryFilter == "All" && categoryScopeFilter == null) ||
                        row.category == categoryFilter) &&
                    (
                        normalizedSearch.isBlank() ||
                            "${row.description} ${row.category}".contains(normalizedSearch, ignoreCase = true)
                        )
            }
            .sortedWith(
                compareByDescending<FinanceTransaction> { it.date }
                    .thenByDescending { it.behaviorDate.orEmpty() }
                    .thenByDescending { it.category },
            )
    }
}
