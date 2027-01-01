package com.peterle95.financetracker.data

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import com.peterle95.financetracker.domain.AssetBalances
import com.peterle95.financetracker.domain.BudgetSettings
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.FixedCost
import com.peterle95.financetracker.domain.IncomeSource
import com.peterle95.financetracker.domain.Loan
import com.peterle95.financetracker.domain.SavingsGoal
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TravelMode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

data class RecordingCatalog(
    val directoryUri: String? = null,
    val categories: CategoryState = CategoryState(),
    val travelMode: TravelMode = TravelMode(),
)

internal class StaleBalancesException : IllegalStateException("Balances changed. Reopen the editor to see current values.")

class FinanceRepository(context: Context) {
    private val appContext = context.applicationContext
    private val contentResolver = appContext.contentResolver
    private val settingsDataStore = SettingsDataStore(appContext)
    private val mutex = sharedMutex
    private val document = MutableStateFlow<Pair<String?, FinanceDocument>>(null to FinanceDocument.empty())
    private val _syncStatus = MutableStateFlow(SyncedFileStatus(isLoading = true))
    private var store: FinanceDirectoryStore? = null
    private var storeUri: Uri? = null
    private val reloadMutex = Mutex()
    private var reloadRequest: Deferred<Unit>? = null
    private var refreshError: String? = null

    val transactions: Flow<List<FinanceTransaction>> = document.map { (uri, loaded) ->
        loaded.transactions.map { it.copy(directoryUri = uri) }
    }
    val categories: Flow<CategoryState> = document.map { it.second.categories }
    val travelMode: Flow<TravelMode> = document.map { it.second.travelMode }
    val recordingCatalog: Flow<RecordingCatalog> = document.map { (uri, loaded) ->
        RecordingCatalog(uri, loaded.categories, loaded.travelMode)
    }
    val budgetSettings: Flow<JsonObject> = document.map { it.second.budgetSettings }
    val budgetSettingsModel: Flow<BudgetSettings> = document.map { it.second.budgetSettingsModel }
    val syncStatus: Flow<SyncedFileStatus> = _syncStatus

    suspend fun loadConfiguredFileIfAny() {
        val uri = configuredTreeUriOrNull()
        if (uri == null) {
            _syncStatus.value = SyncedFileStatus(
                lastError = if (settingsDataStore.legacySyncedFileUri.first() != null) {
                    "Reconnect the synced directory. The previous single-file permission cannot safely access its parent."
                } else {
                    null
                },
            )
            return
        }
        reloadConnectedFile()
    }

    suspend fun connectSyncedDirectory(uri: Uri) = withContext(Dispatchers.IO) {
        mutex.withLock {
            require(uri.scheme == ContentResolver.SCHEME_CONTENT && DocumentsContract.isTreeUri(uri)) {
                "Choose the synced finance data directory through Android's directory picker."
            }
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            contentResolver.takePersistableUriPermission(uri, flags)
            val candidate = FinanceDirectoryStore(SafFinanceDirectory(contentResolver, uri))
            runCatching { loadStore(candidate) }.onSuccess { result ->
                settingsDataStore.setSyncedTreeUri(uri.toString())
                publishLoaded(uri, candidate, result)
            }.onFailure { error ->
                if (error is CancellationException) throw error
                _syncStatus.value = _syncStatus.value.copy(lastError = error.message ?: "Could not connect directory.")
                throw error
            }
        }
    }

    suspend fun reloadConnectedFile(): Unit = coroutineScope {
        val request = reloadMutex.withLock {
            reloadRequest?.takeUnless { it.isCompleted } ?: async(Dispatchers.IO) {
                reloadDirectory()
            }.also { reloadRequest = it }
        }
        request.await()
    }

    private suspend fun reloadDirectory() {
        mutex.withLock {
            val uri = requireConfiguredTreeUri()
            val activeStore = store?.takeIf { storeUri == uri } ?: FinanceDirectoryStore(SafFinanceDirectory(contentResolver, uri))
            runCatching { loadStore(activeStore) }.onSuccess { result ->
                publishLoaded(uri, activeStore, result)
            }.onFailure { error ->
                if (error is CancellationException) throw error
                refreshError = error.message ?: "Could not reload synced directory."
                _syncStatus.value = _syncStatus.value.copy(
                    uri = uri.toString(),
                    fileName = displayName(uri),
                    lastError = refreshError,
                )
                throw error
            }
        }
    }

    private suspend fun loadStore(activeStore: FinanceDirectoryStore): DirectoryLoadResult {
        _syncStatus.value = _syncStatus.value.copy(isLoading = true)
        return try {
            activeStore.reload()
        } finally {
            _syncStatus.value = _syncStatus.value.copy(isLoading = false)
        }
    }

    private fun publishLoaded(uri: Uri, activeStore: FinanceDirectoryStore, result: DirectoryLoadResult) {
        val previous = _syncStatus.value.takeIf { it.uri == uri.toString() } ?: SyncedFileStatus()
        store = activeStore
        storeUri = uri
        refreshError = null
        document.value = uri.toString() to result.document
        _syncStatus.value = previous.copy(
            uri = uri.toString(),
            fileName = displayName(uri),
            lastLoadedAt = nowText(),
            lastWrittenAt = if (result.migratedLegacy) nowText() else previous.lastWrittenAt,
            lastError = null,
            isLoading = false,
            warnings = result.warnings,
        )
    }

    suspend fun addTransaction(
        type: TransactionType,
        date: String,
        amount: Double,
        owner: CategoryOwner,
        description: String,
        directoryUri: String,
        transactionId: String,
        behaviorDate: String? = null,
        isRetry: Boolean = false,
    ) = mutate(requiredDirectoryUri = directoryUri) {
        it.addTransaction(type, date, amount, "", description, behaviorDate, transactionId, owner = owner, isRetry = isRetry)
    }

    suspend fun deleteTransaction(exportId: String, sourceOwner: CategoryOwner?, directoryUri: String) =
        mutate(directoryUri, TRANSACTION_DIRECTORY_MISMATCH) { it.deleteTransaction(exportId, sourceOwner) }

    suspend fun updateTransaction(
        exportId: String,
        type: TransactionType,
        date: String,
        amount: Double,
        owner: CategoryOwner,
        sourceOwner: CategoryOwner?,
        description: String,
        behaviorDate: String?,
        directoryUri: String,
    ) = mutate(directoryUri, TRANSACTION_DIRECTORY_MISMATCH) {
        it.updateTransaction(exportId, type, date, amount, "", description, behaviorDate, owner, sourceOwner)
    }

    suspend fun addCategory(type: TransactionType, scope: CategoryScope, name: String) = mutate {
        it.addCategory(type, scope, name)
    }

    suspend fun deleteCategory(owner: CategoryOwner) = mutate { it.deleteCategory(owner) }

    suspend fun updateBalances(expected: AssetBalances, updated: AssetBalances) =
        mutateOwner(FileOwner.NetWorth) { latest ->
            val current = latest.budgetSettingsModel.balances
            if (current != expected.copy(moneyLent = current.moneyLent, hasAnyBalanceField = current.hasAnyBalanceField)) {
                throw StaleBalancesException()
            }
            FinanceJsonCodec.updateBalances(
                latest,
                current.copy(
                    bankAccount = updated.bankAccount,
                    wallet = updated.wallet,
                    savings = updated.savings,
                    investments = updated.investments,
                ),
            )
        }

    suspend fun setDailySavingsGoal(amount: Double) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.setDailySavingsGoal(it, amount)
    }

    suspend fun addIncomeSource(source: IncomeSource) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.addIncomeSource(it, source)
    }

    suspend fun updateIncomeSource(key: String, source: IncomeSource) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.updateIncomeSource(it, key, source)
    }

    suspend fun archiveIncomeSource(key: String, endDate: String) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.archiveIncomeSource(it, key, endDate)
    }

    suspend fun deleteIncomeSource(key: String) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.deleteIncomeSource(it, key)
    }

    suspend fun addFixedCost(cost: FixedCost) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.addFixedCost(it, cost)
    }

    suspend fun updateFixedCost(key: String, cost: FixedCost) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.updateFixedCost(it, key, cost)
    }

    suspend fun archiveFixedCost(key: String, endDate: String) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.archiveFixedCost(it, key, endDate)
    }

    suspend fun deleteFixedCost(key: String) = mutateOwner(FileOwner.Budget) {
        FinanceJsonCodec.deleteFixedCost(it, key)
    }

    suspend fun addLoan(loan: Loan) = mutateOwner(FileOwner.Loans) { FinanceJsonCodec.addLoan(it, loan) }
    suspend fun updateLoan(key: String, loan: Loan) = mutateOwner(FileOwner.Loans) {
        FinanceJsonCodec.updateLoan(it, key, loan)
    }
    suspend fun returnLoan(key: String) = mutateOwner(FileOwner.Loans) { FinanceJsonCodec.returnLoan(it, key) }

    suspend fun addSavingsGoal(goal: SavingsGoal) = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.addSavingsGoal(it, goal)
    }
    suspend fun updateSavingsGoal(key: String, goal: SavingsGoal) = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.updateSavingsGoal(it, key, goal)
    }
    suspend fun allocateSavingsGoal(key: String, amount: Double) = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.allocateSavingsGoal(it, key, amount)
    }
    suspend fun setSavingsGoalArchived(key: String, archived: Boolean) = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.setSavingsGoalArchived(it, key, archived)
    }
    suspend fun deleteSavingsGoal(key: String) = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.deleteSavingsGoal(it, key)
    }
    suspend fun autoDistributeSavings() = mutateOwner(FileOwner.SavingsGoals) {
        FinanceJsonCodec.distributeUnallocatedSavings(it)
    }

    suspend fun recordAssetSnapshot(date: String, note: String) = mutateOwner(FileOwner.NetWorth) {
        FinanceJsonCodec.recordAssetSnapshot(it, date, note)
    }
    suspend fun deleteAssetSnapshot(date: String) = mutateOwner(FileOwner.NetWorth) {
        FinanceJsonCodec.deleteAssetSnapshot(it, date)
    }

    private suspend fun mutateOwner(owner: FileOwner, transform: (FinanceDocument) -> FinanceDocument) = mutate {
        it.mutateOwner(owner, transform)
    }

    private suspend fun mutate(
        requiredDirectoryUri: String? = null,
        directoryMismatchMessage: String = "This draft belongs to another synced directory. Discard it before recording here.",
        block: suspend (FinanceDirectoryStore) -> Unit,
    ) = withContext(Dispatchers.IO) {
        mutex.withLock {
            val uri = requireConfiguredTreeUri()
            require(requiredDirectoryUri == null || uri.toString() == requiredDirectoryUri) { directoryMismatchMessage }
            val activeStore = store?.takeIf { storeUri == uri } ?: FinanceDirectoryStore(SafFinanceDirectory(contentResolver, uri))
            runCatching {
                if (store !== activeStore) publishLoaded(uri, activeStore, loadStore(activeStore))
                block(activeStore)
            }.onSuccess {
                store = activeStore
                storeUri = uri
                document.value = uri.toString() to activeStore.document.value
                _syncStatus.value = _syncStatus.value.copy(
                    uri = uri.toString(),
                    fileName = displayName(uri),
                    lastWrittenAt = nowText(),
                    isLoading = false,
                    lastError = refreshError,
                    warnings = activeStore.warnings(),
                )
            }.onFailure { error ->
                if (error is CancellationException) throw error
                _syncStatus.value = _syncStatus.value.copy(
                    uri = uri.toString(),
                    fileName = displayName(uri),
                    lastError = error.message ?: "Could not write synced directory.",
                )
                throw error
            }
        }
    }

    private suspend fun configuredTreeUriOrNull(): Uri? {
        settingsDataStore.syncedTreeUri.first()?.let { return Uri.parse(it) }
        val legacy = settingsDataStore.legacySyncedFileUri.first()?.let(Uri::parse) ?: return null
        if (!DocumentsContract.isTreeUri(legacy)) return null
        settingsDataStore.setSyncedTreeUri(legacy.toString())
        return legacy
    }

    private suspend fun requireConfiguredTreeUri(): Uri = configuredTreeUriOrNull()
        ?: error("Connect a synced finance data directory in Settings first.")

    private fun displayName(uri: Uri): String = uri.lastPathSegment?.substringAfterLast(':') ?: "Finance data directory"

    private fun nowText(): String =
        LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))

    private companion object {
        const val TRANSACTION_DIRECTORY_MISMATCH =
            "This transaction belongs to another synced directory. Reopen it before making changes."
        val sharedMutex = Mutex()
    }
}
