package com.peterle95.financetracker.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.peterle95.financetracker.R

@Composable
fun BrandMark(modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(R.drawable.brand_mark),
        contentDescription = null,
        modifier = modifier,
    )
}

@Composable
fun Glyph(
    name: String,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
    tint: Color = LocalContentColor.current,
) {
    Icon(
        painter = painterResource(glyphResource(name)),
        contentDescription = null,
        modifier = modifier.size(size),
        tint = tint,
    )
}

@Composable
fun GlyphButton(
    name: String,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    IconButton(onClick = onClick, modifier = modifier.size(44.dp)) {
        Icon(
            painter = painterResource(glyphResource(name)),
            contentDescription = description,
            modifier = Modifier.size(20.dp),
            tint = MaterialTheme.colorScheme.secondary,
        )
    }
}

@Composable
fun IconTile(name: String) {
    val size = if (LocalConfiguration.current.screenWidthDp < 380) 34.dp else 40.dp
    Box(
        modifier = Modifier.size(size)
            .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(12.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Glyph(name, tint = MaterialTheme.colorScheme.onSurface)
    }
}

private fun glyphResource(name: String): Int = when (name) {
    "Archive" -> R.drawable.lucide_archive
    "ArrowDown" -> R.drawable.lucide_arrow_down
    "ArrowDownRight" -> R.drawable.lucide_arrow_down_right
    "ArrowUp" -> R.drawable.lucide_arrow_up
    "ArrowUpDown" -> R.drawable.lucide_arrow_up_down
    "ArrowUpRight" -> R.drawable.lucide_arrow_up_right
    "Briefcase" -> R.drawable.lucide_briefcase
    "CalendarDays" -> R.drawable.lucide_calendar_days
    "Camera" -> R.drawable.lucide_camera
    "ChartColumn" -> R.drawable.lucide_chart_column
    "ChartLine" -> R.drawable.lucide_chart_line
    "ChartPie" -> R.drawable.lucide_chart_pie
    "Check" -> R.drawable.lucide_check
    "ChevronDown" -> R.drawable.lucide_chevron_down
    "ChevronLeft" -> R.drawable.lucide_chevron_left
    "ChevronRight" -> R.drawable.lucide_chevron_right
    "CircleDollarSign" -> R.drawable.lucide_circle_dollar_sign
    "CircleHelp" -> R.drawable.lucide_circle_help
    "Clock3" -> R.drawable.lucide_clock_3
    "Download" -> R.drawable.lucide_download
    "FileCheck2" -> R.drawable.lucide_file_check_2
    "FileText" -> R.drawable.lucide_file_text
    "FileUp" -> R.drawable.lucide_file_up
    "Flag" -> R.drawable.lucide_flag
    "FolderOpen" -> R.drawable.lucide_folder_open
    "HandCoins" -> R.drawable.lucide_hand_coins
    "Info" -> R.drawable.lucide_info
    "Keyboard" -> R.drawable.lucide_keyboard
    "Laptop" -> R.drawable.lucide_laptop
    "Layers" -> R.drawable.lucide_layers
    "LayoutDashboard" -> R.drawable.lucide_layout_dashboard
    "Moon" -> R.drawable.lucide_moon
    "PanelLeft" -> R.drawable.lucide_panel_left
    "Pencil" -> R.drawable.lucide_pencil
    "PiggyBank" -> R.drawable.lucide_piggy_bank
    "Plane" -> R.drawable.lucide_plane
    "Plus" -> R.drawable.lucide_plus
    "ReceiptText" -> R.drawable.lucide_receipt_text
    "RefreshCw" -> R.drawable.lucide_refresh_cw
    "RotateCcw" -> R.drawable.lucide_rotate_ccw
    "Search" -> R.drawable.lucide_search
    "Settings" -> R.drawable.lucide_settings
    "Shield" -> R.drawable.lucide_shield
    "ShieldAlert" -> R.drawable.lucide_shield_alert
    "ShoppingBag" -> R.drawable.lucide_shopping_bag
    "ShoppingCart" -> R.drawable.lucide_shopping_cart
    "SlidersHorizontal" -> R.drawable.lucide_sliders_horizontal
    "Sparkles" -> R.drawable.lucide_sparkles
    "Sun" -> R.drawable.lucide_sun
    "Target" -> R.drawable.lucide_target
    "TrainFront" -> R.drawable.lucide_train_front
    "Trash2" -> R.drawable.lucide_trash_2
    "TrendingDown" -> R.drawable.lucide_trending_down
    "TrendingUp" -> R.drawable.lucide_trending_up
    "Upload" -> R.drawable.lucide_upload
    "Utensils" -> R.drawable.lucide_utensils
    "WalletCards" -> R.drawable.lucide_wallet_cards
    "X" -> R.drawable.lucide_x
    else -> R.drawable.lucide_coins
}
