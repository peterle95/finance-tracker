package com.peterle95.financetracker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.R

private val Orange = Color(0xFFFF8300)
private val LightInk = Color(0xFF131313)
private val DarkInk = Color(0xFFFAFAFA)
private val DarkPaper = Color(0xFF1C1C1D)
private val LightChip = Color(0xFFF6F6F6)
private val DarkChip = Color(0xFF282829)
private val LightText = Color(0xFF484848)
private val DarkText = Color(0xFFD5D5D5)
private val LightActive = Color(0xFFEFEFEF)
private val DarkActive = Color(0xFF303031)
private val LightGreen = Color(0xFF038347)
private val DarkGreen = Color(0xFF6FE6A2)
private val LightRed = Color(0xFFCF3438)
private val DarkRed = Color(0xFFFF9292)

private val LightColors = lightColorScheme(
    primary = Orange,
    onPrimary = Color.White,
    inversePrimary = Orange,
    primaryContainer = LightActive,
    onPrimaryContainer = LightInk,
    secondary = LightText,
    onSecondary = Color.White,
    secondaryContainer = LightActive,
    onSecondaryContainer = LightInk,
    tertiary = LightGreen,
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFEDFCF2),
    onTertiaryContainer = LightGreen,
    background = Color.White,
    onBackground = LightInk,
    surface = Color.White,
    onSurface = LightInk,
    surfaceVariant = LightChip,
    onSurfaceVariant = Color(0xFF6B6B6B),
    surfaceTint = Color.White,
    inverseSurface = LightInk,
    inverseOnSurface = Color.White,
    error = LightRed,
    onError = Color.White,
    errorContainer = Color(0xFFFFF1F1),
    onErrorContainer = LightRed,
    outline = Color(0xFFDBDBDB),
    outlineVariant = Color(0xFFE6E6E6),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFF9F9F9),
    surfaceContainer = LightChip,
    surfaceContainerHigh = LightActive,
    surfaceContainerHighest = LightActive,
)

private val DarkColors = darkColorScheme(
    primary = Orange,
    onPrimary = Color.White,
    inversePrimary = Orange,
    primaryContainer = DarkActive,
    onPrimaryContainer = DarkInk,
    secondary = DarkText,
    onSecondary = DarkPaper,
    secondaryContainer = DarkActive,
    onSecondaryContainer = DarkInk,
    tertiary = DarkGreen,
    onTertiary = DarkPaper,
    tertiaryContainer = Color(0xFF153426),
    onTertiaryContainer = DarkGreen,
    background = DarkPaper,
    onBackground = DarkInk,
    surface = DarkPaper,
    onSurface = DarkInk,
    surfaceVariant = DarkChip,
    onSurfaceVariant = Color(0xFFB6B6B6),
    surfaceTint = DarkPaper,
    inverseSurface = DarkInk,
    inverseOnSurface = DarkPaper,
    error = DarkRed,
    onError = DarkPaper,
    errorContainer = Color(0xFF402326),
    onErrorContainer = DarkRed,
    outline = Color(0xFF48484A),
    outlineVariant = Color(0xFF373738),
    surfaceContainerLowest = Color(0xFF141414),
    surfaceContainerLow = DarkPaper,
    surfaceContainer = DarkChip,
    surfaceContainerHigh = DarkActive,
    surfaceContainerHighest = DarkActive,
)

@OptIn(ExperimentalTextApi::class)
private val DmSans = FontFamily(
    listOf(400, 430, 500, 510, 515, 520, 540, 550, 560, 570, 580, 590, 600, 610, 620, 630, 660, 680, 700).map {
        Font(
            resId = R.font.dm_sans,
            weight = FontWeight(it),
            variationSettings = FontVariation.Settings(FontVariation.weight(it)),
        )
    },
)

private fun textStyle(size: Float, weight: Int, leading: Float, tracking: Float = 0f) = TextStyle(
    fontFamily = DmSans,
    fontWeight = FontWeight(weight),
    fontSize = size.sp,
    lineHeight = (size * leading).sp,
    letterSpacing = tracking.em,
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

private fun financeTypography(width: Int): Typography {
    val hero = (width * .081f).coerceIn(29.6f, 36f)
    val stat = (width * .0555f).coerceIn(18.88f, 24.16f)
    return Typography(
        displayLarge = textStyle(48f, 630, 1.2f, -.051f),
        displayMedium = textStyle(41f, 600, 1.2f, -.05f),
        displaySmall = textStyle(36f, 630, 1.2f, -.051f),
        headlineLarge = textStyle(hero, 630, 1.2f, -.051f),
        headlineMedium = textStyle(if (width < 380) 22.72f else 25.44f, 610, 1.2f, -.043f),
        headlineSmall = textStyle(stat, 610, 1.25f, -.045f),
        titleLarge = textStyle(17.04f, 610, 1.32f, -.023f),
        titleMedium = textStyle(15.44f, 610, 1.4f, -.023f),
        titleSmall = textStyle(14.72f, 610, 1.4f, -.023f),
        bodyLarge = textStyle(16f, 430, 1.4f),
        bodyMedium = textStyle(14.5f, 400, 1.4f),
        bodySmall = textStyle(13f, 430, 1.5f),
        labelLarge = textStyle(14.24f, 550, 1.26f),
        labelMedium = textStyle(13.3f, 510, 1.26f),
        labelSmall = textStyle(11.3f, 620, 1.4f, .06f),
    )
}

@Composable
fun FinanceTrackerTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val width = LocalConfiguration.current.screenWidthDp.coerceAtMost(440)
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        typography = remember(width) { financeTypography(width) },
        content = content,
    )
}
