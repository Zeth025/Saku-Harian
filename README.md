# Saku Harian

Saku Harian is an Indonesian-language Android app for tracking income and expenses, setting a daily spending allowance, and planning bills and savings. Transactions are saved on the device when you tap Save. The app works offline and does not require an account, cloud storage, or a connection to a bank or e-wallet.

**Version 1.3.0** · Android 8.0 or later · [Download the official APK](https://github.com/Zeth025/Saku-Harian/releases/latest)

<img src="docs/images/saku-harian-ink.png" alt="INK dashboard showing today's remaining allowance" width="270"> <img src="docs/images/saku-harian-moss.png" alt="MOSS dashboard with a sun bear mascot" width="270"> <img src="docs/images/saku-harian-pixel.png" alt="PIXEL transactions screen with a receipt robot illustration" width="270">

## What's new in 1.3.0

- **Interactive illustrations across all menus:** printed stamps in INK, a sun bear and woodland scenes in MOSS, and collectible-style objects in PIXEL. Tap to play a short animation and sound. Sound can be turned off, and animations respect the device's reduced-motion preference.
- **A clearer dashboard:** today's remaining allowance appears first, with the balance visible below it. Chart controls are grouped in one panel.
- **Favorite transactions:** save a name, amount, and category, then record the transaction with one tap. You can undo the entry, and favorites are included in JSON backups.
- **Launch logo:** a brief opening animation plays without delaying access to your records.

## Features

- **Track transactions:** record income and expenses, choose built-in or custom categories, enter amounts with a rupiah-formatted keypad, and undo deletions.
- **Set a budget:** the base daily allowance is the monthly budget divided by the number of calendar days in that month. Spending today reduces today's allowance.
- **Plan ahead:** manage bill schedules and track savings goals.
- **Review spending:** browse monthly charts and open the transactions behind spending insights.
- **Manage your data:** import and export CSV files, create and restore JSON backups, and switch between INK, MOSS, and PIXEL.

## Local storage and recovery

- **Data stays on your device.** Use **Setelan → Cadangkan JSON** (Settings → Back up JSON) to keep a copy before changing phones or uninstalling. Use **Pulihkan JSON** (Restore JSON) to restore it. There is no automatic cloud sync.
- **Unreadable data is protected.** If the app cannot read your records, it blocks ordinary writes so the original data is not overwritten. When accessible, the raw data can be exported for safekeeping. Restoring a valid JSON backup requires confirmation. A raw export cannot be imported directly.
- **QRIS scanning is unavailable.** Camera scanning, QR image uploads, and pasted QR codes are not supported in this version. The app does not request camera permission. Existing QRIS records remain stored, and matching through CSV imports is still supported.

## Update an existing installation

If you already use the official APK, back up your records as JSON, then go to **Setelan → Periksa pembaruan** (Settings → Check for updates). Install the update over your existing copy **without uninstalling**. A locally built debug APK uses a different signature and cannot replace the official APK.

## Build and test

Requirements: Node.js 20+, JDK 17, and Android SDK API 35.

```sh
cd web
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
cd ../android
bash gradlew :app:testDebugUnitTest :app:assembleDebug
```

`web/src/` contains the interface and application logic. The web build generates `android/app/src/main/assets/index.html`, which the Android WebView loads. Browser tests mock the Android bridge and do not replace installation tests on a physical device. See [third-party components](docs/THIRD_PARTY.md) for licensing information and [GitHub Releases](https://github.com/Zeth025/Saku-Harian/releases) for older versions.

## Contributor

- [**Zeth025**](https://github.com/Zeth025) — project owner and contributor. [View the commit history on `main`.](https://github.com/Zeth025/Saku-Harian/commits/main/)
