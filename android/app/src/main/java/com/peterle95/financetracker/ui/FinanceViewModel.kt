package com.peterle95.financetracker.ui

import android.app.Application
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.peterle95.financetracker.data.FinanceRepository
import com.peterle95.financetracker.data.CategoryUnavailableException
import com.peterle95.financetracker.data.RecordingCatalog
import com.peterle95.financetracker.data.StaleBalancesException
import com.peterle95.financetracker.data.SyncedFileStatus
import com.peterle95.financetracker.domain.AssetBalances
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.DashboardSummary
import com.peterle95.financetracker.domain.FinanceAggregator
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.FixedCost
import com.peterle95.financetracker.domain.IncomeSource
import com.peterle95.financetracker.domain.Loan
import com.peterle95.financetracker.domain.SavingsGoal
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.domain.TransactionDraft
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TravelMode
import com.peterle95.financetracker.domain.parseAmountText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import java.time.LocalDate
import java.time.YearMonth

internal enum class GoalSaveState { Saving, Succeeded, Failed }

internal data class GoalSave(val id: Long, val state: GoalSaveState)

class FinanceViewModel(application: Application) : AndroidViewModel(application) {
    private val repository = FinanceRepository(application)

    val transactions: StateFlow<List<FinanceTransaction>> = repository.transactions.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = emptyList(),
    )

    val categories: StateFlow<CategoryState> = repository.categories.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = CategoryState(),
    )

    val travelMode: StateFlow<TravelMode> = repository.travelMode.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = TravelMode(),
    )

    val recordingCatalog: StateFlow<RecordingCatalog> = repository.recordingCatalog.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = RecordingCatalog(),
    )

    val budgetSettings: StateFlow<JsonObject> = repository.budgetSettings.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = buildJsonObject {},
    )

    val budgetSettingsModel: StateFlow<BudgetSettings> = repository.budgetSettingsModel.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = BudgetSettings(),
    )

    val syncStatus: StateFlow<SyncedFileStatus> = repository.syncStatus.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = SyncedFileStatus(isLoading = true),
    )

    val dashboard: StateFlow<DashboardSummary> = combine(transactions, budgetSettings) { rows, budget ->
        FinanceAggregator.buildDashboardSummary(rows, budget, YearMonth.now())
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = FinanceAggregator.buildDashboardSummary(emptyList(), buildJsonObject {}, YearMonth.now()),
    )

    val messages = MutableSharedFlow<String>()

    var transactionDraft by mutableStateOf(TransactionDraft())
        private set
    var savingTransaction by mutableStateOf(false)
        private set
    internal var transactionListMonthAfterSave by mutableStateOf<String?>(null)

    fun changeTransactionDraft(transform: (TransactionDraft) -> TransactionDraft) {
        if (!savingTransaction) transactionDraft = transform(transactionDraft)
    }

    fun addTransaction(onComplete: (Boolean) -> Unit = {}) {
        if (savingTransaction) return
        val draft = transactionDraft
        savingTransaction = true
        viewModelScope.launch {
            runCatching {
                val amount = parseAmount(draft.amount, "Amount")
                require(amount.isFinite() && amount > 0.0) { "Amount must be greater than zero." }
                val date = requireIsoDate(draft.date, "Date")
                val owner = requireNotNull(draft.owner) { "Choose a category." }
                val directoryUri = requireNotNull(draft.directoryUri) { "Choose a category from the synced directory." }
                val bookingDates = TransactionUiLogic.bookingDatesFor(draft.type, date, draft.isBnpl)
                transactionDraft = draft.copy(saveAttempted = true)
                repository.addTransaction(
                    type = draft.type,
                    date = bookingDates.date,
                    amount = amount,
                    owner = owner,
                    description = draft.description.trim(),
                    directoryUri = directoryUri,
                    transactionId = draft.transactionId,
                    behaviorDate = bookingDates.behaviorDate,
                    isRetry = draft.saveAttempted,
                )
            }.also { savingTransaction = false }.onSuccess {
                transactionDraft = TransactionDraft(type = draft.type, date = draft.date)
                onComplete(true)
                messages.emit("Transaction saved.")
            }.onFailure {
                onComplete(false)
                reportTransactionFailure(it, "Could not save transaction.")
            }
        }
    }

    fun deleteTransaction(transaction: FinanceTransaction, onComplete: (Boolean) -> Unit = {}) {
        viewModelScope.launch {
            runCatching {
                val exportId = transaction.exportId
                require(!exportId.isNullOrBlank()) { "This transaction has no JSON id and cannot be deleted from Android." }
                repository.deleteTransaction(exportId, transaction.owner, transaction.requireDirectoryUri())
            }.onSuccess {
                onComplete(true)
                messages.emit("Transaction deleted.")
            }.onFailure {
                onComplete(false)
                reportTransactionFailure(it, "Could not delete transaction.")
            }
        }
    }

    fun updateTransaction(
        transaction: FinanceTransaction,
        type: TransactionType,
        amountText: String,
        owner: CategoryOwner,
        description: String,
        date: String,
        behaviorDate: String?,
        onComplete: (Boolean) -> Unit,
    ) {
        viewModelScope.launch {
            runCatching {
                val exportId = transaction.exportId
                require(!exportId.isNullOrBlank()) {
                    "This transaction has no JSON id and cannot be modified from Android."
                }
                val amount = parseAmount(amountText, "Amount")
                require(amount > 0.0) { "Amount must be greater than zero." }
                val parsedDate = requireIsoDate(date, "Date")
                val parsedBehaviorDate = optionalIsoDate(behaviorDate.orEmpty(), "Behavior date")
                repository.updateTransaction(
                    exportId = exportId,
                    type = type,
                    date = parsedDate,
                    amount = amount,
                    owner = owner,
                    sourceOwner = transaction.owner,
                    description = description.trim(),
                    behaviorDate = parsedBehaviorDate,
                    directoryUri = transaction.requireDirectoryUri(),
                )
            }.onSuccess {
                onComplete(true)
                messages.emit("Transaction updated.")
            }.onFailure {
                onComplete(false)
                reportTransactionFailure(it, "Could not update transaction.")
            }
        }
    }

    private fun FinanceTransaction.requireDirectoryUri(): String =
        requireNotNull(directoryUri) { "Reopen the transaction from the synced directory before making changes." }

    private suspend fun reportTransactionFailure(error: Throwable, fallback: String) {
        if (error is CancellationException) throw error
        if (error is CategoryUnavailableException) reloadFromSyncedFile(showMessage = false)
        messages.emit(error.message ?: fallback)
    }

    fun addCategory(type: TransactionType, scope: CategoryScope, name: String, onSaved: () -> Unit) =
        changeCategories(onSaved) { repository.addCategory(type, scope, name) }

    fun deleteCategory(owner: CategoryOwner, onSaved: () -> Unit) =
        changeCategories(onSaved) { repository.deleteCategory(owner) }

    private fun changeCategories(onSaved: () -> Unit, change: suspend () -> Unit) {
        viewModelScope.launch {
            runCatching {
                change()
            }.onSuccess {
                onSaved()
                messages.emit("Categories updated.")
            }.onFailure {
                if (it is CancellationException) throw it
                messages.emit(
                    if (it.message?.startsWith("Cannot delete category with transactions:") == true) {
                        "Move or delete this category's transactions first."
                    } else {
                        it.message ?: "Could not update categories."
                    },
                )
            }
        }
    }

    fun updateBalances(expected: AssetBalances, updated: AssetBalances) {
        if (expected == updated) return
        viewModelScope.launch {
            runCatching {
                repository.updateBalances(expected, updated)
            }.onSuccess {
                messages.emit("Balances updated.")
            }.onFailure {
                if (it is CancellationException) throw it
                if (it is StaleBalancesException) reloadFromSyncedFile(showMessage = false)
                messages.emit(it.message ?: "Could not update balances.")
            }
        }
    }

    fun setDailySavingsGoal(amount: String) {
        viewModelScope.launch {
            runCatching {
                repository.setDailySavingsGoal(parseAmount(amount, "Daily savings goal"))
            }.onSuccess {
                messages.emit("Daily savings goal updated.")
            }.onFailure {
                messages.emit(it.message ?: "Could not update daily savings goal.")
            }
        }
    }

    fun addIncomeSource(amount: String, description: String, startDate: String, endDate: String) {
        viewModelScope.launch {
            runCatching {
                repository.addIncomeSource(incomeSourceFromInput(amount, description, startDate, endDate))
            }.onSuccess {
                messages.emit("Income source added.")
            }.onFailure {
                messages.emit(it.message ?: "Could not add income source.")
            }
        }
    }

    fun updateIncomeSource(key: String, amount: String, description: String, startDate: String, endDate: String) {
        viewModelScope.launch {
            runCatching {
                repository.updateIncomeSource(key, incomeSourceFromInput(amount, description, startDate, endDate))
            }.onSuccess {
                messages.emit("Income source updated.")
            }.onFailure {
                messages.emit(it.message ?: "Could not update income source.")
            }
        }
    }

    fun archiveIncomeSource(key: String, endDate: String = LocalDate.now().toString()) {
        viewModelScope.launch {
            runCatching {
                requireIsoDate(endDate, "Archive date")
                repository.archiveIncomeSource(key, endDate)
            }.onSuccess {
                messages.emit("Income source archived.")
            }.onFailure {
                messages.emit(it.message ?: "Could not archive income source.")
            }
        }
    }

    fun deleteIncomeSource(key: String) {
        viewModelScope.launch {
            runCatching {
                repository.deleteIncomeSource(key)
            }.onSuccess {
                messages.emit("Income source deleted.")
            }.onFailure {
                messages.emit(it.message ?: "Could not delete income source.")
            }
        }
    }

    fun addFixedCost(amount: String, description: String, startDate: String, endDate: String) {
        viewModelScope.launch {
            runCatching {
                repository.addFixedCost(fixedCostFromInput(amount, description, startDate, endDate))
            }.onSuccess {
                messages.emit("Fixed cost added.")
            }.onFailure {
                messages.emit(it.message ?: "Could not add fixed cost.")
            }
        }
    }

    fun updateFixedCost(key: String, amount: String, description: String, startDate: String, endDate: String) {
        viewModelScope.launch {
            runCatching {
                repository.updateFixedCost(key, fixedCostFromInput(amount, description, startDate, endDate))
            }.onSuccess {
                messages.emit("Fixed cost updated.")
            }.onFailure {
                messages.emit(it.message ?: "Could not update fixed cost.")
            }
        }
    }

    fun archiveFixedCost(key: String, endDate: String = LocalDate.now().toString()) {
        viewModelScope.launch {
            runCatching {
                requireIsoDate(endDate, "Archive date")
                repository.archiveFixedCost(key, endDate)
            }.onSuccess {
                messages.emit("Fixed cost archived.")
            }.onFailure {
                messages.emit(it.message ?: "Could not archive fixed cost.")
            }
        }
    }

    fun deleteFixedCost(key: String) {
        viewModelScope.launch {
            runCatching {
                repository.deleteFixedCost(key)
            }.onSuccess {
                messages.emit("Fixed cost deleted.")
            }.onFailure {
                messages.emit(it.message ?: "Could not delete fixed cost.")
            }
        }
    }

    data class LoanSave(val editorId: String, val inProgress: Boolean)

    var loanSave by mutableStateOf<LoanSave?>(null)
        private set

    fun saveLoan(
        editorId: String,
        key: String?,
        borrower: String,
        amount: String,
        description: String,
        date: String,
        notes: String,
    ) {
        if (loanSave?.inProgress == true || loanSave?.editorId == editorId) return
        loanSave = LoanSave(editorId, inProgress = true)
        viewModelScope.launch {
            runCatching {
                val loan = loanFromInput(borrower, amount, description, date, notes)
                if (key == null) {
                    repository.addLoan(loan)
                } else {
                    require(key.isNotBlank()) { "Select a loan to update." }
                    repository.updateLoan(key, loan)
                }
            }.onSuccess {
                loanSave = LoanSave(editorId, inProgress = false)
                messages.emit(if (key == null) "Loan recorded." else "Loan updated.")
            }.onFailure {
                loanSave = null
                if (it is CancellationException) throw it
                messages.emit(it.message ?: if (key == null) "Could not record loan." else "Could not update loan.")
            }
        }
    }

    fun consumeLoanSave(editorId: String): Boolean {
        if (loanSave != LoanSave(editorId, inProgress = false)) return false
        loanSave = null
        return true
    }

    fun returnLoan(key: String) {
        viewModelScope.launch {
            runCatching {
                require(key.isNotBlank()) { "Select a loan to mark as returned." }
                repository.returnLoan(key)
            }.onSuccess {
                messages.emit("Loan marked as returned.")
            }.onFailure {
                messages.emit(it.message ?: "Could not return loan.")
            }
        }
    }

    internal var goalSave by mutableStateOf<GoalSave?>(null)
        private set

    fun addSavingsGoal(
        name: String,
        description: String,
        targetAmount: String,
        priority: String,
        targetDate: String,
    ): Long? = saveGoalChange("Goal added.", "Could not add goal.") {
        repository.addSavingsGoal(savingsGoalFromInput(name, description, targetAmount, priority, targetDate))
    }

    fun updateSavingsGoal(
        key: String,
        name: String,
        description: String,
        targetAmount: String,
        priority: String,
        targetDate: String,
    ): Long? = saveGoalChange("Goal updated.", "Could not update goal.") {
        require(key.isNotBlank()) { "Select a goal to update." }
        repository.updateSavingsGoal(
            key = key,
            goal = savingsGoalFromInput(name, description, targetAmount, priority, targetDate),
        )
    }

    fun allocateSavingsGoal(key: String, amount: String): Long? =
        saveGoalChange("Goal allocation updated.", "Could not allocate savings.") {
            require(key.isNotBlank()) { "Select a goal to allocate savings." }
            repository.allocateSavingsGoal(key, parseAmount(amount, "Allocation"))
        }

    fun setSavingsGoalArchived(key: String, archived: Boolean): Long? =
        saveGoalChange(if (archived) "Goal archived." else "Goal restored.", "Could not change goal status.") {
            repository.setSavingsGoalArchived(key, archived)
        }

    fun deleteSavingsGoal(key: String): Long? =
        saveGoalChange("Goal deleted.", "Could not delete goal.") {
            require(key.isNotBlank()) { "Select a goal to delete." }
            repository.deleteSavingsGoal(key)
        }

    fun autoDistributeSavings(): Long? =
        saveGoalChange("Savings distributed across goals.", "Could not distribute savings.") {
            repository.autoDistributeSavings()
        }

    private fun saveGoalChange(
        success: String,
        failure: String,
        change: suspend () -> Unit,
    ): Long? {
        if (goalSave?.state == GoalSaveState.Saving) return null
        val id = (goalSave?.id ?: 0L) + 1
        goalSave = GoalSave(id, GoalSaveState.Saving)
        viewModelScope.launch {
            val result = runCatching { change() }
            val error = result.exceptionOrNull()
            goalSave = GoalSave(id, if (error == null) GoalSaveState.Succeeded else GoalSaveState.Failed)
            if (error is CancellationException) throw error
            messages.emit(if (error == null) success else error.message ?: failure)
        }
        return id
    }

    fun recordAssetSnapshot(date: String, note: String) {
        viewModelScope.launch {
            runCatching {
                requireIsoDate(date, "Snapshot date")
                repository.recordAssetSnapshot(date, note.trim())
            }.onSuccess {
                messages.emit("Asset snapshot recorded.")
            }.onFailure {
                messages.emit(it.message ?: "Could not record asset snapshot.")
            }
        }
    }

    fun deleteAssetSnapshot(date: String) {
        viewModelScope.launch {
            runCatching {
                requireIsoDate(date, "Snapshot date")
                repository.deleteAssetSnapshot(date)
            }.onSuccess {
                messages.emit("Asset snapshot deleted.")
            }.onFailure {
                messages.emit(it.message ?: "Could not delete asset snapshot.")
            }
        }
    }

    fun connectSyncedDirectory(uri: Uri) {
        viewModelScope.launch {
            runCatching {
                repository.connectSyncedDirectory(uri)
            }.onSuccess {
                messages.emit("Connected synced finance data directory.")
            }.onFailure {
                messages.emit(it.message ?: "Could not connect directory.")
            }
        }
    }

    fun reloadFromSyncedFile(showMessage: Boolean = true) {
        viewModelScope.launch {
            runCatching {
                repository.loadConfiguredFileIfAny()
            }.onSuccess {
                if (showMessage) messages.emit("Reloaded synced directory.")
            }.onFailure {
                if (showMessage) messages.emit(it.message ?: "Reload failed.")
            }
        }
    }

    private fun incomeSourceFromInput(
        amount: String,
        description: String,
        startDate: String,
        endDate: String,
    ): IncomeSource {
        val trimmedDescription = description.trim()
        require(trimmedDescription.isNotBlank()) { "Income description cannot be empty." }
        return IncomeSource(
            amount = parseAmount(amount, "Income amount"),
            description = trimmedDescription,
            startDate = requireIsoDate(startDate, "Income start date"),
            endDate = optionalIsoDate(endDate, "Income end date"),
        )
    }

    private fun fixedCostFromInput(
        amount: String,
        description: String,
        startDate: String,
        endDate: String,
    ): FixedCost {
        val trimmedDescription = description.trim()
        require(trimmedDescription.isNotBlank()) { "Fixed cost description cannot be empty." }
        return FixedCost(
            amount = parseAmount(amount, "Fixed cost amount"),
            description = trimmedDescription,
            startDate = requireIsoDate(startDate, "Fixed cost start date"),
            endDate = optionalIsoDate(endDate, "Fixed cost end date"),
        )
    }

    private fun loanFromInput(
        borrower: String,
        amount: String,
        description: String,
        date: String = LocalDate.now().toString(),
        notes: String = "",
    ): Loan {
        val trimmedBorrower = borrower.trim()
        require(trimmedBorrower.isNotBlank()) { "Borrower cannot be empty." }
        val parsedAmount = parseAmount(amount, "Loan amount")
        require(parsedAmount.isFinite()) { "Loan amount must be a number." }
        require(parsedAmount != 0.0) { "Loan amount cannot be zero." }
        return Loan(
            amount = parsedAmount,
            borrower = trimmedBorrower,
            description = description.trim(),
            notes = notes.trim(),
            date = requireIsoDate(date, "Loan date"),
        )
    }

    private fun savingsGoalFromInput(
        name: String,
        description: String,
        targetAmount: String,
        priority: String,
        targetDate: String,
    ): SavingsGoal {
        val trimmedName = name.trim()
        require(trimmedName.isNotBlank()) { "Goal name cannot be empty." }
        val parsedTarget = parseAmount(targetAmount, "Target amount")
        require(parsedTarget.isFinite() && parsedTarget > 0.0) { "Target amount must be greater than zero." }
        val normalizedPriority = priority.takeIf { it in setOf("High", "Medium", "Low") } ?: "Medium"
        return SavingsGoal(
            name = trimmedName,
            description = description.trim(),
            targetAmount = parsedTarget,
            priority = normalizedPriority,
            targetDate = optionalIsoDate(targetDate, "Target date"),
            createdDate = LocalDate.now().toString(),
        )
    }

    private fun parseAmount(value: String, label: String): Double {
        return parseAmountText(value) ?: error("$label must be a number.")
    }

    private fun requireIsoDate(value: String, label: String): String {
        val trimmed = value.trim()
        require(trimmed.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) { "$label must use YYYY-MM-DD." }
        LocalDate.parse(trimmed)
        return trimmed
    }

    private fun optionalIsoDate(value: String, label: String): String? {
        val trimmed = value.trim()
        if (trimmed.isBlank()) return null
        return requireIsoDate(trimmed, label)
    }
}
