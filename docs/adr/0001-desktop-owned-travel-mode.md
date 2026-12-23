# Keep recording mode desktop-owned and reporting scope independent

Finance Tracker Modern owns the shared Home / Travel recording mode. The switch lives in **Categories**; Android displays and follows the last synced mode without changing it. We chose one shared mode over per-device switches so the phone and desktop converge on the same category list without competing writes. Reporting scope is separate, so reading a Home report cannot change what the next phone entry records.

## What this means

- Both Expense and Income have separate Home and Travel category lists. Users choose categories manually. A name can exist in both lists without merging the categories. Existing categories and transactions start in Home; the Travel list starts empty. Desktop can create income categories without creating recurring budget income.
- Desktop Settings owns the shared defaults. **Home** is the initial recording default, used on first setup or explicit reset, not on every launch. **All** is the initial reporting default. Changing the current mode or a report filter does not change the defaults.
- Android can record and manage categories in its last synced mode while offline. A draft with a selected category keeps its scope after sync; the next entry uses the new mode. If the selected category is no longer available, ask for a replacement without clearing the draft.
- A mode switch never changes history. Users can move an individual transaction to the other scope on desktop by choosing a destination category; the transaction keeps its identity, amount, dates, and description.
- Reports, their exports, dashboard activity, and transaction history offer **Home / Travel / All**. All combines activity but distinguishes identically named categories. Home keeps existing expense limits. Reports that include recurring entries show them in Home and All, not Travel. Net Worth, account balances, savings goals, and recurring budget setup remain overall. There are no individual trips.

## Compatibility

The [current shared data contract](../../shared/finance_data_schema.md#categories-and-transaction-file-identity) requires names to be unique within each transaction type and keys budget limits by name. Before rollout, define stable scoped category identity and verify that older clients cannot mix scopes or strip shared settings when they read and write the same directory.

This decision fixes the behavior, not the layout. The [three prototypes](../prototypes/travel-mode.html) are for choosing the desktop and phone layouts before implementing the feature.
