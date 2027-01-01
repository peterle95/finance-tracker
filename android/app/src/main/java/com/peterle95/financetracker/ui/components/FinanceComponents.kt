package com.peterle95.financetracker.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.domain.ReportScope
import java.util.Locale
import kotlin.math.roundToInt

private val PanelShape = RoundedCornerShape(17.dp)
private val ButtonShape = RoundedCornerShape(12.dp)
private val Accent = Brush.verticalGradient(listOf(Color(0xFFFF9B0B), Color(0xFFFF7100)))
private val InSectionHeading = compositionLocalOf { false }

fun money(value: Double): String = String.format(Locale.GERMANY, "%,.2f €", value)

@Composable
private fun compactPage(): Boolean = LocalConfiguration.current.screenWidthDp < 380

@Composable
fun pagePad(): Dp = if (compactPage()) 12.dp else 16.dp

@Composable
fun pageGap(): Dp = if (compactPage()) 12.dp else 14.dp

@Composable
fun pagePadding(): PaddingValues =
    PaddingValues(start = pagePad(), top = 22.dp, end = pagePad(), bottom = 30.dp)

@Composable
fun PageHeading(title: String, subtitle: String = "", action: @Composable () -> Unit = {}) {
    val compact = compactPage()
    val headingStyle = MaterialTheme.typography.headlineMedium
    HeadingLayout(
        modifier = Modifier.padding(bottom = if (compact) 4.dp else 6.dp),
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    title,
                    modifier = Modifier.semantics { heading() },
                    style = if (compact) {
                        headingStyle.copy(fontSize = 22.72.sp, lineHeight = 27.26.sp, letterSpacing = (-0.98).sp)
                    } else {
                        headingStyle
                    },
                    color = MaterialTheme.colorScheme.onSurface,
                )
                if (subtitle.isNotBlank()) {
                    Text(
                        subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        fontSize = 13.76.sp,
                        lineHeight = 20.64.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        },
        action = action,
    )
}

@Composable
fun Panel(
    modifier: Modifier = Modifier,
    padding: Dp = pagePad(),
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier.fillMaxWidth()
            .dropShadow(PanelShape, Shadow(radius = 3.dp, color = Color(0x06000000), offset = DpOffset(0.dp, 1.dp)))
            .background(MaterialTheme.colorScheme.surface, PanelShape)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, PanelShape)
            .padding(padding + 1.dp),
        content = content,
    )
}

@Composable
fun SectionHeading(title: String, action: @Composable () -> Unit = {}) {
    HeadingLayout(
        section = true,
        title = {
            Text(
                title,
                modifier = Modifier.semantics { heading() },
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        },
        action = { CompositionLocalProvider(InSectionHeading provides true, content = action) },
    )
}

@Composable
private fun HeadingLayout(
    modifier: Modifier = Modifier,
    section: Boolean = false,
    title: @Composable () -> Unit,
    action: @Composable () -> Unit,
) {
    Layout(
        modifier = modifier.fillMaxWidth(),
        content = {
            Box { title() }
            Box { action() }
        },
    ) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val label = measurables[0].measure(loose)
        val control = measurables[1].measure(loose)
        val gap = 10.dp.roundToPx()
        val square = section && control.width == 44.dp.roundToPx() && control.height == control.width
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else {
            label.width + (if (control.width > 0) gap else 0) + control.width
        }
        val wrap = control.width > 0 && label.width + gap + control.width > width
        val height = when {
            wrap -> label.height + gap + control.height
            square -> maxOf(label.height, control.height - 15.dp.roundToPx())
            else -> maxOf(label.height, control.height)
        }
        layout(width, height) {
            label.placeRelative(
                0,
                when {
                    wrap -> 0
                    square -> (control.height - label.height) / 2 - 9.dp.roundToPx()
                    else -> (height - label.height) / 2
                },
            )
            control.placeRelative(
                if (wrap) 0 else width - control.width + if (square) gap else 0,
                when {
                    wrap -> label.height + gap
                    square -> -9.dp.roundToPx()
                    else -> (height - control.height) / 2
                },
            )
        }
    }
}

@Composable
fun Caption(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        modifier = modifier,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = MaterialTheme.typography.bodySmall,
        fontSize = 13.12.sp,
        lineHeight = 19.68.sp,
        fontWeight = FontWeight(430),
    )
}

@Composable
fun MetricLabel(text: String) {
    Text(
        text.uppercase(Locale.getDefault()),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
fun HeroAmount(text: String) {
    val width = LocalConfiguration.current.screenWidthDp.coerceAtMost(440)
    val size = (width * .081f).coerceIn(29.6f, 36f)
    Text(
        text,
        modifier = Modifier.padding(vertical = 5.dp),
        style = MaterialTheme.typography.headlineLarge,
        fontSize = size.sp,
        lineHeight = (size * 1.2f).sp,
        letterSpacing = (-.051f * size).sp,
        color = MaterialTheme.colorScheme.onSurface,
    )
}

@Composable
fun Badge(text: String, tone: Int = 0, icon: String? = null) {
    val colors = MaterialTheme.colorScheme
    val dark = colors.surface.luminance() < .5f
    val background = when {
        tone > 0 -> if (dark) Color(0xFF153426) else Color(0xFFEDFCF2)
        tone < 0 -> if (dark) Color(0xFF402326) else Color(0xFFFFF1F1)
        else -> colors.surfaceVariant
    }
    val foreground = when {
        tone > 0 -> colors.tertiary
        tone < 0 -> colors.error
        else -> colors.secondary
    }
    Row(
        Modifier.background(background, RoundedCornerShape(6.dp)).padding(horizontal = 7.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Glyph(icon, size = 14.dp, tint = foreground)
        Text(
            text,
            color = foreground,
            style = MaterialTheme.typography.bodySmall,
            fontSize = 11.78.sp,
            lineHeight = 15.31.sp,
            letterSpacing = (-0.14).sp,
            fontWeight = FontWeight(560),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun ValueRow(label: String, value: String, divider: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth()) {
        if (divider) HorizontalDivider(color = colors.outlineVariant)
        Row(
            Modifier.fillMaxWidth().defaultMinSize(minHeight = if (divider) 43.dp else 44.dp)
                .padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                label,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.bodyMedium,
                fontSize = 14.4.sp,
                color = colors.secondary,
            )
            Text(
                value,
                style = MaterialTheme.typography.bodyMedium,
                fontSize = 14.72.sp,
                fontWeight = FontWeight(610),
                letterSpacing = (-0.34).sp,
                color = colors.onSurface,
                textAlign = TextAlign.End,
            )
        }
    }
}

@Composable
fun ProgressTrack(fraction: Float) {
    val fill = if (fraction.isNaN()) 0f else (fraction.coerceIn(0f, 1f) * 100).roundToInt() / 100f
    val shape = RoundedCornerShape(20.dp)
    Box(
        Modifier.fillMaxWidth().padding(vertical = 12.dp).height(9.dp)
            .background(MaterialTheme.colorScheme.surfaceVariant, shape)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(fill, 0f..1f) },
    ) {
        Box(Modifier.fillMaxWidth(fill).fillMaxHeight().background(Accent, shape))
    }
}

@Composable
fun ActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: String? = null,
    primary: Boolean = false,
    enabled: Boolean = true,
    destructive: Boolean = false,
) {
    val colors = MaterialTheme.colorScheme
    val compact = compactPage()
    val dark = colors.surface.luminance() < .5f
    val border = if (primary) Color(0xFF141414) else colors.outline
    val foreground = when {
        primary -> if (dark) Color(0xFF181818) else Color.White
        destructive -> colors.error
        else -> colors.onSurface
    }
    val buttonBackground = when {
        !primary -> Modifier.background(colors.surface)
        dark -> Modifier.background(Color(0xFFF5F5F5))
        else -> Modifier.drawWithCache {
            val direction = Offset(.4226f, .9063f)
            val center = Offset(size.width / 2, size.height / 2)
            val span = direction * ((size.width * direction.x + size.height * direction.y) / 2)
            val gradient = Brush.linearGradient(
                0f to Color(0xFF333333),
                .62f to Color(0xFF181818),
                1f to Color(0xFF242424),
                start = center - span,
                end = center + span,
            )
            onDrawBehind { drawRect(gradient) }
        }
    }
    val outerShadow = if (primary) {
        Modifier.dropShadow(
            ButtonShape,
            Shadow(radius = 4.dp, color = Color(0x22000000), offset = DpOffset(0.dp, 2.dp)),
        )
    } else {
        Modifier
            .dropShadow(ButtonShape, Shadow(radius = 2.dp, color = Color(0x0B000000), offset = DpOffset(0.dp, 1.dp)))
            .dropShadow(ButtonShape, Shadow(radius = 4.dp, color = Color(0x07000000), offset = DpOffset(0.dp, 3.dp)))
    }
    val insetShadow = if (primary) {
        Shadow(radius = 1.dp, color = Color(0x38FFFFFF), offset = DpOffset(0.dp, 1.dp))
    } else {
        Shadow(radius = 2.dp, color = Color(0x04000000), offset = DpOffset(0.dp, (-2).dp))
    }
    Row(
        modifier.defaultMinSize(minHeight = 44.dp)
            .alpha(if (enabled) 1f else .5f)
            .then(outerShadow)
            .clip(ButtonShape)
            .then(buttonBackground)
            .innerShadow(ButtonShape, insetShadow)
            .border(1.dp, border, ButtonShape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = if (compact) 9.dp else 13.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Glyph(icon, size = 17.dp, tint = foreground)
        Text(
            text,
            color = foreground,
            style = MaterialTheme.typography.bodyMedium,
            fontSize = if (compact) 13.28.sp else 14.24.sp,
            lineHeight = if (compact) 16.73.sp else 17.94.sp,
            fontWeight = FontWeight(550),
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun TextAction(text: String, onClick: () -> Unit, icon: String? = null) {
    val color = MaterialTheme.colorScheme.onSurface
    Row(
        Modifier.defaultMinSize(minHeight = if (InSectionHeading.current) 28.dp else 44.dp)
            .clickable(role = Role.Button, onClick = onClick),
        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text,
            style = MaterialTheme.typography.bodySmall,
            fontSize = 13.44.sp,
            fontWeight = FontWeight(570),
            color = color,
        )
        if (icon != null) Glyph(icon, size = 17.dp, tint = color)
    }
}

@Composable
@OptIn(ExperimentalLayoutApi::class)
fun Segments(
    labels: List<String>,
    selected: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    icons: List<String> = emptyList(),
) {
    val colors = MaterialTheme.colorScheme
    val compact = compactPage()
    val shape = RoundedCornerShape(9.dp)
    val fitLabels = compact && labels.size == 4 && labels.any { it.length > 5 }
    val horizontalPadding = when {
        fitLabels -> 3.dp
        compact -> 5.dp
        else -> 7.dp
    }
    val labelStyle = MaterialTheme.typography.bodySmall.copy(
        fontSize = if (compact) 12.48.sp else 13.34.sp,
        lineHeight = if (compact) 14.98.sp else 16.01.sp,
        fontWeight = FontWeight(610),
    )
    val weights = if (fitLabels) {
        val measurer = rememberTextMeasurer()
        with(LocalDensity.current) {
            labels.mapIndexed { index, label ->
                val textWidth = measurer.measure(label, style = labelStyle, maxLines = 1).size.width
                val iconWidth = if (icons.getOrNull(index).isNullOrBlank()) 0f else 22.dp.toPx()
                (textWidth + iconWidth + 2 * horizontalPadding.toPx()).coerceAtLeast(44.dp.toPx())
            }
        }
    } else null
    FlowRow(
        modifier.fillMaxWidth().selectableGroup()
            .background(colors.surfaceVariant, ButtonShape).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        labels.forEachIndexed { index, label ->
            val active = index == selected
            val color = if (active) colors.onSurface else colors.onSurfaceVariant
            Row(
                Modifier.weight(weights?.get(index) ?: 1f).defaultMinSize(minHeight = 36.dp)
                    .then(
                        if (active) Modifier
                            .dropShadow(shape, Shadow(radius = 3.dp, color = Color(0x11000000), offset = DpOffset(0.dp, 2.dp)))
                            .dropShadow(shape, Shadow(radius = 7.dp, color = Color(0x09000000), offset = DpOffset(0.dp, 1.dp)))
                            .background(colors.surface, shape)
                        else Modifier,
                    )
                    .clip(shape)
                    .selectable(selected = active, role = Role.Button, onClick = { onSelect(index) })
                    .padding(horizontal = horizontalPadding, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                icons.getOrNull(index)?.takeIf { it.isNotBlank() }?.let { Glyph(it, size = 16.dp, tint = color) }
                Text(
                    label,
                    color = color,
                    style = labelStyle,
                    fontWeight = FontWeight(if (active) 610 else 510),
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
fun DetailsCard(title: String, icon: String, content: @Composable ColumnScope.() -> Unit) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val color = MaterialTheme.colorScheme.onSurface
    Panel {
        Row(
            Modifier.fillMaxWidth().defaultMinSize(minHeight = 32.dp)
                .semantics { stateDescription = if (expanded) "Expanded" else "Collapsed" }
                .clickable(role = Role.Button) { expanded = !expanded },
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Glyph(icon, tint = color)
            Text(
                title,
                Modifier.weight(1f),
                style = MaterialTheme.typography.bodyMedium,
                fontSize = 15.36.sp,
                fontWeight = FontWeight(580),
                color = color,
            )
            Glyph("ChevronDown", Modifier.rotate(if (expanded) 180f else 0f), size = 17.dp, tint = color)
        }
        if (expanded) {
            Spacer(Modifier.height(17.dp))
            Column(verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
        }
    }
}

@Composable
fun MetricCard(
    title: String,
    value: String,
    modifier: Modifier = Modifier,
    valueColor: Color = Color.Unspecified,
) {
    Panel(modifier, padding = if (compactPage()) 11.dp else 14.dp) {
        MetricLabel(title)
        Spacer(Modifier.height(8.dp))
        val width = LocalConfiguration.current.screenWidthDp.coerceAtMost(440)
        val size = (width * .0555f).coerceIn(18.88f, 24.16f)
        Text(
            value,
            style = MaterialTheme.typography.headlineSmall,
            fontSize = size.sp,
            lineHeight = (size * 1.25f).sp,
            letterSpacing = (-.045f * size).sp,
            color = if (valueColor == Color.Unspecified) MaterialTheme.colorScheme.onSurface else valueColor,
        )
    }
}

@Composable
fun CategoryDropdown(
    label: String,
    selected: String,
    categories: List<String>,
    onSelected: (String) -> Unit,
    modifier: Modifier = Modifier,
) = OptionDropdown(label, selected, categories, { it }, onSelected, modifier)

@Composable
fun <T> OptionDropdown(
    label: String,
    selected: String,
    options: List<T>,
    labelFor: (T) -> String,
    onSelected: (T) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    var expanded by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(11.dp)
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        if (label.isNotBlank()) {
            Text(
                label,
                color = colors.onSurface,
                style = MaterialTheme.typography.bodyMedium,
                fontSize = 13.68.sp,
                fontWeight = FontWeight(540),
            )
        }
        Box {
            Row(
                Modifier.fillMaxWidth().defaultMinSize(minHeight = 46.dp).alpha(if (enabled) 1f else .5f)
                    .dropShadow(shape, Shadow(radius = 2.dp, color = Color(0x04000000), offset = DpOffset(0.dp, 1.dp)))
                    .clip(shape)
                    .background(colors.surface)
                    .border(1.dp, colors.outline, shape)
                    .clickable(enabled = enabled, role = Role.Button) { expanded = true }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    selected.ifBlank { "Select" },
                    Modifier.weight(1f),
                    color = colors.onSurface,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight(430),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Glyph("ChevronDown", size = 14.dp, tint = colors.onSurface)
            }
            DropdownMenu(expanded = enabled && expanded, onDismissRequest = { expanded = false }) {
                options.forEach { option ->
                    DropdownMenuItem(
                        text = { Text(labelFor(option)) },
                        onClick = {
                            expanded = false
                            onSelected(option)
                        },
                    )
                }
            }
        }
    }
}

@Composable
fun ReportScopeDropdown(scope: ReportScope, onSelected: (ReportScope?) -> Unit) {
    val scopes = listOf(ReportScope.All, ReportScope.Home, ReportScope.Travel, null)
    val labels = listOf("All activity", "Home", "Travel", "Use shared default")
    Picker(
        selected = labels[scopes.indexOf(scope)],
        options = labels,
        onSelect = { onSelected(scopes[it]) },
        modifier = Modifier.semantics { contentDescription = "Activity scope" },
        icon = "Layers",
    )
}
