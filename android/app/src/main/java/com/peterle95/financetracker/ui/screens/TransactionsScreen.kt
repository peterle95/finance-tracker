package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.DashboardCharts
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.ReportScope
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.domain.TransactionUiLogic
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.CategoryDropdown
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.Glyph
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.OptionDropdown
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.Picker
import com.peterle95.financetracker.ui.components.ReportScopeDropdown
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.TextAction
import com.peterle95.financetracker.ui.components.TransactionEntry
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePad
import com.peterle95.financetracker.ui.components.pagePadding
import com.peterle95.financetracker.ui.components.transactionDateLabel
import java.time.LocalDate
import java.time.YearMonth

@Composable
fun TransactionsScreen(viewModel: FinanceViewModel, onEdit: (FinanceTransaction) -> Unit = {}) {
    val rows by viewModel.transactions.collectAsState()
    val categories by viewModel.categories.collectAsState()
    val travelMode by viewModel.travelMode.collectAsState()
    val budgetSettings by viewModel.budgetSettings.collectAsState()
    val currentMonth = remember { YearMonth.now() }
    val today = LocalDate.now().toString()
    val listState = rememberLazyListState()
    var month by rememberSaveable { mutableStateOf(currentMonth.toString()) }
    var typeFilter by rememberSaveable { mutableStateOf<TransactionType?>(null) }
    var scopeOverride by rememberSaveable { mutableStateOf<ReportScope?>(null) }
    var categoryScope by rememberSaveable { mutableStateOf<CategoryScope?>(null) }
    var categoryName by rememberSaveable { mutableStateOf<String?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    var showEntries by rememberSaveable { mutableStateOf(true) }
    var showFilters by rememberSaveable { mutableStateOf(false) }
    val savedMonth = viewModel.transactionListMonthAfterSave
    LaunchedEffect(savedMonth) {
        if (savedMonth != null) {
            month = savedMonth
            scopeOverride = ReportScope.All
            typeFilter = null
            categoryScope = null
            categoryName = null
            search = ""
            showEntries = true
            showFilters = false
            listState.scrollToItem(0)
            viewModel.transactionListMonthAfterSave = null
        }
    }

    val scope = scopeOverride ?: travelMode.defaultReportingScope
    val scopedRows = remember(rows, scope) { rows.filter { scope.includes(it.scope) } }
    val monthOptions = remember(scopedRows, currentMonth, month) {
        listOf(TransactionUiLogic.ALL_MONTHS_KEY) +
            (TransactionUiLogic.availableMonthKeys(scopedRows, currentMonth) +
                listOfNotNull(month.takeUnless { it == TransactionUiLogic.ALL_MONTHS_KEY }))
                .distinct().sortedDescending()
    }
    val monthLabels = remember(monthOptions) { monthOptions.map(TransactionUiLogic::monthLabel) }
    val qualify = categories.options.any { it.owner.scope == CategoryScope.Travel }
    val categoryOptions = remember(categories, scope) {
        categories.options
            .filter { scope.includes(it.owner.scope) }
            .map { it.owner.scope to it.name }
            .distinct()
            .sortedBy { it.second }
    }
    val selectedCategory = (categoryScope to categoryName).let { (place, name) ->
        if (place != null && name != null) (place to name).takeIf { it in categoryOptions } else null
    }
    val categoryLabel: (Pair<CategoryScope, String>?) -> String = {
        it?.let { (place, name) -> scope.categoryLabel(name, place, qualify) } ?: "All categories"
    }
    val filtered = remember(rows, month, selectedCategory, typeFilter, search, scope) {
        TransactionUiLogic.filterTransactions(
            transactions = rows,
            selectedMonthKey = month,
            categoryFilter = selectedCategory?.second.orEmpty(),
            typeFilter = typeFilter,
            searchText = search,
            scope = scope,
            categoryScopeFilter = selectedCategory?.first,
        )
    }
    val rowKeys = remember(filtered) { TransactionUiLogic.listKeys(filtered) }
    val recurringMonth = month.takeIf { it != TransactionUiLogic.ALL_MONTHS_KEY && scope.includesRecurring }
    val costs = filtered.sumOf { if (it.type == TransactionType.Expense) it.amount else 0.0 }
    val income = filtered.sumOf { if (it.type == TransactionType.Income) it.amount else 0.0 }
    val net = income - costs + (recurringMonth?.let {
        DashboardCharts.activeMonthlyIncome(budgetSettings, it) -
            DashboardCharts.activeFixedCosts(budgetSettings, it).sumOf { cost -> cost.amount }
    } ?: 0.0)
    val pad = pagePad()
    val gap = pageGap()
    val line = MaterialTheme.colorScheme.outlineVariant

    if (showFilters) {
        TransactionFilters(
            month = month,
            monthOptions = monthOptions,
            monthLabels = monthLabels,
            selectedCategory = selectedCategory,
            categoryOptions = categoryOptions,
            categoryLabel = categoryLabel,
            onDismiss = { showFilters = false },
            onApply = { newMonth, category ->
                month = newMonth
                categoryScope = category?.first
                categoryName = category?.second
                showFilters = false
            },
        )
    }

    LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = pagePadding()) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(gap)) {
                PageHeading("Transactions", "") {
                    ReportScopeDropdown(scope) {
                        scopeOverride = it
                        categoryScope = null
                        categoryName = null
                    }
                }
                TransactionSearch(search, { search = it }) { showFilters = true }
                Segments(
                    labels = listOf("All", "Expenses", "Income"),
                    selected = typeFilter?.let { it.ordinal + 1 } ?: 0,
                    onSelect = { typeFilter = TransactionType.entries.getOrNull(it - 1) },
                )
                Column {
                    Panel {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            SummaryMetric("Flexible costs", money(costs), Modifier.weight(1f))
                            SummaryMetric("Flexible income", money(income), Modifier.weight(1f))
                        }
                        HorizontalDivider(Modifier.padding(top = 14.dp, bottom = 13.dp))
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Caption(if (recurringMonth != null) "Net incl. recurring" else "Net")
                            Badge(
                                (if (net > 0) "+" else "") + money(net),
                                tone = if (net >= 0) 1 else -1,
                            )
                        }
                    }
                    if (selectedCategory != null) {
                        TextAction(categoryLabel(selectedCategory), icon = "X", onClick = {
                            categoryScope = null
                            categoryName = null
                        })
                    }
                }
            }
            Spacer(Modifier.height(gap))
        }
        item {
            Row(
                modifier = Modifier.fillMaxWidth()
                    .transactionFrame(line, top = true, bottom = !showEntries)
                    .padding(start = pad, end = pad, top = pad, bottom = if (showEntries) 15.dp else pad),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Picker(
                    selected = TransactionUiLogic.monthLabel(month),
                    options = monthLabels,
                    onSelect = { month = monthOptions[it] },
                    modifier = Modifier.semantics { contentDescription = "Month" },
                )
                Row(
                    Modifier.heightIn(min = 44.dp)
                        .semantics { stateDescription = if (showEntries) "Expanded" else "Collapsed" }
                        .clickable(role = Role.Button) { showEntries = !showEntries },
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "${filtered.size} ${if (filtered.size == 1) "entry" else "entries"}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Glyph(if (showEntries) "ChevronDown" else "ChevronRight", size = 17.dp)
                }
            }
        }
        if (showEntries && filtered.isEmpty()) {
            item {
                Caption(
                    "No matching transactions. Try another month or filter.",
                    Modifier.fillMaxWidth().transactionFrame(line, bottom = true)
                        .padding(start = pad, end = pad, bottom = pad),
                )
            }
        } else if (showEntries) {
            itemsIndexed(filtered, key = { index, _ -> rowKeys[index] }) { index, transaction ->
                val newDay = index == 0 || filtered[index - 1].date != transaction.date
                val last = index == filtered.lastIndex
                Column(
                    Modifier.fillMaxWidth().transactionFrame(line, bottom = last)
                        .padding(start = pad, end = pad, bottom = if (last) pad else 0.dp),
                ) {
                    when {
                        newDay -> {
                            if (index > 0) Spacer(Modifier.height(9.dp))
                            MetricLabel(if (transaction.date == today) "Today" else transactionDateLabel(transaction.date, "EEE, MMM d"))
                        }
                        else -> HorizontalDivider()
                    }
                    TransactionEntry(
                        transaction,
                        scope.categoryLabel(transaction.category, transaction.scope, qualify),
                    ) { onEdit(transaction) }
                }
            }
        }
    }
}

@Composable
private fun TransactionFilters(
    month: String,
    monthOptions: List<String>,
    monthLabels: List<String>,
    selectedCategory: Pair<CategoryScope, String>?,
    categoryOptions: List<Pair<CategoryScope, String>>,
    categoryLabel: (Pair<CategoryScope, String>?) -> String,
    onDismiss: () -> Unit,
    onApply: (String, Pair<CategoryScope, String>?) -> Unit,
) {
    var pendingMonth by remember { mutableStateOf(month) }
    var pendingCategory by remember { mutableStateOf(selectedCategory) }
    FinanceDialog("Filters", onDismiss) {
        CategoryDropdown(
            label = "Month",
            selected = TransactionUiLogic.monthLabel(pendingMonth),
            categories = monthLabels,
            onSelected = { label -> monthLabels.indexOf(label).takeIf { it >= 0 }?.let { pendingMonth = monthOptions[it] } },
        )
        OptionDropdown(
            label = "Category",
            selected = categoryLabel(pendingCategory),
            options = listOf(null) + categoryOptions,
            labelFor = categoryLabel,
            onSelected = { pendingCategory = it },
        )
        DialogActions("Apply", onDismiss, { onApply(pendingMonth, pendingCategory) })
    }
}

@Composable
private fun SummaryMetric(label: String, value: String, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MetricLabel(label)
        Text(value, style = MaterialTheme.typography.headlineSmall)
    }
}

@Composable
private fun TransactionSearch(search: String, onChange: (String) -> Unit, onFilters: () -> Unit) {
    var focused by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val style = MaterialTheme.typography.bodyLarge
    val keyboard = LocalSoftwareKeyboardController.current
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        BasicTextField(
            value = search,
            onValueChange = onChange,
            modifier = Modifier.weight(1f).onFocusChanged { focused = it.isFocused }
                .semantics { contentDescription = "Search transactions" },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { keyboard?.hide() }),
            textStyle = style.copy(color = colors.onSurface),
            cursorBrush = SolidColor(colors.primary),
            decorationBox = { input ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 46.dp)
                        .border(1.dp, if (focused) colors.primary else colors.outline, RoundedCornerShape(11.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Glyph("Search", size = 20.dp, tint = colors.onSurfaceVariant)
                    Box(Modifier.weight(1f)) {
                        if (search.isEmpty()) Text("Search transactions", style = style, color = colors.onSurfaceVariant)
                        input()
                    }
                    if (search.isNotEmpty()) {
                        Box(
                            Modifier.width(20.dp).height(24.dp)
                                .semantics { contentDescription = "Clear search" }
                                .clickable(role = Role.Button) { onChange("") },
                            contentAlignment = Alignment.Center,
                        ) {
                            Glyph("X", size = 16.dp, tint = colors.onSurfaceVariant)
                        }
                    }
                }
            },
        )
        Box(
            Modifier.width(46.dp).height(46.dp)
                .border(1.dp, colors.outline, RoundedCornerShape(12.dp))
                .semantics { contentDescription = "Filter transactions" }
                .clickable(role = Role.Button, onClick = onFilters),
            contentAlignment = Alignment.Center,
        ) {
            Glyph("SlidersHorizontal", size = 17.dp)
        }
    }
}

private fun Modifier.transactionFrame(color: Color, top: Boolean = false, bottom: Boolean = false): Modifier =
    drawBehind {
        val stroke = 1.dp.toPx()
        val radius = 17.dp.toPx()
        val topInset = if (top) stroke / 2 else -radius
        val bottomInset = if (bottom) stroke / 2 else -radius
        clipRect {
            drawRoundRect(
                color = color,
                topLeft = Offset(stroke / 2, topInset),
                size = Size(size.width - stroke, size.height - topInset - bottomInset),
                cornerRadius = CornerRadius(radius),
                style = Stroke(stroke),
            )
        }
    }
