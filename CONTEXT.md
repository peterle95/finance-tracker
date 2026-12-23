# Finance Tracker Context

This context covers recording personal finance transactions.

## Language

**Booking date**:
The date stored for a transaction and used by month-based finance calculations.
_Avoid_: Transaction date when referring to the original spending date of a BNPL expense

**Behavior date**:
The original spending date retained for a BNPL expense whose booking date is in the following month.
_Avoid_: Spend date when the distinction from booking date matters

**Net Worth snapshot**:
A dated record of account balances and total net worth.

**Net Worth history period**:
The number of most-recent available snapshots shown in the net worth history.

**Net Worth breakdown**:
A historical visualization of the asset balances making up net worth.

**Recording mode**:
The shared Home or Travel setting that determines which categories are available when recording a transaction. It is changed on desktop and followed on the phone; the user still chooses the category.

**Default recording mode**:
The recording mode used on first setup or after an explicit reset, not the current mode.

**Category scope**:
The Home or Travel list a category belongs to. Two categories with the same name in different scopes are distinct.

**Transaction scope**:
The saved Home or Travel classification of a transaction. Switching recording mode does not change it; a manual correction can.

**Reporting scope**:
The choice to view Home activity, Travel activity, or All activity together, independent of recording mode. Travel is one scope, not a set of individual trips.

**Default reporting scope**:
The starting reporting scope. Changing the view does not change the default or the recording mode.

**Income category**:
A label for classifying recorded income, separate from a recurring income source in the budget.
