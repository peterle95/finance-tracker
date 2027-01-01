package com.peterle95.financetracker.data

import com.peterle95.financetracker.domain.CategoryDefaults
import com.peterle95.financetracker.domain.CategoryOption
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.CategoryState
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TravelMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.text.Normalizer
import java.util.UUID

interface FinanceDirectory {
    suspend fun listFiles(): List<String>
    suspend fun readText(name: String): String?
    suspend fun writeText(name: String, content: String)
    suspend fun delete(name: String)
}

data class DirectoryLoadResult(
    val document: FinanceDocument,
    val warnings: List<String>,
    val migratedLegacy: Boolean = false,
)

class FinanceDirectoryStore(private val directory: FinanceDirectory) {
    private val json = Json { prettyPrint = true }
    private val _document = MutableStateFlow(FinanceDocument.empty())
    val document: StateFlow<FinanceDocument> = _document.asStateFlow()
    private var loadedFiles: Map<String, JsonElement> = emptyMap()
    private var listedFiles: Set<String> = emptySet()

    suspend fun reload(): DirectoryLoadResult {
        listedFiles = directory.listFiles().toSet()
        val migrated = ensureInitialized()
        val loaded = loadSplit()
        _document.value = loaded
        return DirectoryLoadResult(loaded, warnings(), migrated)
    }

    suspend fun addTransaction(
        type: TransactionType,
        date: String,
        amount: Double,
        category: String,
        description: String,
        behaviorDate: String?,
        transactionId: String = UUID.randomUUID().toString(),
        allowUnregisteredCategory: Boolean = false,
        owner: CategoryOwner? = null,
        isRetry: Boolean = false,
    ) {
        require(transactionId.isNotBlank()) { "Transaction id is required." }
        prepareMutation()
        val changes = mutableMapOf<String, JsonElement>(CATEGORIES_FILE to readObject(CATEGORIES_FILE))
        val target = categoryRecord(changes, type, category, allowUnregisteredCategory && !isRetry, owner)
        val filename = transactionFilename(type, target.fileKey)
        val rows = readArray(filename)
        val row = buildJsonObject {
            put("id", transactionId)
            put("date", date)
            put("amount", amount)
            put("category", target.name)
            put("description", description)
            behaviorDate?.takeIf { it.isNotBlank() }?.let { put("behavior_date", it) }
        }
        val existing = rows.filter { it.idOrNull() == transactionId }
        require(existing.isEmpty() || existing.singleOrNull() == row) {
            "This save ID already has different or duplicate data. Check Transactions before discarding this draft."
        }
        if (isRetry) {
            val categories = changes.getValue(CATEGORIES_FILE).jsonObject
            for (recordType in TransactionType.entries) {
                for (record in categoryRecords(categories, recordType)) {
                    val otherFile = transactionFilename(recordType, record.fileKey)
                    if (otherFile == filename) continue
                    require(readRawArray(otherFile).none { it.idOrNull() == transactionId }) {
                        "This transaction is already recorded in another category. Check Transactions before discarding this draft."
                    }
                }
            }
        }
        changes[filename] = if (existing.isEmpty()) JsonArray(rows + row) else rows
        if (existing.isEmpty()) writeVerified(filename, changes.getValue(filename))
        publishLatest(changes)
    }

    suspend fun deleteTransaction(exportId: String, sourceOwner: CategoryOwner? = null) {
        require(exportId.isNotBlank()) { "This transaction has no JSON id and cannot be deleted from Android." }
        prepareMutation()
        val changes = mutableMapOf<String, JsonElement>(CATEGORIES_FILE to readObject(CATEGORIES_FILE))
        val location = findTransaction(exportId, changes, sourceOwner)
        val updated = assignTransactionIds(
            location.filename,
            JsonArray(location.rows.filterNot { it.idOrNull() == exportId }),
        )
        writeVerified(location.filename, updated)
        changes[location.filename] = updated
        publishLatest(changes)
    }

    suspend fun containsTransaction(exportId: String): Boolean {
        directory.listFiles()
        val categories = readObject(CATEGORIES_FILE)
        for (type in TransactionType.entries) {
            for (record in categoryRecords(categories, type)) {
                if (readArray(transactionFilename(type, record.fileKey)).any { it.idOrNull() == exportId }) return true
            }
        }
        return false
    }

    suspend fun updateTransaction(
        exportId: String,
        type: TransactionType,
        date: String,
        amount: Double,
        category: String,
        description: String,
        behaviorDate: String?,
        owner: CategoryOwner? = null,
        sourceOwner: CategoryOwner? = null,
    ) {
        require(exportId.isNotBlank()) { "This transaction has no JSON id and cannot be modified from Android." }
        prepareMutation()
        val changes = mutableMapOf<String, JsonElement>(CATEGORIES_FILE to readObject(CATEGORIES_FILE))
        val source = findTransaction(exportId, changes, sourceOwner)
        val targetCategory = categoryRecord(changes, type, category, owner = owner)
        require(source.owner.scope == targetCategory.scope) { "Android cannot move a transaction to another scope." }
        val targetFilename = transactionFilename(type, targetCategory.fileKey)
        val old = source.rows.first { it.idOrNull() == exportId }.jsonObject
        val replacement = buildJsonObject {
            old.forEach { (key, value) ->
                if (key !in transactionKeys) put(key, value)
            }
            put("id", exportId)
            put("date", date)
            put("amount", amount)
            put("category", targetCategory.name)
            put("description", description)
            behaviorDate?.takeIf { it.isNotBlank() }?.let { put("behavior_date", it) }
        }
        if (targetFilename == source.filename) {
            changes[source.filename] = assignTransactionIds(
                source.filename,
                JsonArray(source.rows.map { if (it.idOrNull() == exportId) replacement else it }),
            )
            writeVerified(source.filename, changes.getValue(source.filename))
        } else {
            val destination = readRawArray(targetFilename)
            require(destination.none { it.idOrNull() == exportId }) { DUPLICATE_TRANSACTION_ID }
            changes[targetFilename] = assignTransactionIds(targetFilename, JsonArray(destination + replacement))
            changes[source.filename] = assignTransactionIds(
                source.filename,
                JsonArray(source.rows.filterNot { it.idOrNull() == exportId }),
            )
            writeVerified(targetFilename, changes.getValue(targetFilename))
            writeVerified(source.filename, changes.getValue(source.filename))
        }
        publishLatest(changes)
    }

    internal suspend fun setCategories(type: TransactionType, names: List<String>) {
        val normalized = names.map(String::trim).filter(String::isNotEmpty)
        require(normalized.distinctBy(String::lowercase).size == normalized.size) {
            "${type.label} category names must be non-empty and unique."
        }
        prepareMutation()
        val changes = mutableMapOf<String, JsonElement>()
        val root = readObject(CATEGORIES_FILE)
        val all = categoryRecords(root, type)
        val old = all.filter { it.scope == CategoryScope.Home }
        val unused = old.toMutableList()
        val records = arrayOfNulls<CategoryRecord>(normalized.size)
        normalized.forEachIndexed { index, name ->
            unused.firstOrNull { it.name.equals(name, true) }?.let {
                records[index] = it.copy(name = name)
                unused.remove(it)
            }
        }
        val newIndexes = records.indices.filter { records[it] == null }.toMutableList()
        val positionalChanges = if (old.size == normalized.size) {
            old.indices.filter { !old[it].name.equals(normalized[it], true) }
        } else {
            emptyList()
        }
        if (positionalChanges.size == 1) {
            val index = positionalChanges.single()
            unused.firstOrNull { it == old[index] }?.let {
                records[index] = it.copy(name = normalized[index])
                unused.remove(it)
                newIndexes.remove(index)
            }
        }
        for (removed in unused) {
            val filename = transactionFilename(type, removed.fileKey)
            require(readArray(filename).isEmpty()) { "Cannot delete category with transactions: ${removed.name}" }
        }
        newIndexes.forEach { index ->
            val key = newFileKey(normalized[index], all + records.filterNotNull(), CategoryScope.Home)
            records[index] = CategoryRecord(normalized[index], key)
            val filename = transactionFilename(type, key)
            changes[filename] = JsonArray(emptyList())
            writeVerified(filename, changes.getValue(filename))
        }
        val renamedCategories = mutableListOf<Pair<String, String>>()
        records.filterNotNull().forEach { record ->
            val previous = old.firstOrNull { it.fileKey == record.fileKey } ?: return@forEach
            if (previous.name != record.name) {
                val filename = transactionFilename(type, record.fileKey)
                val renamed = readArray(filename).map { element ->
                    val row = element.jsonObject
                    if (row["category"]?.jsonPrimitive?.contentOrNull.equals(previous.name, true)) {
                        JsonObject(row + ("category" to JsonPrimitive(record.name)))
                    } else {
                        row
                    }
                }
                changes[filename] = JsonArray(renamed)
                writeVerified(filename, changes.getValue(filename))
                renamedCategories += previous.name to record.name
            }
        }
        val untouched = root.getValue(type.label).jsonArray.filterIndexed { index, _ ->
            all[index].scope != CategoryScope.Home
        }
        val updatedRoot = replaceCategoryRecords(root, type, records.filterNotNull().map(CategoryRecord::toJson) + untouched)
        writeVerified(CATEGORIES_FILE, updatedRoot)
        changes[CATEGORIES_FILE] = updatedRoot
        if (renamedCategories.isNotEmpty()) {
            val budget = readObject(BUDGET_FILE)
            val categoryBudgets = (budget["category_budgets"] as? JsonObject)?.toMutableMap() ?: mutableMapOf()
            val typeBudgets = (categoryBudgets[type.label] as? JsonObject)?.toMutableMap() ?: mutableMapOf()
            renamedCategories.forEach { (oldName, newName) ->
                typeBudgets.keys.firstOrNull { it.equals(oldName, true) }?.let { oldKey ->
                    typeBudgets[newName] = typeBudgets.remove(oldKey)!!
                }
            }
            categoryBudgets[type.label] = JsonObject(typeBudgets)
            changes[BUDGET_FILE] = JsonObject(budget + ("category_budgets" to JsonObject(categoryBudgets)))
            writeVerified(BUDGET_FILE, changes.getValue(BUDGET_FILE))
        }
        val removed = unused.map { transactionFilename(type, it.fileKey) }
        removed.forEach { directory.delete(it) }
        listedFiles = listedFiles - removed.toSet()
        publishLatest(changes, removed)
    }

    suspend fun addCategory(type: TransactionType, scope: CategoryScope, name: String) {
        val trimmed = name.trim()
        require(trimmed.isNotEmpty()) { "Category name is required." }
        prepareMutation()
        val root = readObject(CATEGORIES_FILE)
        val records = categoryRecords(root, type)
        requireRecordingScope(scope)
        require(records.none { it.scope == scope && it.name.equals(trimmed, true) }) {
            "A ${scope.label} ${type.label.lowercase()} category named $trimmed already exists."
        }
        val record = CategoryRecord(trimmed, newFileKey(trimmed, records, scope), scope = scope)
        val filename = transactionFilename(type, record.fileKey)
        val emptyRows = JsonArray(emptyList())
        val updatedRoot = replaceCategoryRecords(root, type, root.getValue(type.label).jsonArray + record.toJson())
        writeVerified(filename, emptyRows)
        writeVerified(CATEGORIES_FILE, updatedRoot)
        publishLatest(mapOf(CATEGORIES_FILE to updatedRoot, filename to emptyRows))
    }

    suspend fun deleteCategory(owner: CategoryOwner) {
        prepareMutation()
        val root = readObject(CATEGORIES_FILE)
        val records = categoryRecords(root, owner.type)
        requireRecordingScope(owner.scope)
        val record = records.firstOrNull { it.owner(owner.type) == owner } ?: throw CategoryUnavailableException()
        val filename = transactionFilename(owner.type, record.fileKey)
        require(readArray(filename).isEmpty()) { "Cannot delete category with transactions: ${record.name}" }
        val updatedRoot = replaceCategoryRecords(
            root,
            owner.type,
            root.getValue(owner.type.label).jsonArray.filterIndexed { index, _ -> records[index] != record },
        )
        writeVerified(CATEGORIES_FILE, updatedRoot)
        directory.delete(filename)
        listedFiles = listedFiles - filename
        publishLatest(mapOf(CATEGORIES_FILE to updatedRoot), listOf(filename))
    }

    private suspend fun requireRecordingScope(scope: CategoryScope) {
        val preferences = readObject(PREFERENCES_FILE)
        require(travelMode(preferences).recordingMode == scope) {
            "Recording mode changed. Reload the synced directory before changing categories."
        }
    }

    private fun replaceCategoryRecords(root: JsonObject, type: TransactionType, records: List<JsonElement>) =
        JsonObject(root + (type.label to JsonArray(records)))

    suspend fun mutateOwner(owner: FileOwner, transform: (FinanceDocument) -> FinanceDocument) {
        prepareMutation()
        val changes = when (owner) {
            FileOwner.Budget -> mutableMapOf<String, JsonElement>(BUDGET_FILE to readObject(BUDGET_FILE))
            FileOwner.NetWorth -> mutableMapOf<String, JsonElement>(NET_WORTH_FILE to readObject(NET_WORTH_FILE))
            FileOwner.Loans -> mutableMapOf(LOANS_FILE to readArray(LOANS_FILE), NET_WORTH_FILE to readObject(NET_WORTH_FILE))
            FileOwner.SavingsGoals -> mutableMapOf(SAVINGS_GOALS_FILE to readArray(SAVINGS_GOALS_FILE), NET_WORTH_FILE to readObject(NET_WORTH_FILE))
        }
        val latest = assembleDocument(loadedFiles + changes)
        val updated = transform(latest)
        val normalizedLatest = latest.budgetSettingsModel.toJsonObjectPreserving(latest.budgetSettings)
        when (owner) {
            FileOwner.Budget -> changes[BUDGET_FILE] = writeSettingsOwner(
                BUDGET_FILE,
                changes.getValue(BUDGET_FILE).jsonObject,
                budgetKeys.filterTo(mutableSetOf()) { normalizedLatest[it] != updated.budgetSettings[it] },
                updated.budgetSettings,
            )
            FileOwner.NetWorth -> changes[NET_WORTH_FILE] = writeSettingsOwner(
                NET_WORTH_FILE,
                changes.getValue(NET_WORTH_FILE).jsonObject,
                netWorthKeys.filterTo(mutableSetOf()) { normalizedLatest[it] != updated.budgetSettings[it] },
                updated.budgetSettings,
            )
            FileOwner.Loans -> {
                changes[LOANS_FILE] = updated.budgetSettings["loans"] as? JsonArray ?: JsonArray(emptyList())
                writeVerified(LOANS_FILE, changes.getValue(LOANS_FILE))
                val raw = changes.getValue(NET_WORTH_FILE).jsonObject
                val currentBalance = raw["money_lent_balance"]?.jsonPrimitive?.doubleOrNull ?: 0.0
                val delta = updated.budgetSettingsModel.balances.moneyLent - latest.budgetSettingsModel.balances.moneyLent
                changes[NET_WORTH_FILE] = JsonObject(raw + ("money_lent_balance" to JsonPrimitive(currentBalance + delta)))
                writeVerified(NET_WORTH_FILE, changes.getValue(NET_WORTH_FILE))
            }
            FileOwner.SavingsGoals -> {
                changes[SAVINGS_GOALS_FILE] = updated.budgetSettings["savings_goals"] as? JsonArray ?: JsonArray(emptyList())
                writeVerified(SAVINGS_GOALS_FILE, changes.getValue(SAVINGS_GOALS_FILE))
            }
        }
        publishLatest(changes)
    }

    private suspend fun ensureInitialized(): Boolean {
        if (CATEGORIES_FILE in listedFiles) return false
        val legacyText = directory.readText(LEGACY_FILE)
        if (legacyText != null) {
            migrateLegacy(legacyText)
            return true
        }
        require(listedFiles.isEmpty()) {
            "$CATEGORIES_FILE is missing; refusing to initialize a non-empty directory."
        }
        createDefaults()
        return false
    }

    private suspend fun createDefaults() {
        val categories = defaultCategoryRoot()
        defaultStaticFiles().forEach { (name, value) -> writeVerified(name, value) }
        for (type in TransactionType.entries) {
            categoryRecords(categories, type).forEach {
                writeVerified(transactionFilename(type, it.fileKey), JsonArray(emptyList()))
            }
        }
        writeVerified(CATEGORIES_FILE, categories)
    }

    private suspend fun migrateLegacy(content: String) {
        val root = json.parseToJsonElement(content) as? JsonObject ?: error("Legacy finance_data.json must be an object.")
        require(root["expenses"] == null || root["expenses"] is JsonArray) { "Legacy expenses must be an array." }
        require(root["incomes"] == null || root["incomes"] is JsonArray) { "Legacy incomes must be an array." }
        require(root["budget_settings"] == null || root["budget_settings"] is JsonObject) {
            "Legacy budget_settings must be an object."
        }
        require(root["categories"] == null || root["categories"] is JsonObject) { "Legacy categories must be an object." }

        val assignedRoot = JsonObject(root.mapValues { (key, value) ->
            if (key !in setOf("expenses", "incomes") || value !is JsonArray) {
                value
            } else {
                JsonArray(value.map { element ->
                    require(element is JsonObject) { "Legacy transactions must be objects." }
                    if (element.idOrNull() == null) {
                        JsonObject(element + ("id" to JsonPrimitive(UUID.randomUUID().toString())))
                    } else {
                        element
                    }
                })
            }
        })
        val categories = migrationCategories(assignedRoot)
        val budget = root["budget_settings"] as? JsonObject ?: JsonObject(emptyMap())
        val desired = splitSettings(budget, root)
        val normalizedArrays = mutableMapOf<String, JsonArray>()
        for (type in TransactionType.entries) {
            val rootKey = if (type == TransactionType.Expense) "expenses" else "incomes"
            val source = assignedRoot[rootKey] as? JsonArray
                ?: JsonArray(emptyList())
            val records = categoryRecords(categories, type)
            val normalized = source.map { element ->
                val row = element.jsonObject
                val category = row["category"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val canonical = records.firstOrNull { it.name.equals(category, true) }?.name ?: category
                JsonObject(row + ("category" to JsonPrimitive(canonical)))
            }
            normalizedArrays[rootKey] = JsonArray(normalized)
            val grouped = normalized.groupBy { it["category"]?.jsonPrimitive?.contentOrNull.orEmpty() }
            records.forEach { record ->
                val rows = grouped.entries.firstOrNull { it.key.equals(record.name, true) }?.value.orEmpty()
                desired[transactionFilename(type, record.fileKey)] = JsonArray(rows)
            }
        }
        desired.forEach { (name, value) -> writeVerified(name, value) }
        writeVerified(CATEGORIES_FILE, categories)
        val expected = FinanceJsonCodec.parse(encode(buildJsonObject {
            assignedRoot.forEach { (key, value) ->
                when (key) {
                    "expenses", "incomes", "categories", "budget_settings" -> Unit
                    else -> put(key, value)
                }
            }
            put("expenses", normalizedArrays.getValue("expenses"))
            put("incomes", normalizedArrays.getValue("incomes"))
            put("budget_settings", buildJsonObject {
                budget.forEach(::put)
                if ("loans" !in budget) put("loans", JsonArray(emptyList()))
                if ("savings_goals" !in budget) put("savings_goals", JsonArray(emptyList()))
            })
            put("categories", buildJsonObject {
                TransactionType.entries.forEach { type ->
                    put(type.label, JsonArray(categoryRecords(categories, type).map { JsonPrimitive(it.name) }))
                }
            })
        }))
        val reconstructed = loadSplit()
        if (semantic(reconstructed) != semantic(expected)) {
            directory.delete(CATEGORIES_FILE)
            error("Migration verification failed; finance_data.json was left untouched.")
        }
    }

    private suspend fun loadSplit(): FinanceDocument {
        val categoriesRoot = readObject(CATEGORIES_FILE)
        val files = mutableMapOf<String, JsonElement>(CATEGORIES_FILE to categoriesRoot)
        listOf(BUDGET_FILE, NET_WORTH_FILE, PREFERENCES_FILE).forEach { files[it] = readObject(it) }
        listOf(LOANS_FILE, SAVINGS_GOALS_FILE).forEach { files[it] = readArray(it) }
        for (type in TransactionType.entries) {
            categoryRecords(categoriesRoot, type).forEach { record ->
                val filename = transactionFilename(type, record.fileKey)
                val text = directory.readText(filename)
                val source = if (text == null) {
                    JsonArray(emptyList()).also { writeVerified(filename, it) }
                } else {
                    json.parseToJsonElement(text) as? JsonArray ?: error("$filename is missing or is not a JSON array.")
                }
                val identified = assignTransactionIds(filename, source)
                val rows = JsonArray(identified.map { element ->
                    JsonObject(element.jsonObject + ("category" to JsonPrimitive(record.name)))
                })
                if (identified != source) writeVerified(filename, rows)
                files[filename] = rows
            }
        }
        return assembleDocument(files).also { loadedFiles = files }
    }

    private fun assembleDocument(files: Map<String, JsonElement>): FinanceDocument {
        val categoriesRoot = files.getValue(CATEGORIES_FILE).jsonObject
        val budget = settingsFromOwner(files.getValue(BUDGET_FILE).jsonObject, budgetKeys)
        val netWorth = settingsFromOwner(files.getValue(NET_WORTH_FILE).jsonObject, netWorthKeys)
        val preferences = files.getValue(PREFERENCES_FILE).jsonObject
        val preferenceExtra = preferences["_extra"] as? JsonObject ?: JsonObject(emptyMap())
        val settings = buildJsonObject {
            budget.forEach(::put)
            netWorth.forEach(::put)
            preferences.forEach { (key, value) -> if (key in preferenceKeys) put(key, value) }
            (preferenceExtra["legacy_budget_settings"] as? JsonObject)?.forEach(::put)
            put("loans", files.getValue(LOANS_FILE))
            put("savings_goals", files.getValue(SAVINGS_GOALS_FILE))
        }
        val options = TransactionType.entries.flatMap { type ->
            categoryRecords(categoriesRoot, type).map { CategoryOption(it.owner(type), it.name) }
        }
        val records = options.flatMap { (owner, name) ->
            val filename = transactionFilename(owner.type, owner.fileKey)
            (files[filename] as? JsonArray).orEmpty().mapIndexed { index, element ->
                val row = FinanceJsonCodec.readRecord(element.jsonObject, owner.type, index)
                row.copy(transaction = row.transaction.copy(category = name, owner = owner))
            }
        }
        val rootExtra = preferenceExtra["legacy_root"] as? JsonObject ?: JsonObject(emptyMap())
        return FinanceDocument(
            records = records,
            budgetSettings = settings,
            categories = CategoryState(
                expenses = options.filter { it.owner.type == TransactionType.Expense && it.owner.scope == CategoryScope.Home }.map { it.name },
                incomes = options.filter { it.owner.type == TransactionType.Income && it.owner.scope == CategoryScope.Home }.map { it.name },
                options = options,
            ),
            topLevelExtra = JsonObject(rootExtra.filterKeys { it !in legacyRootKeys }),
            travelMode = travelMode(preferences),
        )
    }

    private fun travelMode(preferences: JsonObject) = TravelMode.fromJson(preferences["travel_mode"] as? JsonObject)

    private suspend fun prepareMutation() {
        if (loadedFiles.isEmpty()) reload() else listedFiles = directory.listFiles().toSet()
    }

    private fun publishLatest(changes: Map<String, JsonElement>, removed: List<String> = emptyList()) {
        val changedIds = changes.filterKeys { it.startsWith("transactions_") }.values
            .flatMap { it.jsonArray.mapNotNull(JsonElement::idOrNull) }.toSet()
        val retained = loadedFiles.mapValues { (name, value) ->
            if (name.startsWith("transactions_") && name !in changes && changedIds.isNotEmpty()) {
                JsonArray(value.jsonArray.filterNot { it.idOrNull() in changedIds })
            } else {
                value
            }
        }
        val files = (retained + changes) - removed.toSet()
        val latest = assembleDocument(files)
        loadedFiles = files
        _document.value = latest
    }

    private suspend fun findTransaction(
        id: String,
        changes: MutableMap<String, JsonElement>,
        expectedOwner: CategoryOwner? = null,
    ): TransactionLocation {
        val categories = changes.getValue(CATEGORIES_FILE).jsonObject
        val owners = TransactionType.entries.flatMap { type ->
            categoryRecords(categories, type).map { it.owner(type) }
        }.associateBy { transactionFilename(it.type, it.fileKey) }
        if (expectedOwner != null) {
            val filename = transactionFilename(expectedOwner.type, expectedOwner.fileKey)
            val movedMessage = "Transaction moved or was removed. Reload and reopen it before making changes."
            require(owners[filename] == expectedOwner) { movedMessage }
            val rows = readRawArray(filename)
            val matches = rows.count { it.idOrNull() == id }
            require(matches > 0) { movedMessage }
            require(matches == 1) { DUPLICATE_TRANSACTION_ID }
            return TransactionLocation(filename, rows, expectedOwner)
        }
        var location: TransactionLocation? = null
        for ((filename, owner) in owners) {
            if (owner.scope != CategoryScope.Home) continue
            val rows = readRawArray(filename)
            val matches = rows.count { it.idOrNull() == id }
            if (matches > 0) {
                require(matches == 1 && location == null) { DUPLICATE_TRANSACTION_ID }
                location = TransactionLocation(filename, rows, owner)
            } else if ((loadedFiles[filename] as? JsonArray)?.any { it.idOrNull() == id } == true) {
                changes[filename] = rows
            }
        }
        return location ?: error("Transaction not found.")
    }

    private suspend fun categoryRecord(
        changes: MutableMap<String, JsonElement>,
        type: TransactionType,
        name: String,
        allowUnregistered: Boolean = false,
        owner: CategoryOwner? = null,
    ): CategoryRecord {
        val root = changes.getValue(CATEGORIES_FILE).jsonObject
        val records = categoryRecords(root, type)
        if (owner != null) {
            return records.firstOrNull { it.owner(type) == owner } ?: throw CategoryUnavailableException()
        }
        val trimmedName = name.trim()
        records.firstOrNull { it.scope == CategoryScope.Home && it.name.equals(trimmedName, true) }?.let { return it }
        require(allowUnregistered) { "Unknown ${type.label} category: $name" }
        require(trimmedName.isNotEmpty()) { "Category name is required." }
        val record = CategoryRecord(trimmedName, newFileKey(trimmedName, records, CategoryScope.Home))
        writeVerified(transactionFilename(type, record.fileKey), JsonArray(emptyList()))
        changes[CATEGORIES_FILE] = replaceCategoryRecords(root, type, root.getValue(type.label).jsonArray + record.toJson())
        writeVerified(CATEGORIES_FILE, changes.getValue(CATEGORIES_FILE))
        return record
    }

    private suspend fun writeSettingsOwner(filename: String, raw: JsonObject, keys: Set<String>, settings: JsonObject): JsonObject {
        if (keys.isEmpty()) return raw
        val updated = buildJsonObject {
            raw.forEach(::put)
            keys.forEach { key -> settings[key]?.let { put(key, it) } }
        }
        writeVerified(filename, updated)
        return updated
    }

    private fun settingsFromOwner(raw: JsonObject, keys: Set<String>) = buildJsonObject {
        raw.forEach { (key, value) -> if (key in keys) put(key, value) }
        (raw["_extra"] as? JsonObject)?.forEach(::put)
        raw.forEach { (key, value) -> if (key !in keys && key != "_extra") put(key, value) }
    }

    fun warnings(): List<String> {
        val expected = buildSet {
            val categories = loadedFiles.getValue(CATEGORIES_FILE).jsonObject
            TransactionType.entries.forEach { type ->
                categoryRecords(categories, type).forEach { add(transactionFilename(type, it.fileKey)) }
            }
        }
        return listedFiles.mapNotNull { name ->
            when {
                "conflict" in name.lowercase() -> "Sync conflict file detected: $name"
                name.startsWith("transactions_") && name.endsWith(".json") && name !in expected ->
                    "Orphan transaction file detected: $name"
                else -> null
            }
        }.sorted()
    }

    private suspend fun readObject(name: String): JsonObject =
        directory.readText(name)?.let { json.parseToJsonElement(it) as? JsonObject }
            ?: error("$name is missing or is not a JSON object.")

    private suspend fun readRawArray(name: String): JsonArray =
        directory.readText(name)?.let { json.parseToJsonElement(it) as? JsonArray }
            ?: error("$name is missing or is not a JSON array.")

    private suspend fun readArray(name: String): JsonArray {
        val rows = readRawArray(name)
        if (!name.startsWith("transactions_")) return rows
        val identified = assignTransactionIds(name, rows)
        if (identified != rows) writeVerified(name, identified)
        return identified
    }

    private fun assignTransactionIds(name: String, rows: JsonArray) = JsonArray(rows.map { element ->
        val row = element as? JsonObject ?: error("$name must contain transaction objects.")
        if (row.idOrNull() == null) {
            JsonObject(row + ("id" to JsonPrimitive(UUID.randomUUID().toString())))
        } else {
            row
        }
    })

    private suspend fun writeVerified(name: String, value: JsonElement) {
        val content = encode(value)
        directory.writeText(name, content)
        val written = directory.readText(name) ?: error("Could not verify $name after writing.")
        require(json.parseToJsonElement(written) == value) { "$name did not verify after writing." }
        listedFiles = listedFiles + name
    }

    private fun migrationCategories(root: JsonObject): JsonObject {
        val raw = root["categories"] as? JsonObject
        return buildJsonObject {
            TransactionType.entries.forEach { type ->
                val defaults = if (type == TransactionType.Expense) CategoryDefaults.expense else CategoryDefaults.income
                val names = (raw?.get(type.label) as? JsonArray)?.mapNotNull {
                    it.jsonPrimitive.contentOrNull?.trim()?.takeIf(String::isNotEmpty)
                }?.toMutableList() ?: defaults.toMutableList()
                val source = root[if (type == TransactionType.Expense) "expenses" else "incomes"] as? JsonArray
                source.orEmpty().forEach { element ->
                    val name = (element as? JsonObject)?.get("category")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    if (name.isNotEmpty() && names.none { it.equals(name, true) }) names += name
                }
                val records = mutableListOf<CategoryRecord>()
                names.forEach { name -> records += CategoryRecord(name, newFileKey(name, records)) }
                put(type.label, JsonArray(records.map(CategoryRecord::toJson)))
            }
        }
    }

    private fun splitSettings(settings: JsonObject, root: JsonObject): MutableMap<String, JsonElement> {
        val unknown = JsonObject(settings.filterKeys {
            it !in budgetKeys && it !in netWorthKeys && it !in preferenceKeys && it !in setOf("loans", "savings_goals")
        })
        return mutableMapOf(
            BUDGET_FILE to ownerObject(settings, budgetKeys),
            NET_WORTH_FILE to ownerObject(settings, netWorthKeys),
            LOANS_FILE to (settings["loans"] as? JsonArray ?: JsonArray(emptyList())),
            SAVINGS_GOALS_FILE to (settings["savings_goals"] as? JsonArray ?: JsonArray(emptyList())),
            PREFERENCES_FILE to buildJsonObject {
                preferenceKeys.forEach { key -> settings[key]?.let { put(key, it) } }
                put("_extra", buildJsonObject {
                    if (unknown.isNotEmpty()) put("legacy_budget_settings", unknown)
                    val rootExtra = JsonObject(root.filterKeys { it !in legacyRootKeys })
                    if (rootExtra.isNotEmpty()) put("legacy_root", rootExtra)
                })
            },
        )
    }

    private fun ownerObject(settings: JsonObject, keys: Set<String>) = buildJsonObject {
        keys.forEach { key -> settings[key]?.let { put(key, it) } }
        put("_extra", JsonObject(emptyMap()))
    }

    private fun defaultStaticFiles(): Map<String, JsonElement> = mapOf(
        BUDGET_FILE to buildJsonObject {
            put("monthly_income", JsonArray(emptyList()))
            put("fixed_costs", JsonArray(emptyList()))
            put("daily_savings_goal", 0)
            put("category_budgets", buildJsonObject {
                put("Expense", JsonObject(emptyMap()))
                put("Income", JsonObject(emptyMap()))
            })
            put("_extra", JsonObject(emptyMap()))
        },
        NET_WORTH_FILE to buildJsonObject {
            (netWorthKeys - "asset_snapshots").forEach { put(it, 0) }
            put("asset_snapshots", JsonArray(emptyList()))
            put("_extra", JsonObject(emptyMap()))
        },
        LOANS_FILE to JsonArray(emptyList()),
        SAVINGS_GOALS_FILE to JsonArray(emptyList()),
        PREFERENCES_FILE to buildJsonObject {
            put("ai_settings", buildJsonObject { put("api_key", "") })
            put("default_behaviors", JsonObject(emptyMap()))
            put("default_ranges", JsonObject(emptyMap()))
            put("_extra", JsonObject(emptyMap()))
        },
    )

    private fun defaultCategoryRoot() = buildJsonObject {
        put("Expense", JsonArray(defaultRecords(CategoryDefaults.expense).map(CategoryRecord::toJson)))
        put("Income", JsonArray(defaultRecords(CategoryDefaults.income).map(CategoryRecord::toJson)))
    }

    private fun defaultRecords(names: List<String>): List<CategoryRecord> {
        val records = mutableListOf<CategoryRecord>()
        names.forEach { records += CategoryRecord(it, newFileKey(it, records)) }
        return records
    }

    private fun categoryRecords(root: JsonObject, type: TransactionType): List<CategoryRecord> =
        (root[type.label] as? JsonArray)?.map { element ->
            val value = element as? JsonObject ?: error("${type.label} categories must be objects.")
            val name = value["name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            val key = value["file_key"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            require(name.isNotEmpty() && key.matches(fileKeyRegex)) { "Invalid ${type.label} category entry." }
            val rawScope = value["scope"]
            val scope = if (rawScope == null) CategoryScope.Home else {
                CategoryScope.fromWire((rawScope as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull)
                    ?: error("Invalid ${type.label} category scope.")
            }
            CategoryRecord(name, key, JsonObject(value.filterKeys { it !in setOf("name", "file_key") }), scope)
        }?.also { records ->
            require(records.distinctBy { it.scope to it.name.lowercase() }.size == records.size) {
                "Duplicate ${type.label} category name."
            }
            require(records.distinctBy { it.fileKey.lowercase() }.size == records.size) {
                "Duplicate ${type.label} category file_key."
            }
        } ?: error("categories.json is missing ${type.label} categories.")

    private fun newFileKey(name: String, records: List<CategoryRecord>, liveScope: CategoryScope? = null): String {
        val base = Normalizer.normalize(name, Normalizer.Form.NFKD)
            .replace(Regex("\\p{M}+"), "")
            .lowercase()
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .ifEmpty { "category" }
        val used = records.map { it.fileKey.lowercase() }.toSet()
        if (liveScope != null) {
            val prefix = if (liveScope == CategoryScope.Travel) "travel-" else ""
            return generateSequence { "$prefix$base-${UUID.randomUUID().toString().replace("-", "")}" }
                .first { it !in used }
        }
        var key = base
        var suffix = 2
        while (key.lowercase() in used) key = "${base}-${suffix++}"
        return key
    }

    private fun semantic(document: FinanceDocument) = document.copy(
        records = document.records.map { it.copy(transaction = it.transaction.copy(owner = null)) }.sortedWith(
            compareBy<FinanceRecord> { it.transaction.type.ordinal }
                .thenBy { it.transaction.exportId },
        ),
        categories = document.categories.copy(
            expenses = document.categories.expenses.ifEmpty { CategoryDefaults.expense },
            incomes = document.categories.incomes.ifEmpty { CategoryDefaults.income },
            options = emptyList(),
        ),
    )

    private fun encode(value: JsonElement): String = json.encodeToString(JsonElement.serializer(), value)

    private data class CategoryRecord(
        val name: String,
        val fileKey: String,
        val extra: JsonObject = JsonObject(emptyMap()),
        val scope: CategoryScope = CategoryScope.Home,
    ) {
        fun owner(type: TransactionType) = CategoryOwner(type, fileKey, scope)

        fun toJson() = buildJsonObject {
            extra.forEach { (key, value) -> if (key !in setOf("name", "file_key")) put(key, value) }
            put("name", name)
            put("file_key", fileKey)
            if (scope == CategoryScope.Travel) put("scope", scope.wireValue)
        }
    }

    private data class TransactionLocation(val filename: String, val rows: List<JsonElement>, val owner: CategoryOwner)

    companion object {
        private const val DUPLICATE_TRANSACTION_ID =
            "Multiple transactions have this JSON id. Resolve the duplicate before making changes."
        private const val LEGACY_FILE = "finance_data.json"
        private const val CATEGORIES_FILE = "categories.json"
        private const val BUDGET_FILE = "budget.json"
        private const val NET_WORTH_FILE = "net_worth.json"
        private const val LOANS_FILE = "loans.json"
        private const val SAVINGS_GOALS_FILE = "savings_goals.json"
        private const val PREFERENCES_FILE = "preferences.json"
        private val budgetKeys = setOf("monthly_income", "fixed_costs", "daily_savings_goal", "category_budgets")
        private val netWorthKeys = setOf(
            "bank_account_balance", "wallet_balance", "savings_balance", "investment_balance",
            "money_lent_balance", "cash_balance", "asset_snapshots",
        )
        private val preferenceKeys = setOf("ai_settings", "default_behaviors", "default_ranges", "defaultNetWorthPeriod", "defaultNetWorthBreakdownPeriod")
        private val legacyRootKeys = setOf("expenses", "incomes", "budget_settings", "categories")
        private val transactionKeys = setOf("id", "date", "amount", "category", "description", "behavior_date")
        private val fileKeyRegex = Regex("[a-z0-9]+(?:-[a-z0-9]+)*")

        fun transactionFilename(type: TransactionType, fileKey: String) =
            "transactions_${type.label.lowercase()}_$fileKey.json"
    }
}

enum class FileOwner { Budget, NetWorth, Loans, SavingsGoals }

class CategoryUnavailableException : IllegalStateException("Selected category is unavailable. Choose a replacement.")

private fun JsonElement.idOrNull(): String? =
    (this as? JsonObject)?.get("id")?.jsonPrimitive?.contentOrNull
