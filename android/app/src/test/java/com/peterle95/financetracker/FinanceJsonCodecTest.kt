package com.peterle95.financetracker

import com.peterle95.financetracker.data.FinanceJsonCodec
import com.peterle95.financetracker.data.FinanceJsonFileStore
import com.peterle95.financetracker.domain.AssetBalances
import com.peterle95.financetracker.domain.CategoryDefaults
import com.peterle95.financetracker.domain.Loan
import com.peterle95.financetracker.domain.SavingsGoal
import com.peterle95.financetracker.domain.SavingsGoals
import com.peterle95.financetracker.domain.TransactionType
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinanceJsonCodecTest {
    @Test
    fun loadingJsonDocumentFromTextAppliesDefaultsAndPreservesFields() {
        val document = FinanceJsonCodec.parse(sampleJson)

        assertEquals(2, document.transactions.size)
        val expense = document.transactions.first { it.type == TransactionType.Expense }
        assertNull(expense.exportId)
        assertEquals("2026-06-09", expense.behaviorDate)
        assertEquals(CategoryDefaults.expense, document.categories.expenses)
        assertEquals(42.0, document.budgetSettings["bank_account_balance"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertTrue(document.topLevelExtra.containsKey("unexpected_root"))
        assertTrue(document.records.first().extraJson.containsKey("note"))
    }

    @Test
    fun addingTransactionPreservesUnknownFieldsAndBudgetSettings() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.addTransaction(
            document = document,
            type = TransactionType.Expense,
            date = "2026-06-12",
            amount = 8.25,
            category = "Food",
            description = "Coffee",
            id = "android-uuid",
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject

        assertEquals("root", root["unexpected_root"]!!.jsonPrimitive.content)
        assertEquals(42.0, root["budget_settings"]!!.jsonObject["bank_account_balance"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertEquals("kept", root["expenses"]!!.jsonArray[0].jsonObject["note"]!!.jsonPrimitive.content)
        val added = root["expenses"]!!.jsonArray[1].jsonObject
        assertEquals("android-uuid", added["id"]!!.jsonPrimitive.content)
        assertEquals("2026-06-12", added["date"]!!.jsonPrimitive.content)
        assertFalse(added.containsKey("behavior_date"))
    }

    @Test
    fun addingBnplTransactionWritesBehaviorDateAndPreservesUnknownFields() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.addTransaction(
            document = document,
            type = TransactionType.Expense,
            date = "2026-07-01",
            amount = 48.0,
            category = "Shopping",
            description = "Pay next month",
            behaviorDate = "2026-06-16",
            id = "android-bnpl",
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject
        val added = root["expenses"]!!.jsonArray[1].jsonObject

        assertEquals("root", root["unexpected_root"]!!.jsonPrimitive.content)
        assertEquals("kept", root["expenses"]!!.jsonArray[0].jsonObject["note"]!!.jsonPrimitive.content)
        assertEquals("2026-07-01", added["date"]!!.jsonPrimitive.content)
        assertEquals("2026-06-16", added["behavior_date"]!!.jsonPrimitive.content)
    }

    @Test
    fun deletingTransactionUsesExportedId() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.deleteTransactionByExportId(document, "income-1")
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject

        assertEquals(0, root["incomes"]!!.jsonArray.size)
        assertEquals(1, root["expenses"]!!.jsonArray.size)
    }

    @Test
    fun updatingTransactionByExportIdPreservesIdAndExtraFields() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.updateTransactionByExportId(
            document = document,
            exportId = "income-1",
            type = TransactionType.Income,
            date = "2026-06-02",
            amount = 1100.0,
            category = "Salary",
            description = "Updated pay",
            behaviorDate = null,
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject
        val income = root["incomes"]!!.jsonArray.single().jsonObject

        assertEquals("income-1", income["id"]!!.jsonPrimitive.content)
        assertEquals("2026-06-02", income["date"]!!.jsonPrimitive.content)
        assertEquals(1100.0, income["amount"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertEquals("Updated pay", income["description"]!!.jsonPrimitive.content)
        assertFalse(income.containsKey("behavior_date"))
        assertEquals("kept", root["expenses"]!!.jsonArray[0].jsonObject["note"]!!.jsonPrimitive.content)
    }

    @Test
    fun updatingTransactionTypeMovesRecordBetweenArrays() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.updateTransactionByExportId(
            document = document,
            exportId = "income-1",
            type = TransactionType.Expense,
            date = "2026-06-03",
            amount = 50.0,
            category = "Food",
            description = "Moved to expense",
            behaviorDate = "2026-06-02",
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject

        assertEquals(0, root["incomes"]!!.jsonArray.size)
        assertEquals(2, root["expenses"]!!.jsonArray.size)
        val moved = root["expenses"]!!.jsonArray[1].jsonObject
        assertEquals("income-1", moved["id"]!!.jsonPrimitive.content)
        assertEquals("2026-06-03", moved["date"]!!.jsonPrimitive.content)
        assertEquals("2026-06-02", moved["behavior_date"]!!.jsonPrimitive.content)
    }

    @Test
    fun editingCategoriesWritesThemBackToJson() {
        val document = FinanceJsonCodec.parse(sampleJson)
        val updated = FinanceJsonCodec.updateCategories(
            document = document,
            type = TransactionType.Expense,
            categories = listOf("Travel", "Sweets", "Sparkasse", "Sweets"),
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject
        val categories = root["categories"]!!.jsonObject["Expense"]!!.jsonArray.map { it.jsonPrimitive.content }

        assertEquals(listOf("Sparkasse", "Sweets", "Travel"), categories)
    }

    @Test
    fun sharedDesktopDefaultsAreAvailableToAndroid() {
        val document = FinanceJsonCodec.parse(
            """
            {
              "expenses": [],
              "incomes": [],
              "budget_settings": {
                "default_behaviors": {
                  "includeNegativeCarryover": false,
                  "projectionMode": "net-worth",
                  "reportView": "history",
                  "reportType": "Income",
                  "reportDateBasis": "behavior",
                  "reportHistoryMode": "over-under",
                  "reportHistoryDisplay": "percentage",
                  "reportIncludeRecurring": true,
                  "reportShowHistoryLabels": true
                },
                "default_ranges": {
                  "projectionMonths": 18,
                  "projectionHistoryMonths": 9,
                  "carryoverMonths": 7,
                  "reportHistoryMonths": 8,
                  "reportLineMonths": 5
                }
              },
              "categories": {}
            }
            """.trimIndent(),
        )

        assertFalse(document.budgetSettingsModel.defaultBehaviors.includeNegativeCarryover)
        assertEquals("net-worth", document.budgetSettingsModel.defaultBehaviors.projectionMode)
        assertEquals("history", document.budgetSettingsModel.defaultBehaviors.reportView)
        assertEquals("Income", document.budgetSettingsModel.defaultBehaviors.reportType)
        assertEquals("behavior", document.budgetSettingsModel.defaultBehaviors.reportDateBasis)
        assertEquals("over-under", document.budgetSettingsModel.defaultBehaviors.reportHistoryMode)
        assertEquals("percentage", document.budgetSettingsModel.defaultBehaviors.reportHistoryDisplay)
        assertTrue(document.budgetSettingsModel.defaultBehaviors.reportIncludeRecurring)
        assertTrue(document.budgetSettingsModel.defaultBehaviors.reportShowHistoryLabels)
        assertEquals(18, document.budgetSettingsModel.defaultRanges.projectionMonths)
        assertEquals(9, document.budgetSettingsModel.defaultRanges.projectionHistoryMonths)
        assertEquals(7, document.budgetSettingsModel.defaultRanges.carryoverMonths)
        assertEquals(8, document.budgetSettingsModel.defaultRanges.reportHistoryMonths)
        assertEquals(5, document.budgetSettingsModel.defaultRanges.reportLineMonths)
    }

    @Test
    fun typedBudgetSettingsReadLegacyMonthlyIncome() {
        val document = FinanceJsonCodec.parse(
            """
            {
              "expenses": [],
              "incomes": [],
              "budget_settings": {
                "monthly_income": 1234,
                "fixed_costs": []
              },
              "categories": {}
            }
            """.trimIndent(),
        )

        assertEquals(1234.0, document.budgetSettingsModel.monthlyIncome.single().amount, 0.0)
        assertEquals("Base Income", document.budgetSettingsModel.monthlyIncome.single().description)
    }

    @Test
    fun budgetMutationPreservesDesktopOnlyFieldsAndUnknownNestedFields() {
        val document = FinanceJsonCodec.parse(budgetSettingsJson)
        val updated = FinanceJsonCodec.updateBalances(
            document,
            AssetBalances(
                bankAccount = 10.0,
                wallet = 20.0,
                savings = 30.0,
                investments = 40.0,
                moneyLent = 50.0,
                hasAnyBalanceField = true,
            ),
        )
        val root = Json.parseToJsonElement(FinanceJsonCodec.encode(updated)).jsonObject
        val budget = root["budget_settings"]!!.jsonObject

        assertEquals("root", root["unexpected_root"]!!.jsonPrimitive.content)
        assertEquals("keep-me", budget["desktop_only"]!!.jsonPrimitive.content)
        assertTrue(budget["ai_settings"]!!.jsonObject.containsKey("api_key"))
        assertEquals("monthly", budget["fixed_costs"]!!.jsonArray[0].jsonObject["cadence"]!!.jsonPrimitive.content)
        assertEquals("kept", root["expenses"]!!.jsonArray[0].jsonObject["note"]!!.jsonPrimitive.content)
        assertEquals(10.0, budget["bank_account_balance"]!!.jsonPrimitive.content.toDouble(), 0.0)
    }

    @Test
    fun updatingRecurringBudgetRowsPreservesUnknownRowFields() {
        val document = FinanceJsonCodec.parse(budgetSettingsJson)
        val income = document.budgetSettingsModel.monthlyIncome.single()
        val fixedCost = document.budgetSettingsModel.fixedCosts.single()
        val updatedIncome = FinanceJsonCodec.updateIncomeSource(
            document,
            income.key,
            income.copy(amount = 2600.0, description = "Updated Salary"),
        )
        val updatedCost = FinanceJsonCodec.updateFixedCost(
            updatedIncome,
            fixedCost.key,
            fixedCost.copy(amount = 950.0, description = "Updated Rent"),
        )
        val budget = Json.parseToJsonElement(FinanceJsonCodec.encode(updatedCost))
            .jsonObject["budget_settings"]!!
            .jsonObject

        assertEquals(
            "kept",
            budget["monthly_income"]!!.jsonArray[0].jsonObject["payroll_id"]!!.jsonPrimitive.content,
        )
        assertEquals(
            "monthly",
            budget["fixed_costs"]!!.jsonArray[0].jsonObject["cadence"]!!.jsonPrimitive.content,
        )
    }

    @Test
    fun recordAssetSnapshotWritesDesktopCompatibleShape() {
        val document = FinanceJsonCodec.parse(budgetSettingsJson)
        val updated = FinanceJsonCodec.recordAssetSnapshot(document, "2026-06-18", "Android")
        val snapshot = Json.parseToJsonElement(FinanceJsonCodec.encode(updated))
            .jsonObject["budget_settings"]!!
            .jsonObject["asset_snapshots"]!!
            .jsonArray
            .last()
            .jsonObject

        assertEquals("2026-06-18", snapshot["date"]!!.jsonPrimitive.content)
        assertEquals("Android", snapshot["note"]!!.jsonPrimitive.content)
        assertTrue(snapshot.containsKey("bank_balance"))
        assertTrue(snapshot.containsKey("wallet_balance"))
        assertTrue(snapshot.containsKey("savings_balance"))
        assertTrue(snapshot.containsKey("investment_balance"))
        assertTrue(snapshot.containsKey("money_lent_balance"))
        assertTrue(snapshot.containsKey("net_worth"))
    }

    @Test
    fun loanMutationsPreserveDesktopShapeAndAdjustBalanceByDelta() {
        val document = FinanceJsonCodec.parse(budgetSettingsJson)

        val updatedExisting = FinanceJsonCodec.updateLoan(
            document,
            "loan-1",
            Loan(borrower = "Ana Maria", amount = 7.0, description = "Updated lunch", notes = "Pay back Friday", date = "2026-06-20"),
        )
        val added = FinanceJsonCodec.addLoan(
            updatedExisting,
            Loan(id = "loan-2", borrower = "Bob", amount = 20.0, description = "Train", date = "2026-06-19"),
        )
        val returned = FinanceJsonCodec.returnLoan(added, "loan-2")
        val budget = Json.parseToJsonElement(FinanceJsonCodec.encode(returned))
            .jsonObject["budget_settings"]!!
            .jsonObject
        val loans = budget["loans"]!!.jsonArray

        assertEquals(7.0, budget["money_lent_balance"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertEquals(1, loans.size)
        assertEquals("loan-1", loans[0].jsonObject["id"]!!.jsonPrimitive.content)
        assertEquals("Ana Maria", loans[0].jsonObject["borrower"]!!.jsonPrimitive.content)
        assertEquals("2026-06-20", loans[0].jsonObject["date"]!!.jsonPrimitive.content)
        assertEquals("Pay back Friday", loans[0].jsonObject["notes"]!!.jsonPrimitive.content)
        assertEquals("desktop", loans[0].jsonObject["source"]!!.jsonPrimitive.content)
        assertTrue(budget["category_budgets"]!!.jsonObject.containsKey("Custom"))
    }

    @Test
    fun savingsGoalMutationsPreserveDesktopShapeAndMigrateCurrentAmount() {
        val document = FinanceJsonCodec.parse(savingsGoalsJson)
        val existing = document.budgetSettingsModel.savingsGoals.single()

        assertEquals(20.0, existing.allocatedAmount, 0.0)

        val renamed = FinanceJsonCodec.updateSavingsGoal(
            document,
            existing.key,
            existing.copy(name = "Trip Renamed"),
        )
        val renamedTrip = Json.parseToJsonElement(FinanceJsonCodec.encode(renamed))
            .jsonObject["budget_settings"]!!
            .jsonObject["savings_goals"]!!
            .jsonArray[0]
            .jsonObject
        assertTrue(renamedTrip.containsKey("monthly_allocation"))

        val added = FinanceJsonCodec.addSavingsGoal(
            document,
            SavingsGoal(
                name = "Laptop",
                description = "Work machine",
                targetAmount = 80.0,
                priority = "Medium",
                targetDate = "2026-12-31",
                createdDate = "2026-07-07",
            ),
        )
        val allocated = FinanceJsonCodec.allocateSavingsGoal(added, existing.key, 50.0)
        val updated = FinanceJsonCodec.updateSavingsGoal(
            allocated,
            existing.key,
            existing.copy(name = "Trip Updated", targetAmount = 75.0),
        )
        val budget = Json.parseToJsonElement(FinanceJsonCodec.encode(updated))
            .jsonObject["budget_settings"]!!
            .jsonObject
        val goals = budget["savings_goals"]!!.jsonArray
        val trip = goals[0].jsonObject
        val laptop = goals[1].jsonObject

        assertEquals("Trip Updated", trip["name"]!!.jsonPrimitive.content)
        assertEquals(50.0, trip["allocated_amount"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertFalse(trip.containsKey("current_amount"))
        assertFalse(trip.containsKey("monthly_allocation"))
        assertEquals("desktop", trip["source"]!!.jsonPrimitive.content)
        assertEquals("Laptop", laptop["name"]!!.jsonPrimitive.content)
        assertEquals("2026-07-07", laptop["created_date"]!!.jsonPrimitive.content)
        assertTrue(budget["desktop_only"]!!.jsonPrimitive.content == "keep-me")
    }

    @Test
    fun autoDistributingSavingsClearsMonthlyAllocationMarker() {
        val distributed = FinanceJsonCodec.autoDistributeSavings(FinanceJsonCodec.parse(savingsGoalsJson))
        val trip = Json.parseToJsonElement(FinanceJsonCodec.encode(distributed))
            .jsonObject["budget_settings"]!!
            .jsonObject["savings_goals"]!!
            .jsonArray[0]
            .jsonObject

        assertFalse(trip.containsKey("monthly_allocation"))
    }

    @Test
    fun archivedSavingsGoalsKeepTheirAllocationAcrossDistributionAndRestore() {
        val original = FinanceJsonCodec.parse(savingsGoalsJson)
        val trip = original.budgetSettingsModel.savingsGoals.single()
        val archived = FinanceJsonCodec.setSavingsGoalArchived(original, trip.key, true)
        val reloaded = FinanceJsonCodec.parse(FinanceJsonCodec.encode(archived))
        val withAnotherGoal = FinanceJsonCodec.addSavingsGoal(reloaded, SavingsGoal(name = "Laptop", targetAmount = 100.0))
        val distributed = FinanceJsonCodec.autoDistributeSavings(withAnotherGoal)
        val settings = distributed.budgetSettingsModel
        val archivedTrip = settings.savingsGoals.first()

        assertTrue(archivedTrip.isArchived)
        assertEquals(20.0, archivedTrip.allocatedAmount, 0.0)
        assertEquals(trip.extraJson["monthly_allocation"], archivedTrip.extraJson["monthly_allocation"])
        assertEquals(80.0, settings.savingsGoals.last().allocatedAmount, 0.0)
        assertEquals(1, SavingsGoals.summary(settings).activeGoals)
        assertEquals(80.0, SavingsGoals.summary(settings).overallProgress, 0.0)

        val restored = FinanceJsonCodec.setSavingsGoalArchived(distributed, archivedTrip.key, false)
        assertFalse(restored.budgetSettingsModel.savingsGoals.first().isArchived)
        assertEquals(trip.extraJson, restored.budgetSettingsModel.savingsGoals.first().extraJson)
    }

    @Test
    fun fileStoreReloadsLatestText() = runBlocking {
        var fileText = sampleJson
        val store = FinanceJsonFileStore(
            readText = { fileText },
            writeText = { fileText = it },
        )

        store.reload()
        assertEquals(2, store.document.value.transactions.size)

        fileText = FinanceJsonCodec.encode(
            FinanceJsonCodec.addTransaction(
                FinanceJsonCodec.parse(fileText),
                TransactionType.Income,
                "2026-06-20",
                20.0,
                "Gift",
                "Syncthing update",
                id = "desktop-change",
            ),
        )
        store.reload()

        assertEquals(3, store.document.value.transactions.size)
        assertTrue(store.document.value.transactions.any { it.exportId == "desktop-change" })
    }

    private val sampleJson = """
        {
          "expenses": [
            {
              "date": "2026-06-10",
              "amount": 12.5,
              "category": "Food",
              "description": "Lunch",
              "behavior_date": "2026-06-09",
              "note": "kept"
            }
          ],
          "incomes": [
            {
              "id": "income-1",
              "date": "2026-06-01",
              "amount": 1000,
              "category": "Salary",
              "description": "Pay"
            }
          ],
          "budget_settings": { "bank_account_balance": 42 },
          "unexpected_root": "root"
        }
    """.trimIndent()

    private val budgetSettingsJson = """
        {
          "expenses": [
            {
              "date": "2026-06-10",
              "amount": 12.5,
              "category": "Food",
              "description": "Lunch",
              "note": "kept"
            }
          ],
          "incomes": [],
          "budget_settings": {
            "monthly_income": [
              {
                "amount": 2500,
                "description": "Salary",
                "start_date": "2026-01-01",
                "end_date": null,
                "payroll_id": "kept"
              }
            ],
            "fixed_costs": [
              {
                "amount": 900,
                "desc": "Rent",
                "start_date": "2026-01-01",
                "end_date": null,
                "cadence": "monthly"
              }
            ],
            "bank_account_balance": 1,
            "wallet_balance": 2,
            "savings_balance": 3,
            "investment_balance": 4,
            "money_lent_balance": 5,
            "daily_savings_goal": 10,
            "category_budgets": {
              "Expense": { "Food": 40 },
              "Income": {},
              "Custom": { "kept": true }
            },
            "loans": [
              {
                "id": "loan-1",
                "borrower": "Ana",
                "amount": 5,
                "description": "Lunch",
                "date": "2026-06-01",
                "source": "desktop"
              }
            ],
            "asset_snapshots": [],
            "ai_settings": { "api_key": "secret" },
            "desktop_only": "keep-me"
          },
          "unexpected_root": "root"
        }
    """.trimIndent()

    private val savingsGoalsJson = """
        {
          "expenses": [],
          "incomes": [],
          "budget_settings": {
            "savings_balance": 100,
            "savings_goals": [
              {
                "name": "Trip",
                "description": "Summer",
                "target_amount": 120,
                "current_amount": 20,
                "priority": "High",
                "target_date": "2026-08-01",
                "created_date": "2026-06-01",
                "monthly_allocation": {
                  "month": "2026-06",
                  "amount": 20,
                  "allocated_amount_before": 0
                },
                "source": "desktop"
              }
            ],
            "desktop_only": "keep-me"
          }
        }
    """.trimIndent()
}
