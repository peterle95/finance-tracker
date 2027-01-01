package com.peterle95.financetracker.ui

import android.net.Uri
import android.os.Bundle
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.os.bundleOf
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.peterle95.financetracker.domain.CategoryOwner
import com.peterle95.financetracker.domain.CategoryScope
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.TransactionType
import com.peterle95.financetracker.ui.components.BrandMark
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.Glyph
import com.peterle95.financetracker.ui.components.GlyphButton
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.pagePad
import com.peterle95.financetracker.ui.components.pagePadding
import com.peterle95.financetracker.ui.screens.AddTransactionScreen
import com.peterle95.financetracker.ui.screens.BudgetScreen
import com.peterle95.financetracker.ui.screens.DashboardScreen
import com.peterle95.financetracker.ui.screens.EditTransactionScreen
import com.peterle95.financetracker.ui.screens.LoanEditorScreen
import com.peterle95.financetracker.ui.screens.NetWorthScreen
import com.peterle95.financetracker.ui.screens.ProjectionScreen
import com.peterle95.financetracker.ui.screens.SavingsGoalsScreen
import com.peterle95.financetracker.ui.screens.SettingsScreen
import com.peterle95.financetracker.ui.screens.TransactionsScreen
import kotlinx.coroutines.flow.collectLatest

private data class Destination(val route: String, val label: String, val icon: String)

private const val editTransactionRoute = "edit_transaction"
private const val loanEditorRoute = "loan_editor?loanKey={loanKey}"

private val tabs = listOf(
    Destination("dashboard", "Dashboard", "LayoutDashboard"),
    Destination("add", "Add", "Plus"),
    Destination("transactions", "Transactions", "ReceiptText"),
    Destination("budget", "Budget", "WalletCards"),
    Destination("net_worth", "Net worth", "ChartLine"),
)

private val tools = listOf(
    Destination("projection", "Projection", "TrendingUp"),
    Destination("savings_goals", "Savings goals", "Target"),
    Destination("settings", "Settings", "Settings"),
)

private fun NavHostController.navigateToTab(route: String) {
    val current = currentDestination?.route
    if (current != null && tabs.none { it.route == current }) popBackStack()
    if (currentDestination?.route == route) return
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

private fun NavHostController.openTransaction(transaction: FinanceTransaction) {
    if (currentDestination?.route == editTransactionRoute) return
    navigate(editTransactionRoute)
    currentBackStackEntry?.savedStateHandle?.set(
        "original",
        bundleOf(
            "uiKey" to transaction.uiKey,
            "exportId" to transaction.exportId,
            "type" to transaction.type.name,
            "date" to transaction.date,
            "amount" to transaction.amount,
            "category" to transaction.category,
            "description" to transaction.description,
            "behaviorDate" to transaction.behaviorDate,
            "ownerKey" to transaction.owner?.fileKey,
            "ownerType" to transaction.owner?.type?.name,
            "ownerScope" to transaction.owner?.scope?.name,
            "directoryUri" to transaction.directoryUri,
        ),
    )
}

private fun Bundle.toTransaction() = FinanceTransaction(
    uiKey = getString("uiKey").orEmpty(),
    exportId = getString("exportId"),
    type = TransactionType.valueOf(getString("type").orEmpty()),
    date = getString("date").orEmpty(),
    amount = getDouble("amount"),
    category = getString("category").orEmpty(),
    description = getString("description").orEmpty(),
    behaviorDate = getString("behaviorDate"),
    owner = getString("ownerKey")?.let {
        CategoryOwner(
            type = TransactionType.valueOf(getString("ownerType").orEmpty()),
            fileKey = it,
            scope = CategoryScope.valueOf(getString("ownerScope").orEmpty()),
        )
    },
    directoryUri = getString("directoryUri"),
)

@Composable
fun FinanceApp(
    viewModel: FinanceViewModel,
    darkTheme: Boolean,
    onThemeChange: (Boolean) -> Unit,
) {
    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }
    val syncStatus by viewModel.syncStatus.collectAsState()
    val entry by navController.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "dashboard"
    val showBack = tabs.none { it.route == route }
    val activeTab = when (route) {
        editTransactionRoute -> "transactions"
        loanEditorRoute -> "budget"
        else -> if (showBack) navController.previousBackStackEntry?.destination?.route else route
    }
    val currentTheme by rememberUpdatedState(darkTheme)
    val changeTheme by rememberUpdatedState(onThemeChange)

    LaunchedEffect(viewModel) {
        viewModel.messages.collectLatest { snackbarHostState.showSnackbar(it) }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.reloadFromSyncedFile(showMessage = false)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val imeVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(if (darkTheme) Color(0xFF141414) else Color(0xFFF9F9F9))
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
            .imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
        BoxWithConstraints(Modifier.widthIn(max = 440.dp).fillMaxSize()) {
            val compact = maxWidth < 380.dp
            Scaffold(
                containerColor = MaterialTheme.colorScheme.surface,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    FinanceHeader(
                        compact = compact,
                        showBack = showBack,
                        darkTheme = darkTheme,
                        onBack = { navController.popBackStack() },
                        onThemeToggle = { onThemeChange(!darkTheme) },
                        onTool = { navController.navigate(it) { launchSingleTop = true } },
                    )
                },
                bottomBar = {
                    if (!imeVisible) {
                        FinanceTabs(
                            activeTab = activeTab,
                            compact = compact,
                            darkTheme = darkTheme,
                            onTab = navController::navigateToTab,
                        )
                    }
                },
                snackbarHost = { SnackbarHost(snackbarHostState, Modifier.padding(horizontal = pagePad())) },
            ) { padding ->
                Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
                    if (route != "settings") {
                        val banner = Modifier.padding(horizontal = pagePad(), vertical = 8.dp)
                        if (syncStatus.isLoading) {
                            Caption(
                                if (syncStatus.lastLoadedAt == null) "Loading finance data…" else "Refreshing finance data…",
                                modifier = banner,
                            )
                        } else {
                            syncStatus.lastError?.let { error ->
                                val status = if (syncStatus.lastLoadedAt == null) "Finance data unavailable" else "Showing last loaded data"
                                Text(
                                    "$status: $error",
                                    modifier = banner,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                )
                            }
                        }
                    }
                    NavHost(navController, startDestination = "dashboard", modifier = Modifier.weight(1f)) {
                        composable("dashboard") {
                            DashboardScreen(
                                viewModel = viewModel,
                                onBudget = { navController.navigateToTab("budget") },
                                onTransactions = { navController.navigateToTab("transactions") },
                                onEdit = navController::openTransaction,
                            )
                        }
                        composable("add") { addEntry ->
                            AddTransactionScreen(viewModel) {
                                if (navController.currentBackStackEntry == addEntry) {
                                    navController.navigateToTab("transactions")
                                }
                            }
                        }
                        composable("transactions") {
                            TransactionsScreen(viewModel, onEdit = navController::openTransaction)
                        }
                        composable("budget") {
                            BudgetScreen(viewModel) { loanKey ->
                                val destination = if (loanKey.isEmpty()) "loan_editor" else {
                                    "loan_editor?loanKey=${Uri.encode(loanKey)}"
                                }
                                navController.navigate(destination) { launchSingleTop = true }
                            }
                        }
                        composable("net_worth") {
                            NetWorthScreen(viewModel, onBudget = { navController.navigateToTab("budget") })
                        }
                        composable("settings") {
                            SettingsScreen(viewModel, darkTheme = currentTheme, onThemeChange = changeTheme)
                        }
                        composable("projection") { ProjectionScreen(viewModel) }
                        composable("savings_goals") { SavingsGoalsScreen(viewModel) }
                        composable(editTransactionRoute) { editEntry ->
                            val original = remember(editEntry) {
                                editEntry.savedStateHandle.get<Bundle>("original")?.toTransaction()
                            }
                            TransactionEditor(viewModel, original) {
                                if (navController.currentBackStackEntry == editEntry) {
                                    navController.navigateToTab("transactions")
                                }
                            }
                        }
                        composable(
                            route = loanEditorRoute,
                            arguments = listOf(navArgument("loanKey") {
                                type = NavType.StringType
                                nullable = true
                                defaultValue = null
                            }),
                        ) { loanEntry ->
                            LoanEditorScreen(
                                viewModel = viewModel,
                                loanKey = loanEntry.arguments?.getString("loanKey").orEmpty(),
                                onDone = {
                                    if (navController.currentBackStackEntry == loanEntry) {
                                        navController.navigateToTab("budget")
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TransactionEditor(
    viewModel: FinanceViewModel,
    original: FinanceTransaction?,
    onDone: () -> Unit,
) {
    val transactions by viewModel.transactions.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    if (original != null && original in transactions) {
        EditTransactionScreen(viewModel, original, onDone)
    } else {
        Column(Modifier.padding(pagePadding()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            PageHeading("Edit transaction")
            Caption(
                when {
                    original == null -> "Open the transaction again from the list."
                    syncStatus.lastLoadedAt != null -> "This transaction changed or was removed. Reopen it before editing."
                    syncStatus.isLoading -> "Loading transaction…"
                    else -> "Reload the synced directory, then open the transaction again."
                },
            )
        }
    }
}

@Composable
private fun FinanceHeader(
    compact: Boolean,
    showBack: Boolean,
    darkTheme: Boolean,
    onBack: () -> Unit,
    onThemeToggle: () -> Unit,
    onTool: (String) -> Unit,
) {
    val startPadding = when {
        compact && showBack -> 0.dp
        compact -> 10.dp
        showBack -> 6.dp
        else -> 16.dp
    }
    val brandStart = when {
        !showBack -> 0.dp
        compact -> 1.dp
        else -> 10.dp
    }
    Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 61.dp)
                .padding(start = startPadding, end = if (compact) 3.dp else 7.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showBack) GlyphButton("ChevronLeft", "Go back", onBack)
            Row(
                modifier = Modifier.weight(1f).padding(start = brandStart),
                horizontalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 9.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BrandMark(Modifier.size(if (compact) 23.dp else 28.dp))
                Text(
                    "Finance Tracker",
                    fontSize = if (compact) 15.sp else 17.sp,
                    fontWeight = FontWeight(660),
                    letterSpacing = (-0.65f).sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (showBack) {
                GlyphButton(if (darkTheme) "Moon" else "Sun", "Toggle theme", onThemeToggle)
            } else {
                tools.forEach { tool -> GlyphButton(tool.icon, tool.label, { onTool(tool.route) }) }
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
    }
}

@Composable
private fun FinanceTabs(activeTab: String?, compact: Boolean, darkTheme: Boolean, onTab: (String) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))) {
        HorizontalDivider(color = colors.outlineVariant)
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 8.dp, bottom = 10.dp)
                .selectableGroup(),
        ) {
            tabs.forEach { tab ->
                val selected = activeTab == tab.route
                val add = tab.route == "add"
                val shape = RoundedCornerShape(11.dp)
                val tile = when {
                    add && selected -> Modifier.background(
                        Brush.verticalGradient(listOf(Color(0xFFFF9B0B), Color(0xFFFF7100))),
                        shape,
                    )
                    add -> Modifier.background(colors.onSurface, shape)
                    selected -> Modifier.background(if (darkTheme) Color(0xFF303031) else Color(0xFFEFEFEF), shape)
                    else -> Modifier
                }
                val textColor = if (selected) colors.onSurface else colors.onSurfaceVariant
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(shape)
                        .selectable(selected = selected, role = Role.Tab, onClick = { onTab(tab.route) }),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(
                        modifier = Modifier.size(width = if (add) 38.dp else 51.dp, height = 32.dp).then(tile),
                        contentAlignment = Alignment.Center,
                    ) {
                        Glyph(
                            tab.icon,
                            size = 21.dp,
                            tint = if (add) (if (selected) Color.White else colors.surface) else textColor,
                        )
                    }
                    Text(
                        tab.label,
                        style = MaterialTheme.typography.bodySmall,
                        color = textColor,
                        fontSize = if (compact) 10.2f.sp else 11.3f.sp,
                        letterSpacing = (-0.25f).sp,
                        lineHeight = 15.sp,
                        fontWeight = FontWeight(if (selected) 680 else 510),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
