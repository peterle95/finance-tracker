# Finance Tracker

Personal finance tracker with Electron/React and Android/Jetpack Compose clients. Both use the split JSON directory contract in [`shared/finance_data_schema.md`](shared/finance_data_schema.md).

## Modern desktop

From the repository root, install the desktop dependencies and start development:

```bash
npm --prefix modern-desktop install
npm run dev
```

Run `npm run build` from the same directory to build the app. On Windows it prints the full path to the executable.

Choose the shared finance data **directory** on first launch. The app remembers it. See [`modern-desktop/README.md`](modern-desktop/README.md) for checks and packaging.

## Android

Open `android/` in Android Studio, let Gradle sync, and run the `app` configuration. In Settings choose **Connect synced directory**, then select the Syncthing folder with Android's directory picker. The app persists tree access and reloads on startup and resume.

Command-line verification from `android/`:

```powershell
.\gradlew.bat test assembleDebug
```

## Syncthing setup

1. Create a folder such as `FinanceTrackerData` and enable file versioning.
2. Put the complete split set directly in it: `categories.json`, five other static JSON files, and every registered expense/income transaction file.
3. Select the same folder in modern desktop and Android.
4. Let Syncthing finish before editing on another device. Resolve reported conflict or orphan files manually.

Do not sync only the legacy `finance_data.json`. If that is the only data present, selecting its directory triggers one-time migration; the legacy file remains unchanged as recovery input.

## Travel mode

Upgrade both clients before creating Travel categories. Use **Categories** on desktop to switch between Home and Travel. Android follows the mode after sync and reload. The **Home / Travel / All** filter in activity views is independent of the recording mode.

BNPL expenses use the first day of the next month as `date` and the real spend date as `behavior_date`. Normal month filters use `date`.
