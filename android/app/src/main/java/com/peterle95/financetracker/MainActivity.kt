package com.peterle95.financetracker

import android.graphics.Color
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewmodel.compose.viewModel
import com.peterle95.financetracker.ui.FinanceApp
import com.peterle95.financetracker.ui.FinanceViewModel
import com.peterle95.financetracker.ui.theme.FinanceTrackerTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val appearance = getSharedPreferences("appearance", MODE_PRIVATE)
        setContent {
            var themeOverride by remember {
                mutableStateOf(appearance.takeIf { it.contains("dark_theme") }?.getBoolean("dark_theme", false))
            }
            val darkTheme = themeOverride ?: isSystemInDarkTheme()
            SideEffect {
                val bars = if (darkTheme) {
                    SystemBarStyle.dark(Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                }
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
            }
            FinanceTrackerTheme(darkTheme = darkTheme) {
                val viewModel: FinanceViewModel = viewModel()
                FinanceApp(
                    viewModel = viewModel,
                    darkTheme = darkTheme,
                    onThemeChange = {
                        themeOverride = it
                        appearance.edit().putBoolean("dark_theme", it).apply()
                    },
                )
            }
        }
    }
}
