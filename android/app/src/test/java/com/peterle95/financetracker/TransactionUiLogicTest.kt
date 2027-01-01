package com.peterle95.financetracker

import com.peterle95.financetracker.domain.CategoryOption
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionDraft
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.domain.TransactionType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.time.YearMonth

class TransactionUiLogicTest {
    @Test
    fun payNextMonthIsOptInAndResetsWhenChangingType() {
        val home = CategoryOption(CategoryOwner(TransactionType.Expense, "food", CategoryScope.Home), "Food")
        val draft = TransactionDraft().selectCategory(home, CategoryScope.Home, "content://finance.test/tree/one")
        assertFalse(draft.isBnpl)

        val income = draft.copy(isBnpl = true).changeType(TransactionType.Income)
        val expense = income.changeType(TransactionType.Expense)
        assertFalse(income.isBnpl)
        assertFalse(expense.isBnpl)
        assertNull(expense.selectedCategory(listOf(home)))
        assertEquals(draft.transactionId, expense.transactionId)
    }

    @Test
    fun normalExpenseKeepsSelectedDate() {
        val dates = TransactionUiLogic.bookingDatesFor(
            type = TransactionType.Expense,
            selectedDate = "2026-06-16",
            isBnpl = false,
        )

        assertEquals("2026-06-16", dates.date)
        assertNull(dates.behaviorDate)
    }

    @Test
    fun bnplExpenseBooksFirstDayOfNextMonth() {
        val dates = TransactionUiLogic.bookingDatesFor(
            type = TransactionType.Expense,
            selectedDate = "2026-06-16",
            isBnpl = true,
        )

        assertEquals("2026-07-01", dates.date)
        assertEquals("2026-06-16", dates.behaviorDate)
    }

    @Test
    fun bnplExpenseHandlesYearBoundary() {
        val dates = TransactionUiLogic.bookingDatesFor(
            type = TransactionType.Expense,
            selectedDate = "2026-12-15",
            isBnpl = true,
        )

        assertEquals("2027-01-01", dates.date)
        assertEquals("2026-12-15", dates.behaviorDate)
    }

    @Test
    fun bnplIsRejectedForIncome() {
        assertThrows(IllegalArgumentException::class.java) {
            TransactionUiLogic.bookingDatesFor(
                type = TransactionType.Income,
                selectedDate = "2026-06-16",
                isBnpl = true,
            )
        }
    }

    @Test
    fun monthOptionsIncludeCurrentMonthAndTransactionMonthsNewestFirst() {
        val months = TransactionUiLogic.availableMonthKeys(
            transactions = rows,
            currentMonth = YearMonth.of(2026, 8),
        )

        assertEquals(listOf("2026-08", "2026-07", "2026-06"), months)
    }

    @Test
    fun monthFilterUsesBookingDateNotBehaviorDate() {
        val july = TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = "2026-07",
            categoryFilter = "All",
            typeFilter = null,
            searchText = "",
        )
        val june = TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = "2026-06",
            categoryFilter = "All",
            typeFilter = null,
            searchText = "",
        )

        assertEquals(listOf("july-income", "bnpl"), july.map { it.uiKey })
        assertEquals(listOf("june-food"), june.map { it.uiKey })
    }

    @Test
    fun allMonthsShowsAllTransactions() {
        val filtered = TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = TransactionUiLogic.ALL_MONTHS_KEY,
            categoryFilter = "All",
            typeFilter = null,
            searchText = "",
        )

        assertEquals(listOf("july-income", "bnpl", "june-food"), filtered.map { it.uiKey })
    }

    @Test
    fun transactionsSortByBookingDateThenBehaviorDateThenCategory() {
        val sameDayRows = listOf(
            FinanceTransaction("third", "third", TransactionType.Expense, "2026-09-01", 1.0, "Bakery", "Third", "2026-08-02"),
            FinanceTransaction("first", "first", TransactionType.Expense, "2026-09-01", 1.0, "Bar", "First", "2026-08-08"),
            FinanceTransaction("second", "second", TransactionType.Expense, "2026-09-01", 1.0, "Cafe", "Second", "2026-08-02"),
        )

        val filtered = TransactionUiLogic.filterTransactions(
            transactions = sameDayRows,
            selectedMonthKey = TransactionUiLogic.ALL_MONTHS_KEY,
            categoryFilter = "All",
            typeFilter = null,
            searchText = "",
        )

        assertEquals(listOf("first", "second", "third"), filtered.map { it.uiKey })
    }

    @Test
    fun listKeysKeepIdenticalAndCrossOwnerDuplicatesDistinct() {
        val home = rows.first().copy(owner = CategoryOwner(TransactionType.Expense, "food", CategoryScope.Home))
        val travel = home.copy(owner = CategoryOwner(TransactionType.Expense, "travel-food", CategoryScope.Travel))
        val transactions = listOf(home, home, travel)
        val keys = TransactionUiLogic.listKeys(transactions)

        assertEquals(3, keys.distinct().size)
        assertEquals(keys, TransactionUiLogic.listKeys(listOf(rows.last()) + transactions).drop(1))
    }

    @Test
    fun monthAndCategoryFiltersCombine() {
        val filtered = TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = "2026-07",
            categoryFilter = "Food",
            typeFilter = TransactionType.Expense,
            searchText = "klarna",
        )

        assertEquals(listOf("bnpl"), filtered.map { it.uiKey })
    }

    @Test
    fun searchMatchesDescriptionAndCategoryCaseInsensitively() {
        val filtered = TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = TransactionUiLogic.ALL_MONTHS_KEY,
            categoryFilter = "",
            typeFilter = null,
            searchText = "  fOoD ",
        )

        assertEquals(listOf("bnpl", "june-food"), filtered.map { it.uiKey })
    }

    @Test
    fun pinnedDraftKeepsScopeAndFieldsUntilExplicitReplacementOrDiscard() {
        val home = CategoryOption(CategoryOwner(TransactionType.Expense, "food", CategoryScope.Home), "Food")
        val travel = CategoryOption(CategoryOwner(TransactionType.Expense, "travel-food-demo", CategoryScope.Travel), "Food")
        val replacement = home.copy(owner = home.owner.copy(fileKey = "food-replacement"))
        val original = TransactionDraft(amount = "14.50", description = "Dinner", date = "2026-08-31")
        val directory = "content://finance.test/tree/one"
        val chosen = original.selectCategory(home, CategoryScope.Home, directory)

        assertEquals(CategoryScope.Home, chosen.entryScope(CategoryScope.Travel))
        assertEquals(home, chosen.selectedCategory(listOf(travel, home)))
        assertNull(chosen.selectedCategory(listOf(travel, replacement)))
        assertEquals(chosen, chosen.selectCategory(travel, CategoryScope.Travel, directory))
        val replaced = chosen.selectCategory(replacement, CategoryScope.Travel, directory)
        assertEquals(chosen.copy(owner = replacement.owner), replaced)
        assertEquals(CategoryScope.Home, replaced.changeType(TransactionType.Income).entryScope(CategoryScope.Travel))
        assertEquals(CategoryScope.Travel, TransactionDraft().entryScope(CategoryScope.Travel))
    }

    @Test
    fun draftRetainsSaveIdAndRejectsSameOwnerInAnotherDirectory() {
        val home = CategoryOption(CategoryOwner(TransactionType.Expense, "food", CategoryScope.Home), "Food")
        val firstDirectory = "content://finance.test/tree/one"
        val secondDirectory = "content://finance.test/tree/two"
        val draft = TransactionDraft().selectCategory(home, CategoryScope.Home, firstDirectory)
        val retry = draft.copy(saveAttempted = true, amount = "18")
        assertEquals(draft.transactionId, retry.transactionId)
        assertEquals(retry, retry.selectCategory(home, CategoryScope.Home, secondDirectory))
        assertEquals(true, retry.belongsToOtherDirectory(secondDirectory))
        assertNotEquals(retry.transactionId, TransactionDraft().transactionId)
    }

    @Test
    fun transactionReportSeparatesScopeFromCategoryName() {
        val travel = rows.first().copy(
            uiKey = "travel",
            owner = CategoryOwner(TransactionType.Expense, "travel-food-demo", CategoryScope.Travel),
        )
        val all = rows + travel
        val month = TransactionUiLogic.ALL_MONTHS_KEY
        assertEquals(listOf("travel"), TransactionUiLogic.filterTransactions(
            all, month, "All", null, "", scope = ReportScope.Travel,
        ).map { it.uiKey })
        assertEquals(listOf("bnpl", "june-food"), TransactionUiLogic.filterTransactions(
            all, month, "Food", null, "", scope = ReportScope.All, categoryScopeFilter = CategoryScope.Home,
        ).map { it.uiKey })
    }

    private val rows = listOf(
        FinanceTransaction("bnpl", "bnpl", TransactionType.Expense, "2026-07-01", 45.0, "Food", "Klarna", "2026-06-16"),
        FinanceTransaction("july-income", "july-income", TransactionType.Income, "2026-07-15", 100.0, "Gift", "Gift", null),
        FinanceTransaction("june-food", "june-food", TransactionType.Expense, "2026-06-20", 12.0, "Food", "Lunch", null),
    )
}
