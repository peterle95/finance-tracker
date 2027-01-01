package com.peterle95.financetracker.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.domain.BarBreakdownMode
import com.peterle95.financetracker.domain.ChartDisplayMode
import com.peterle95.financetracker.domain.DayOfWeekHeatmapModel
import com.peterle95.financetracker.domain.HistoricalBarChartModel
import com.peterle95.financetracker.ui.components.Caption
import com.peterle95.financetracker.ui.components.ChartKeys
import com.peterle95.financetracker.ui.components.money
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.roundToLong

private val plotHeight = 157.dp
private val chartMonthFormat = DateTimeFormatter.ofPattern("MMMM uuuu", Locale.US)

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun HistoricalBars(
    model: HistoricalBarChartModel,
    breakdown: BarBreakdownMode,
    showLabels: Boolean,
    onInspect: (String) -> Unit,
    onToggleDisplay: (() -> Unit)?,
) {
    val scheme = MaterialTheme.colorScheme
    val dark = scheme.surface.luminance() < 0.5f
    val neutral = if (dark) listOf(Color(0xFF707070), Color(0xFF515151)) else listOf(Color(0xFFE3E3E3), Color(0xFFCDCDCD))
    val accent = listOf(Color(0xFFFF9B0B), Color(0xFFFF7100))
    val otherSeries = listOf(scheme.secondary, Color(0xFF989898), Color(0xFFC4A172), Color(0xFFBCBCBC))
    val percentage = model.displayMode == ChartDisplayMode.Percentage && breakdown != BarBreakdownMode.OverUnder
    val stacked = breakdown == BarBreakdownMode.Categories
    val data = remember(model, breakdown) {
        val rows = model.series.map { series -> series.values.map { it.takeIf(Double::isFinite) ?: 0.0 } }
        val peak = rows.flatten().maxOrNull()?.coerceAtLeast(1.0) ?: 1.0
        if (percentage && breakdown == BarBreakdownMode.Total) rows.map { row -> row.map { it / peak * 100.0 } } else rows
    }
    val highByMonth = model.labels.indices.map { index ->
        val values = data.map { it[index] }
        if (stacked) values.filter { it > 0.0 }.sum() else values.maxOrNull() ?: 0.0
    }
    val lowByMonth = model.labels.indices.map { index ->
        val values = data.map { it[index] }
        if (stacked) values.filter { it < 0.0 }.sum() else values.minOrNull() ?: 0.0
    }
    val low = minOf(lowByMonth.minOrNull() ?: 0.0, 0.0)
    val highValue = maxOf(highByMonth.maxOrNull() ?: 0.0, if (percentage) 100.0 else 1.0)
    val unit = 10.0.pow(floor(log10((highValue - low) / 4)))
    val step = if (percentage && low == 0.0 && highValue == 100.0) 25.0 else ceil((highValue - low) / (4 * unit)) * unit
    val high = low + 4 * step
    fun y(value: Double) = plotHeight * ((high - value) / (high - low)).toFloat().coerceIn(0f, 1f)
    fun valueLabel(value: Double) = if (percentage) "${value.roundToLong()}%" else money(value)
    var selectedMonth by remember(model.labels, model.series) { mutableIntStateOf(model.labels.lastIndex) }
    val tickStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 11.2.sp, lineHeight = 14.sp, letterSpacing = 0.sp)

    BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 23.dp)) {
        val graphWidth = (maxWidth - 38.dp).coerceAtLeast(1.dp)
        val graphContentWidth = graphWidth * (model.labels.size.coerceAtLeast(12) / 12f)
        for (tick in 0..4) {
            val value = low + step * tick
            Text(
                if (percentage) valueLabel(value) else compactAxis(value),
                modifier = Modifier.offset(y = y(value) - 7.dp).width(29.dp),
                style = tickStyle, color = scheme.onSurfaceVariant, textAlign = TextAlign.End, maxLines = 1,
            )
        }
        Column(
            Modifier.padding(start = 38.dp).width(graphWidth)
                .horizontalScroll(rememberScrollState(if (model.labels.size > 12) Int.MAX_VALUE else 0)),
        ) {
            Box(Modifier.width(graphContentWidth).height(plotHeight)) {
                for (tick in 0..4) {
                    Spacer(
                        Modifier.offset(y = (y(low + step * tick)).coerceAtMost(plotHeight - 1.dp))
                            .fillMaxWidth().height(1.dp).background(scheme.outlineVariant),
                    )
                }
                Row(Modifier.fillMaxWidth().fillMaxHeight().selectableGroup()) {
                    model.labels.forEachIndexed { index, label ->
                        val month = YearMonth.parse(label).format(chartMonthFormat)
                        val active = selectedMonth == index
                        val values = data.map { it[index] }
                        val amount = when {
                            stacked -> valueLabel(values.sum())
                            values.isEmpty() -> valueLabel(0.0)
                            values.size == 1 -> valueLabel(values.single())
                            else -> values.mapIndexed { series, value -> "${model.series[series].label}: ${valueLabel(value)}" }.joinToString(" · ")
                        }
                        val description = "$month · $amount"
                        Box(
                            Modifier.weight(1f).fillMaxHeight().semantics {
                                contentDescription = description
                                selected = active
                            }.combinedClickable(
                                role = Role.Button,
                                onClick = {
                                    selectedMonth = index
                                    onInspect(description)
                                },
                                onLongClick = onToggleDisplay,
                                onLongClickLabel = onToggleDisplay?.let { "Switch chart display" },
                            ),
                        ) {
                            Row(
                                Modifier.align(Alignment.TopCenter).fillMaxHeight().fillMaxWidth(0.56f),
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                val colorFor: (Int) -> List<Color> = { series ->
                                    when {
                                        data.size == 1 -> if (active) accent else neutral
                                        series == 0 -> if (active) accent else accent.map { it.copy(alpha = 0.58f) }
                                        else -> listOf(otherSeries[(series - 1) % otherSeries.size])
                                    }
                                }
                                if (stacked) {
                                    Box(Modifier.fillMaxWidth().fillMaxHeight()) {
                                        var positive = 0.0
                                        var negative = 0.0
                                        values.forEachIndexed { series, value ->
                                            val base = if (value >= 0.0) positive else negative
                                            val end = base + value
                                            if (value >= 0.0) positive = end else negative = end
                                            HistoricalBar(value, y(maxOf(base, end)), y(minOf(base, end)), colorFor(series), rounded = false)
                                        }
                                    }
                                } else {
                                    values.forEachIndexed { series, value ->
                                        Box(Modifier.weight(1f).fillMaxHeight()) {
                                            HistoricalBar(value, y(maxOf(0.0, value)), y(minOf(0.0, value)), colorFor(series))
                                        }
                                    }
                                }
                            }
                            if (showLabels && values.isNotEmpty()) {
                                Text(
                                    valueLabel(values.sum()), modifier = Modifier.fillMaxWidth()
                                        .offset(y = (y(highByMonth[index]) - 14.dp).coerceAtLeast(0.dp)),
                                    style = tickStyle, color = scheme.onSurfaceVariant, textAlign = TextAlign.Center,
                                    overflow = TextOverflow.Ellipsis, maxLines = 1,
                                )
                            }
                        }
                    }
                }
            }
            Row(Modifier.width(graphContentWidth).height(30.dp).padding(top = 6.dp)) {
                model.labels.forEachIndexed { index, label ->
                    Text(
                        if (model.labels.size <= 6 || index % 2 == 1) shortMonth(label) else "",
                        modifier = Modifier.weight(1f),
                        textAlign = TextAlign.Center, style = tickStyle, color = scheme.onSurfaceVariant, maxLines = 1,
                    )
                }
            }
        }
    }
    if (model.series.size > 1) ChartKeys(model.series.map { it.label })
}

@Composable
private fun HistoricalBar(value: Double, top: Dp, bottom: Dp, colors: List<Color>, rounded: Boolean = true) {
    if (value == 0.0) return
    val shape = RoundedCornerShape(if (rounded) 6.dp else 0.dp)
    val bounds = Modifier.offset(y = top).fillMaxWidth().height((bottom - top).coerceAtLeast(0.5.dp))
    Box(if (colors.size == 1) bounds.background(colors.single(), shape) else bounds.background(Brush.verticalGradient(colors), shape))
}

@Composable
internal fun DayOfWeekHeatmap(model: DayOfWeekHeatmapModel, onInspect: (String) -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val peak = model.totals.flatten().maxOfOrNull { abs(it) } ?: 0.0
    val shape = RoundedCornerShape(7.dp)
    val tickStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp, lineHeight = 16.sp, letterSpacing = 0.sp)
    var selectedCell by remember(model) { mutableIntStateOf(-1) }
    Column(Modifier.fillMaxWidth().padding(top = 14.dp).selectableGroup(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            model.weekdays.forEach { day ->
                Text(day, Modifier.weight(1f), color = scheme.onSurfaceVariant, style = tickStyle, textAlign = TextAlign.Center, maxLines = 1)
            }
        }
        model.totals.forEachIndexed { monthIndex, totals ->
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                val month = model.months[monthIndex].format(chartMonthFormat)
                totals.forEachIndexed { dayIndex, value ->
                    val index = monthIndex * model.weekdays.size + dayIndex
                    val active = selectedCell == index
                    val description = "$month · ${model.weekdays[dayIndex]} · ${money(value)}"
                    val color = if (value == 0.0 || peak == 0.0) {
                        scheme.surfaceVariant
                    } else {
                        scheme.primary.copy(alpha = (0.17 + abs(value) / peak * 0.83).toFloat().coerceIn(0f, 1f))
                    }
                    Box(
                        Modifier.weight(1f).aspectRatio(1f).background(color, shape)
                            .then(if (active) Modifier.border(1.dp, scheme.onSurface, shape) else Modifier)
                            .semantics { contentDescription = description }
                            .selectable(
                                selected = active,
                                role = Role.Button,
                                onClick = {
                                    selectedCell = index
                                    onInspect(description)
                                },
                            ),
                    )
                }
            }
        }
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Caption("${shortMonth(model.months.first().toString())} – ${shortMonth(model.months.last().toString())} · One row per month", Modifier.weight(1f))
        Caption("Max ${money(peak)}")
    }
}

private fun compactAxis(amount: Double): String = if (abs(amount) >= 1_000.0) {
    String.format(Locale.US, "%.1f", amount / 1_000.0).removeSuffix(".0") + "k"
} else {
    amount.roundToLong().toString()
}
