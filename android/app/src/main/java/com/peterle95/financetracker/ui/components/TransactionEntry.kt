package com.peterle95.financetracker.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.peterle95.financetracker.domain.FinanceTransaction
import com.peterle95.financetracker.domain.TransactionType
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val categoryIcons = mapOf(
    "groceries" to "ShoppingCart",
    "dining" to "Utensils",
    "transport" to "TrainFront",
    "shopping" to "ShoppingBag",
    "travel" to "Plane",
    "salary" to "Briefcase",
    "freelance" to "Briefcase",
    "refund" to "Coins",
    "other" to "CircleDollarSign",
)

internal fun transactionDateLabel(date: String, pattern: String = "MMM d"): String =
    runCatching { LocalDate.parse(date).format(DateTimeFormatter.ofPattern(pattern, Locale.US)) }
        .getOrDefault(date)

@Composable
fun TransactionEntry(transaction: FinanceTransaction, onClick: () -> Unit) =
    TransactionEntry(transaction, transaction.category, onClick)

@Composable
internal fun TransactionEntry(transaction: FinanceTransaction, categoryLabel: String, onClick: () -> Unit) {
    val narrow = pagePad() < 16.dp
    val income = transaction.type == TransactionType.Income
    val style = MaterialTheme.typography.bodyMedium.copy(
        fontSize = if (narrow) 13.7.sp else 14.5.sp,
        letterSpacing = (-0.2).sp,
    )
    val bookedDate = transactionDateLabel(transaction.date)
    val spendingDate = transaction.behaviorDate?.takeIf { it.isNotBlank() }?.let {
        " · Spent ${transactionDateLabel(it)}"
    }.orEmpty()
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp).clickable(onClick = onClick).padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(if (narrow) 7.dp else 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconTile(categoryIcons[transaction.category.lowercase()] ?: "Coins")
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(transaction.description.ifBlank { categoryLabel }, style = style, fontWeight = FontWeight.Medium)
            Text(
                "$categoryLabel · $bookedDate$spendingDate",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.4.sp),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(
            (if (income) "+" else "−") + money(transaction.amount),
            style = style,
            fontWeight = FontWeight.SemiBold,
            color = if (income) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
        )
    }
}
