@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)

package com.peterle95.financetracker.ui.components

import android.text.InputType
import android.view.WindowManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DisplayMode
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

private val fieldShape = RoundedCornerShape(11.dp)
private val expandedFieldShape = RoundedCornerShape(14.dp)
private val displayDate = DateTimeFormatter.ofPattern("MM/dd/uuuu", Locale.US)
private val signedDecimalInput = PlatformTextInputInterceptor { request, session ->
    session.startInputMethod { editorInfo ->
        request.createInputConnection(editorInfo).also {
            editorInfo.inputType = editorInfo.inputType or InputType.TYPE_NUMBER_FLAG_SIGNED
        }
    }
}

@Composable
private fun FieldLabel(label: String) {
    if (label.isNotBlank()) {
        Text(
            label,
            modifier = Modifier.clearAndSetSemantics {},
            style = MaterialTheme.typography.bodyMedium.copy(
                fontSize = 13.68.sp,
                lineHeight = 19.2.sp,
                fontWeight = FontWeight(540),
            ),
        )
    }
}

@Composable
private fun Modifier.fieldFrame(focused: Boolean = false): Modifier {
    val colors = MaterialTheme.colorScheme
    return this
        .clip(fieldShape)
        .background(colors.surface)
        .border(
            width = if (focused) 2.dp else 1.dp,
            color = if (focused) Color(0xFFEA7600) else colors.outline,
            shape = fieldShape,
        )
}

@Composable
fun FinanceField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    keyboardType: KeyboardType = KeyboardType.Text,
    enabled: Boolean = true,
    singleLine: Boolean = true,
) {
    val colors = MaterialTheme.colorScheme
    val style = MaterialTheme.typography.bodyLarge.copy(
        lineHeight = 22.4.sp,
        fontWeight = FontWeight(430),
    )
    val focusManager = LocalFocusManager.current
    var focused by remember { mutableStateOf(false) }
    val fieldName = label.ifBlank { placeholder }
    val field: @Composable () -> Unit = {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
            FieldLabel(label)
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                modifier = Modifier
                    .fillMaxWidth()
                    .onFocusChanged { focused = it.isFocused }
                    .semantics { if (fieldName.isNotBlank()) contentDescription = fieldName },
                enabled = enabled,
                textStyle = style.copy(color = colors.onSurface),
                singleLine = singleLine,
                cursorBrush = SolidColor(colors.primary),
                keyboardOptions = KeyboardOptions(
                    keyboardType = keyboardType,
                    imeAction = if (singleLine) ImeAction.Done else ImeAction.Default,
                ),
                keyboardActions = KeyboardActions(onDone = { focusManager.clearFocus() }),
                decorationBox = { inner ->
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = if (singleLine) 46.dp else 67.dp)
                            .alpha(if (enabled) 1f else .5f)
                            .fieldFrame(focused)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart,
                    ) {
                        if (value.isEmpty() && placeholder.isNotEmpty()) {
                            Text(
                                placeholder,
                                modifier = Modifier.clearAndSetSemantics {},
                                color = colors.onSurfaceVariant,
                                style = style,
                            )
                        }
                        inner()
                    }
                },
            )
        }
    }
    if (keyboardType == KeyboardType.Decimal) {
        InterceptPlatformTextInput(signedDecimalInput, field)
    } else {
        field()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    var typeDate by rememberSaveable { mutableStateOf<Boolean?>(null) }
    val focusManager = LocalFocusManager.current
    val date = remember(value) { runCatching { LocalDate.parse(value) }.getOrNull() }
    val display = date?.format(displayDate) ?: value.ifBlank { "mm/dd/yyyy" }
    val colors = MaterialTheme.colorScheme
    val editLabel = label.ifBlank { "Date" }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        FieldLabel(label)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .alpha(if (enabled) 1f else .5f)
                .fieldFrame(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 46.dp)
                    .clickable(enabled = enabled, role = Role.Button, onClickLabel = "Type date") {
                        focusManager.clearFocus()
                        typeDate = true
                    }
                    .semantics { contentDescription = "$editLabel, $display" }
                    .padding(horizontal = 13.dp, vertical = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(
                    display,
                    modifier = Modifier.clearAndSetSemantics {},
                    color = colors.onSurface,
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight(430)),
                )
            }
            Box(
                modifier = Modifier
                    .size(44.dp, 46.dp)
                    .clickable(enabled = enabled, role = Role.Button) {
                        focusManager.clearFocus()
                        typeDate = false
                    }
                    .semantics { contentDescription = "Choose ${editLabel.lowercase(Locale.ROOT)}" },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Outlined.CalendarToday,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = colors.onSurface,
                )
            }
        }
    }
    val showInput = typeDate
    if (enabled && showInput != null) {
        val pickerDate = date?.takeIf { it.year in 1..9999 }
        val selectedMillis = pickerDate?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli()
        val state = rememberDatePickerState(
            initialSelectedDateMillis = selectedMillis,
            initialDisplayMode = if (showInput) DisplayMode.Input else DisplayMode.Picker,
            yearRange = minOf(1900, pickerDate?.year ?: 1900)..maxOf(2100, pickerDate?.year ?: 2100),
        )
        val pickerColors = DatePickerDefaults.colors(containerColor = colors.surface)
        DatePickerDialog(
            onDismissRequest = { typeDate = null },
            colors = pickerColors,
            confirmButton = {
                TextButton(
                    onClick = {
                        state.selectedDateMillis?.let {
                            onValueChange(Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString())
                        }
                        typeDate = null
                    },
                    enabled = state.selectedDateMillis != null,
                ) { Text("OK") }
            },
            dismissButton = {
                if (value.isNotEmpty()) {
                    TextButton(onClick = {
                        onValueChange("")
                        typeDate = null
                    }) { Text("Clear") }
                }
                TextButton(onClick = { typeDate = null }) { Text("Cancel") }
            },
        ) {
            DatePicker(state = state, colors = pickerColors)
        }
    }
}

@Composable
fun ToggleRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    note: String = "",
    enabled: Boolean = true,
) {
    val colors = MaterialTheme.colorScheme
    val offTrack = if (colors.surface.luminance() < .5f) Color(0xFF515151) else Color(0xFFCDCDCD)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 46.dp)
            .alpha(if (enabled) 1f else .5f)
            .toggleable(checked, enabled = enabled, role = Role.Switch, onValueChange = onCheckedChange),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                label,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight(520)),
            )
            if (note.isNotBlank()) {
                Text(
                    note,
                    color = colors.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall.copy(
                        lineHeight = 19.5.sp,
                        fontWeight = FontWeight(430),
                    ),
                )
            }
        }
        Box(
            modifier = Modifier
                .size(43.dp, 26.dp)
                .clip(CircleShape)
                .then(
                    if (checked) Modifier.background(
                        Brush.verticalGradient(listOf(Color(0xFFFF9B0B), Color(0xFFFF7100))),
                    ) else Modifier.background(offTrack),
                )
                .padding(3.dp),
            contentAlignment = if (checked) Alignment.CenterEnd else Alignment.CenterStart,
        ) {
            Box(Modifier.size(20.dp).shadow(1.dp, CircleShape).background(Color.White, CircleShape))
        }
    }
}

@Composable
fun Picker(
    selected: String,
    options: List<String>,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    icon: String? = null,
) {
    var expanded by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val horizontalPad = if (pagePad() == 12.dp) 8.dp else 11.dp
    Box(modifier) {
        Row(
            modifier = Modifier
                .heightIn(min = 44.dp)
                .shadow(2.dp, expandedFieldShape, spotColor = Color(0x66000000))
                .clip(expandedFieldShape)
                .background(colors.surface)
                .border(1.dp, colors.outlineVariant, expandedFieldShape)
                .clickable(enabled = options.isNotEmpty(), role = Role.Button) { expanded = true }
                .padding(horizontal = horizontalPad, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) Glyph(icon, size = 17.dp, tint = colors.onSurface)
            Text(
                selected,
                modifier = Modifier.weight(1f, fill = false),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(510)),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Glyph("ChevronDown", size = 14.dp, tint = colors.onSurface)
        }
        DropdownMenu(
            expanded = expanded && options.isNotEmpty(),
            onDismissRequest = { expanded = false },
            containerColor = colors.surface,
        ) {
            options.forEachIndexed { index, option ->
                val matches = option == selected
                DropdownMenuItem(
                    modifier = Modifier.semantics { this.selected = matches },
                    text = { Text(option) },
                    onClick = {
                        expanded = false
                        onSelect(index)
                    },
                )
            }
        }
    }
}

@Composable
fun FinanceDialog(
    title: String,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(20.dp)
    Dialog(onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            window?.setDimAmount(.33f)
            window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
        BoxWithConstraints(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                modifier = Modifier.widthIn(max = 408.dp).fillMaxWidth().heightIn(max = maxHeight * .88f),
                shape = shape,
                color = colors.surface,
                border = BorderStroke(1.dp, colors.outlineVariant),
                shadowElevation = 12.dp,
            ) {
                Column(
                    modifier = Modifier
                        .verticalScroll(rememberScrollState())
                        .padding(start = 19.dp, top = 10.dp, end = 19.dp, bottom = 19.dp),
                    verticalArrangement = Arrangement.spacedBy(pageGap()),
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            title,
                            modifier = Modifier.weight(1f).semantics { heading() },
                            style = MaterialTheme.typography.titleLarge.copy(fontSize = 19.sp, lineHeight = 25.sp),
                        )
                        GlyphButton("X", "Close", onDismiss)
                    }
                    content()
                }
            }
        }
    }
}

@Composable
fun DialogActions(
    confirmText: String,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
    enabled: Boolean = true,
) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        ActionButton("Cancel", onDismiss, Modifier.weight(1f))
        ActionButton(
            confirmText,
            onConfirm,
            Modifier.weight(1f),
            icon = "Check",
            primary = true,
            enabled = enabled,
        )
    }
}
