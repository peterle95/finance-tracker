package com.peterle95.financetracker.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

@Composable
fun TrendChart(labels: List<String>, series: List<List<Double>>, description: String) {
    val theme = MaterialTheme.colorScheme
    val colors = trendColors()
    val range = remember(series) {
        var min = Double.POSITIVE_INFINITY
        var max = Double.NEGATIVE_INFINITY
        series.forEach { line ->
            line.forEach { value ->
                if (value.isFinite()) {
                    min = minOf(min, value)
                    max = maxOf(max, value)
                }
            }
        }
        if (min.isFinite()) TrendRange(min, max) else null
    }
    if (range == null) {
        Text(
            "No matching activity.",
            modifier = Modifier.padding(top = 17.dp, bottom = 3.dp).clearAndSetSemantics {
                contentDescription = "$description. No matching activity."
            },
            style = MaterialTheme.typography.bodySmall,
            color = theme.onSurfaceVariant,
        )
        return
    }

    val count = maxOf(labels.size, series.maxOf { it.size })
    val ticks = remember(range) { (4 downTo 0).map { compactAmount(range.tick(it), range.step) } }
    val descriptionWithValues = remember(description, labels, series) {
        val latest = series.mapIndexedNotNull { index, values ->
            val last = values.indexOfLast { it.isFinite() }
            if (last < 0) null else buildString {
                if (series.size > 1) append("Series ${index + 1}, ")
                labels.getOrNull(last)?.takeIf { it.isNotBlank() }?.let { append("$it: ") }
                append(money(values[last]))
            }
        }
        "$description. Latest: ${latest.joinToString("; ")}."
    }
    val textMeasurer = rememberTextMeasurer()
    val axisStyle = MaterialTheme.typography.bodySmall.copy(
        color = theme.onSurfaceVariant,
        fontWeight = FontWeight.Normal,
        letterSpacing = 0.sp,
    )
    Canvas(
        Modifier.fillMaxWidth()
            .padding(top = 17.dp, bottom = 3.dp)
            .aspectRatio(330f / 173f)
            .semantics {
                role = Role.Image
                contentDescription = descriptionWithValues
            },
    ) {
        val scale = size.width / 330f
        if (scale <= 0f) return@Canvas
        val style = axisStyle.copy(fontSize = (10.8f * scale / density).sp)
        val maxYLabel = (size.width * .26f).toInt().coerceAtLeast(1)
        val yLabels = ticks.map {
            textMeasurer.measure(
                it, style, maxLines = 1, overflow = TextOverflow.Ellipsis,
                constraints = Constraints(maxWidth = maxYLabel),
            )
        }
        val labelEnd = maxOf(33f * scale, yLabels.maxOf { it.size.width }.toFloat())
        val left = labelEnd + 10f * scale
        val right = 311f * scale
        val top = 13f * scale
        val bottom = 145f * scale
        fun x(index: Int) = if (count == 1) (left + right) / 2f else
            left + (right - left) * index / (count - 1)

        yLabels.forEachIndexed { index, label ->
            val y = top + index * 33f * scale
            drawLine(
                color = theme.outlineVariant,
                start = Offset(labelEnd + 7f * scale, y),
                end = Offset(316f * scale, y),
                strokeWidth = scale,
            )
            drawText(
                label,
                topLeft = Offset(labelEnd - label.size.width, (y + 4f * scale - label.firstBaseline).coerceAtLeast(0f)),
            )
        }

        val labelStep = (count - 1) / 5 + 1
        val endSkip = (count - 1) / 10 + 1
        val xLabels = labels.indices.filter { index ->
            index == labels.lastIndex || index % labelStep == 0 && index < count - endSkip
        }
        val maxXLabel = (size.width * .4f).toInt().coerceAtLeast(1)
        var nextLabelStart = size.width + 5f * scale
        for (index in xLabels.asReversed()) {
            if (labels[index].isBlank()) continue
            val label = textMeasurer.measure(
                labels[index], style, maxLines = 1, overflow = TextOverflow.Ellipsis,
                constraints = Constraints(maxWidth = maxXLabel),
            )
            val start = (x(index) - label.size.width / 2f).coerceIn(0f, size.width - label.size.width)
            if (start + label.size.width + 5f * scale > nextLabelStart) continue
            val y = (166f * scale - label.firstBaseline)
                .coerceIn(0f, (size.height - label.size.height).coerceAtLeast(0f))
            drawText(label, topLeft = Offset(start, y))
            nextLabelStart = start
        }

        for (index in series.indices.reversed()) {
            val fill = if (index == 0) Path() else null
            val stroke = Path()
            var fillTop = bottom
            var segmentEnd: Offset? = null
            var last: Offset? = null
            fun closeFill() {
                segmentEnd?.let {
                    fill?.lineTo(it.x, bottom)
                    fill?.close()
                }
            }
            series[index].forEachIndexed { pointIndex, value ->
                if (!value.isFinite()) {
                    closeFill()
                    segmentEnd = null
                } else {
                    val point = Offset(x(pointIndex), bottom - (bottom - top) * range.fraction(value))
                    if (segmentEnd == null) {
                        stroke.moveTo(point.x, point.y)
                        fill?.moveTo(point.x, bottom)
                    } else {
                        stroke.lineTo(point.x, point.y)
                    }
                    fill?.lineTo(point.x, point.y)
                    fillTop = minOf(fillTop, point.y)
                    segmentEnd = point
                    last = point
                }
            }
            closeFill()
            if (fill != null && fillTop < bottom) {
                val wash = Color(0xFFFF9400)
                val brush = Brush.verticalGradient(
                    listOf(wash.copy(alpha = .24f), wash.copy(alpha = .01f)),
                    startY = fillTop,
                    endY = bottom,
                )
                drawPath(fill, brush)
            }
            val color = colors[index % colors.size]
            drawPath(
                stroke,
                color,
                style = Stroke(
                    width = (if (index == 0) 2.6f else 1.8f) * scale,
                    cap = StrokeCap.Round,
                    join = StrokeJoin.Round,
                ),
            )
            last?.let {
                drawCircle(theme.surface, radius = 4.35f * scale, center = it)
                drawCircle(color, radius = 2.85f * scale, center = it)
            }
        }
    }
}

@Composable
fun ChartKeys(labels: List<String>) {
    if (labels.isEmpty()) return
    val colors = trendColors()
    FlowRow(
        modifier = Modifier.fillMaxWidth().padding(top = if (labels.size == 1) 0.dp else 12.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        labels.forEachIndexed { index, label -> ChartKey(label, colors[index % colors.size]) }
    }
}

@Composable
fun DonutChart(entries: List<Pair<String, Double>>, percentage: Boolean = false) {
    val theme = MaterialTheme.colorScheme
    val colors = if (theme.surface.luminance() < .5f) {
        listOf(theme.primary, Color(0xFF515151), Color(0xFF707070), theme.outline, Color(0xFF303031))
    } else {
        listOf(theme.primary, Color(0xFFCDCDCD), Color(0xFFE3E3E3), theme.outline, Color(0xFFEFEFEF))
    }
    val positive = remember(entries) { entries.filter { it.second.isFinite() && it.second > 0.0 } }
    if (positive.isEmpty()) {
        Text("No matching activity.", style = MaterialTheme.typography.bodySmall, color = theme.onSurfaceVariant)
        return
    }
    val shares = remember(positive) {
        val max = positive.maxOf { it.second }
        val scaled = positive.map { it.second / max }
        val total = scaled.sum()
        scaled.map { it / total }
    }
    val gap = if (LocalConfiguration.current.screenWidthDp < 380) 12.dp else 22.dp
    BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 20.dp)) {
        val ringSize = (maxWidth * .48f).coerceAtMost(185.dp)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(gap),
        ) {
            Canvas(
                Modifier.size(ringSize).semantics {
                    role = Role.Image
                    contentDescription = "Allocation chart"
                },
            ) {
                val scale = size.width / 120f
                val diameter = 92f * scale
                val stroke = Stroke(width = 23f * scale)
                var start = -90.0
                shares.forEachIndexed { index, share ->
                    val sweep = (share * 360.0).toFloat()
                    var visible = sweep
                    if (shares.size > 1) visible -= minOf(1.728f, sweep / 2f)
                    drawArc(
                        color = colors[index % colors.size],
                        startAngle = start.toFloat(),
                        sweepAngle = visible,
                        useCenter = false,
                        topLeft = Offset(14f * scale, 14f * scale),
                        size = Size(diameter, diameter),
                        style = stroke,
                    )
                    start += share * 360.0
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                positive.forEachIndexed { index, (label, value) ->
                    Column(Modifier.semantics(mergeDescendants = true) {}) {
                        ChartKey(label, colors[index % colors.size])
                        Text(
                            if (percentage) "${(shares[index] * 100).roundToInt()}%" else money(value),
                            modifier = Modifier.padding(start = 12.dp),
                            style = MaterialTheme.typography.bodyMedium.copy(
                                fontSize = 14.sp,
                                lineHeight = 22.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = (-.3).sp,
                            ),
                            color = theme.onSurface,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ChartKey(label: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
        Box(Modifier.size(5.dp, 14.dp).background(color, RoundedCornerShape(2.dp)))
        Text(
            label,
            style = MaterialTheme.typography.bodySmall.copy(
                fontSize = 13.sp,
                lineHeight = 18.sp,
                fontWeight = FontWeight.Medium,
            ),
            color = MaterialTheme.colorScheme.secondary,
        )
    }
}

@Composable
private fun trendColors(): List<Color> = with(MaterialTheme.colorScheme) {
    listOf(primary, secondary, Color(0xFF989898), Color(0xFFC4A172), Color(0xFFBCBCBC))
}

private class TrendRange(private val min: Double, max: Double) {
    private val divisor = if ((max - min).isFinite()) 1.0 else 2.0
    private val bottom = min / divisor
    private val span = maxOf(1.0, max / divisor - bottom)
    private val top = maxOf(max, min + 1.0)
    val step = (span / 4.0) * divisor

    fun fraction(value: Double): Float = ((value / divisor - bottom) / span).toFloat().coerceIn(0f, 1f)

    fun tick(index: Int): Double {
        val fraction = index / 4.0
        return min * (1.0 - fraction) + top * fraction
    }
}

private fun compactAmount(value: Double, step: Double): String {
    if (value == 0.0) return "0"
    val magnitude = abs(value)
    val (unit, suffix) = when {
        magnitude >= 1e15 -> return DecimalFormat("0.#E0", DecimalFormatSymbols(Locale.US)).format(value)
        magnitude >= 1e12 -> 1e12 to "T"
        magnitude >= 1e9 -> 1e9 to "B"
        magnitude >= 1e6 -> 1e6 to "M"
        magnitude >= 1e3 -> 1e3 to "k"
        else -> 1.0 to ""
    }
    val pattern = when {
        step / unit < .01 -> "0.###"
        step / unit < .1 || unit == 1.0 && step < .5 -> "0.##"
        unit > 1.0 || step < 1.0 -> "0.#"
        else -> "0"
    }
    return DecimalFormat(pattern, DecimalFormatSymbols(Locale.US)).format(value / unit) + suffix
}
