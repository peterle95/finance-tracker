package com.peterle95.financetracker.ui.screens

import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.domain.SavingsGoal
import com.peterle95.financetracker.domain.SavingsGoals
import com.peterle95.financetracker.domain.SavingsGoalsSummary
import com.peterle95.financetracker.domain.formatAmountField
import com.peterle95.financetracker.domain.parseAmountText
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.components.ActionButton
import com.peterle95.financetracker.ui.components.Badge
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.DateField
import com.peterle95.financetracker.ui.components.DialogActions
import com.peterle95.financetracker.ui.components.FinanceDialog
import com.peterle95.financetracker.ui.components.FinanceField
import com.peterle95.financetracker.ui.components.GlyphButton
import com.peterle95.financetracker.ui.components.HeroAmount
import com.peterle95.financetracker.ui.components.IconTile
import com.peterle95.financetracker.ui.components.MetricLabel
import com.peterle95.financetracker.ui.components.PageHeading
import com.peterle95.financetracker.ui.components.Panel
import com.peterle95.financetracker.ui.components.Picker
import com.peterle95.financetracker.ui.components.ProgressTrack
import com.peterle95.financetracker.ui.components.Segments
import com.peterle95.financetracker.ui.components.TextAction
import com.peterle95.financetracker.ui.components.ValueRow
import com.peterle95.financetracker.ui.components.money
import com.peterle95.financetracker.ui.components.pageGap
import com.peterle95.financetracker.ui.components.pagePadding
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

private val goalFilters = listOf("All", "Active", "Completed", "Archived")
private val goalPriorities = listOf("High", "Medium", "Low")
private val goalDateFormat = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

private enum class GoalDialog { Add, Edit, Allocate, Delete, Distribute, Report }

@Composable
fun SavingsGoalsScreen(viewModel: FinanceViewModel) {
    val settings by viewModel.budgetSettingsModel.collectAsState()
    val goals = remember(settings.savingsGoals) { SavingsGoals.sortedGoals(settings.savingsGoals) }
    val summary = remember(settings) { SavingsGoals.summary(settings) }
    val toDistribute = minOf(SavingsGoals.distributableSavings(settings), summary.totalTarget)
    val context = LocalContext.current
    var filter by rememberSaveable { mutableIntStateOf(0) }
    var dialog by rememberSaveable { mutableStateOf<GoalDialog?>(null) }
    var goalKey by rememberSaveable { mutableStateOf<String?>(null) }
    var submitting by remember { mutableStateOf(false) }
    val selected = goals.firstOrNull { it.key == goalKey }
    val listed = goals.filter {
        when (filter) {
            1 -> !it.isArchived && !SavingsGoals.progress(it).isComplete
            2 -> !it.isArchived && SavingsGoals.progress(it).isComplete
            3 -> it.isArchived
            else -> !it.isArchived
        }
    }

    fun close() {
        if (!submitting) {
            dialog = null
            goalKey = null
        }
    }

    fun submit(resetFilter: Boolean = false, change: ((Boolean) -> Unit) -> Unit) {
        if (submitting) return
        submitting = true
        change { success ->
            submitting = false
            if (success) {
                if (resetFilter) filter = 0
                close()
            }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = pagePadding(),
        verticalArrangement = Arrangement.spacedBy(pageGap()),
    ) {
        item {
            PageHeading("Savings goals", "${summary.activeGoals} active · ${summary.overallProgress.roundToInt()}% funded") {
                ActionButton("Add goal", { dialog = GoalDialog.Add }, icon = "Plus", primary = true)
            }
        }
        item {
            SavingsOverview(
                summary = summary,
                onDistribute = {
                    if (toDistribute > 0) {
                        dialog = GoalDialog.Distribute
                    } else {
                        Toast.makeText(context, "No available savings or open targets", Toast.LENGTH_SHORT).show()
                    }
                },
                onReport = { dialog = GoalDialog.Report },
            )
        }
        item { Segments(goalFilters, filter, { filter = it }) }
        if (listed.isEmpty()) {
            item { Caption("No goals here yet.") }
        }
        items(listed, key = { it.key }) { goal ->
            SavingsGoalCard(
                goal = goal,
                onEdit = {
                    goalKey = goal.key
                    dialog = GoalDialog.Edit
                },
                onAllocate = {
                    goalKey = goal.key
                    dialog = GoalDialog.Allocate
                },
            )
        }
    }

    val currentDialog = dialog
    key(currentDialog, goalKey) {
        when (currentDialog) {
            GoalDialog.Add, GoalDialog.Edit -> if (currentDialog == GoalDialog.Add || selected != null) {
                GoalEditor(
                    goal = selected,
                    submitting = submitting,
                    onDismiss = ::close,
                    onSave = { name, description, amount, priority, date ->
                        submit(resetFilter = true) { result ->
                            if (selected == null) {
                                viewModel.addSavingsGoal(name, description, amount, priority, date, result)
                            } else {
                                viewModel.updateSavingsGoal(selected.key, name, description, amount, priority, date, result)
                            }
                        }
                    },
                    onArchive = {
                        if (selected != null) {
                            submit(resetFilter = true) { viewModel.setSavingsGoalArchived(selected.key, !selected.isArchived, it) }
                        }
                    },
                    onDelete = { dialog = GoalDialog.Delete },
                )
            }
            GoalDialog.Allocate -> if (selected != null) {
                AllocationEditor(
                    goal = selected,
                    available = SavingsGoals.availableForGoal(settings, selected.key),
                    submitting = submitting,
                    onDismiss = ::close,
                    onSave = { amount -> submit { viewModel.allocateSavingsGoal(selected.key, amount, it) } },
                )
            }
            GoalDialog.Delete -> if (selected != null) {
                FinanceDialog("Delete goal?", ::close) {
                    Caption("${selected.name} · ${money(selected.allocatedAmount)} will be unallocated.")
                    DialogActions("Delete", ::close, { submit { viewModel.deleteSavingsGoal(selected.key, it) } }, !submitting)
                }
            }
            GoalDialog.Distribute -> {
                FinanceDialog("Auto-distribute savings?", ::close) {
                    Caption("Distribute ${money(toDistribute)} across goals, starting with the highest priority. Existing allocations may change.")
                    DialogActions("Distribute", ::close, { submit { viewModel.autoDistributeSavings(it) } }, !submitting && toDistribute > 0)
                }
            }
            GoalDialog.Report -> SavingsReport(summary, goals, ::close) {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "Savings report")
                    putExtra(Intent.EXTRA_TEXT, SavingsGoals.reportText(settings))
                }
                context.startActivity(Intent.createChooser(intent, "Share report"))
            }
            null -> Unit
        }
        Unit
    }
}

@Composable
private fun SavingsOverview(
    summary: SavingsGoalsSummary,
    onDistribute: () -> Unit,
    onReport: () -> Unit,
) {
    Panel {
        MetricLabel("Unallocated savings")
        HeroAmount(money(summary.unallocated))
        ProgressTrack(if (summary.totalSavings > 0) (summary.totalAllocated / summary.totalSavings).toFloat().coerceIn(0f, 1f) else 0f)
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Caption("${money(summary.totalAllocated)} allocated", Modifier.weight(1f))
            Caption("of ${money(summary.totalSavings)}")
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ActionButton("Auto-distribute", onDistribute, Modifier.weight(1.33f), icon = "Sparkles")
            ActionButton("Report", onReport, Modifier.weight(1f), icon = "FileText")
        }
    }
}

@Composable
private fun SavingsGoalCard(goal: SavingsGoal, onEdit: () -> Unit, onAllocate: () -> Unit) {
    val progress = SavingsGoals.progress(goal)
    val percent = progress.progressPercent.roundToInt()
    val deadline = goal.targetDate?.let { date ->
        runCatching { LocalDate.parse(date).format(goalDateFormat) }.getOrDefault(date)
    }
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Panel {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 54.dp),
            horizontalArrangement = Arrangement.spacedBy(11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconTile("Target")
            Column(Modifier.weight(1f)) {
                Text(goal.name, style = MaterialTheme.typography.titleLarge)
                Caption(
                    when {
                        progress.isComplete -> "Goal achieved"
                        deadline != null -> "By $deadline"
                        else -> "No deadline"
                    },
                )
            }
            GlyphButton("Pencil", "Edit goal", onEdit)
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                buildAnnotatedString {
                    append(money(goal.allocatedAmount))
                    withStyle(SpanStyle(color = muted)) {
                        append(" / ${money(goal.targetAmount)}")
                    }
                },
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium,
            )
            Badge("$percent%", tone = if (progress.isComplete) 1 else 0)
        }
        ProgressTrack((percent / 100f).coerceIn(0f, 1f))
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Badge("${goal.priority} priority", icon = "Flag")
            TextAction("Allocate savings", onAllocate, icon = "ChevronRight")
        }
    }
}

@Composable
private fun GoalEditor(
    goal: SavingsGoal?,
    submitting: Boolean,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String, String) -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
) {
    var name by rememberSaveable { mutableStateOf(goal?.name.orEmpty()) }
    var description by rememberSaveable { mutableStateOf(goal?.description.orEmpty()) }
    var amount by rememberSaveable { mutableStateOf(goal?.let { formatAmountField(it.targetAmount) }.orEmpty()) }
    var date by rememberSaveable { mutableStateOf(goal?.targetDate.orEmpty()) }
    var priority by rememberSaveable { mutableStateOf(goal?.priority?.takeIf { it in goalPriorities } ?: "Medium") }
    val valid = name.isNotBlank() && parseAmountText(amount)?.let { it.isFinite() && it > 0 } == true

    FinanceDialog(if (goal == null) "Add goal" else "Edit goal", onDismiss) {
        FinanceField("Goal name", name, { if (it.length <= maxOf(48, name.length)) name = it }, Modifier.fillMaxWidth(), enabled = !submitting)
        FinanceField("Description", description, { description = it }, Modifier.fillMaxWidth(), enabled = !submitting)
        FinanceField("Target amount (€)", amount, { amount = it }, Modifier.fillMaxWidth(), "0.00", KeyboardType.Decimal, enabled = !submitting)
        DateField("Target date", date, { date = it }, Modifier.fillMaxWidth(), enabled = !submitting)
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Text("Priority", style = MaterialTheme.typography.bodyMedium)
            Picker(priority, goalPriorities, { if (!submitting) priority = goalPriorities[it] }, Modifier.fillMaxWidth())
        }
        if (goal != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ActionButton(
                    if (goal.isArchived) "Restore" else "Archive",
                    onArchive,
                    Modifier.weight(1f),
                    icon = "Archive",
                    enabled = !submitting,
                )
                ActionButton("Delete", onDelete, Modifier.weight(1f), icon = "Trash2", enabled = !submitting, destructive = true)
            }
        }
        DialogActions("Save", onDismiss, { onSave(name, description, amount, priority, date) }, valid && !submitting)
    }
}

@Composable
private fun AllocationEditor(
    goal: SavingsGoal,
    available: Double,
    submitting: Boolean,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    var amount by rememberSaveable { mutableStateOf(formatAmountField(goal.allocatedAmount)) }
    val maximum = minOf(available, goal.targetAmount).coerceAtLeast(0.0)
    val valid = amount.isNotBlank() && parseAmountText(amount)?.let { it >= 0.0 && it <= available + 1e-9 } == true
    FinanceDialog("Allocate savings", onDismiss) {
        Column {
            Text(goal.name, style = MaterialTheme.typography.titleMedium)
            ValueRow("Target", money(goal.targetAmount))
            ValueRow("Currently allocated", money(goal.allocatedAmount), divider = true)
            ValueRow("Still needed", money(SavingsGoals.progress(goal).remaining), divider = true)
            ValueRow("Available for this goal", money(available), divider = true)
        }
        FinanceField("New total allocation (€)", amount, { amount = it }, Modifier.fillMaxWidth(), "0.00", KeyboardType.Decimal, enabled = !submitting)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton("Clear", { amount = "0" }, Modifier.weight(1f), enabled = !submitting)
            ActionButton(
                if (maximum == goal.targetAmount) "Complete goal" else "Max available",
                { amount = formatAmountField(maximum) },
                Modifier.weight(1f),
                enabled = !submitting,
            )
        }
        DialogActions("Save", onDismiss, { onSave(amount) }, valid && !submitting)
    }
}

@Composable
private fun SavingsReport(
    summary: SavingsGoalsSummary,
    goals: List<SavingsGoal>,
    onDismiss: () -> Unit,
    onShare: () -> Unit,
) {
    FinanceDialog("Savings report", onDismiss) {
        Column {
            ValueRow("Savings", money(summary.totalSavings))
            ValueRow("Allocated", money(summary.totalAllocated), divider = true)
            ValueRow("Unallocated", money(summary.unallocated), divider = true)
            goals.filterNot { it.isArchived }.forEach { goal ->
                ValueRow(goal.name, "${money(goal.allocatedAmount)} / ${money(goal.targetAmount)}", divider = true)
            }
        }
        ActionButton("Share report", onShare, Modifier.fillMaxWidth(), icon = "Upload", primary = true)
    }
}
