package com.peterle95.financetracker

import com.peterle95.financetracker.domain.AssetBalances
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.SavingsGoal
import com.peterle95.financetracker.domain.SavingsGoals
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class SavingsGoalsTest {
    @Test
    fun distributesFreeFundsByPriorityWithoutTouchingOtherGoals() {
        val low = goal("Low", 10.0, 100.0)
        val medium = goal("Medium", 30.0, 100.0)
        val high = goal("High", 20.0, 50.0)
        val completed = goal("High", 40.0, 40.0).copy(completionDate = "2026-01-02")
        val archived = goal("High", 50.0, 100.0).copy(
            extraJson = JsonObject(high.extraJson + ("archived" to JsonPrimitive(true))),
        )
        val settings = BudgetSettings(
            balances = AssetBalances(savings = 190.0),
            savingsGoals = listOf(low, medium, high, completed, archived),
        )

        assertEquals(40.0, SavingsGoals.distributableSavings(settings), 0.0)
        val distributed = SavingsGoals.distributeUnallocated(settings)
        val goals = distributed.savingsGoals
        assertEquals(listOf(10.0, 40.0, 50.0, 40.0, 50.0), goals.map { it.allocatedAmount })
        assertEquals(low, goals[0])
        assertEquals(completed, goals[3])
        assertEquals(archived, goals[4])
        assertEquals(JsonObject(mapOf("source" to JsonPrimitive("desktop"))), goals[1].extraJson)
        assertEquals(goals[1].extraJson, goals[2].extraJson)
        assertNull(goals[1].completionDate)
        assertNotNull(goals[2].completionDate)
        assertEquals(settings.balances, distributed.balances)
        assertEquals(distributed, SavingsGoals.distributeUnallocated(distributed))
    }

    @Test
    fun capsDistributionAtOpenTargetsAndCompletesCentAmountExactly() {
        val high = goal("High", 0.2, 0.3)
        val settings = BudgetSettings(
            balances = AssetBalances(savings = 1.0),
            savingsGoals = listOf(high, goal("Low", 0.1, 0.1)),
        )

        assertEquals(0.1, SavingsGoals.distributableSavings(settings), 0.0)
        val funded = SavingsGoals.distributeUnallocated(settings.copy(balances = AssetBalances(savings = 0.4)))
        assertEquals(0.3, funded.savingsGoals.first().allocatedAmount, 0.0)
        assertNotNull(funded.savingsGoals.first().completionDate)
        assertEquals(funded, SavingsGoals.distributeUnallocated(funded))
    }

    @Test
    fun keepsExistingAllocationsWhenSavingsNoLongerCoverThem() {
        val settings = BudgetSettings(
            balances = AssetBalances(savings = 50.0),
            savingsGoals = listOf(goal("High", 10.0, 100.0), goal("Low", 60.0, 100.0)),
        )

        assertEquals(0.0, SavingsGoals.distributableSavings(settings), 0.0)
        assertEquals(settings, SavingsGoals.distributeUnallocated(settings))
    }

    private fun goal(priority: String, allocated: Double, target: Double) = SavingsGoal(
        priority = priority,
        allocatedAmount = allocated,
        targetAmount = target,
        extraJson = JsonObject(
            mapOf(
                "monthly_allocation" to JsonObject(mapOf("amount" to JsonPrimitive(allocated))),
                "source" to JsonPrimitive("desktop"),
            ),
        ),
    )
}
