# Watchlist: add a symbol

## What this screen does

The user adds an asset to their watchlist by searching for it and saving it. They get here from the add button on the Watchlist screen. The add dialog opens over the Watchlist screen. After a successful save the watchlist shows the new asset.

## Flow

1. On the Watchlist screen, the user sees the add button when allowed. [ACT-01]
2. The user selects the add button, and the add page opens over the Watchlist screen. [ACT-02]
3. The add dialog opens. [ACT-04]
4. The user searches in Name, symbol or ISIN and picks an asset. [ACT-05, ACT-06]
5. The user selects Save, and the dialog closes with the chosen asset. [ACT-08]
6. The chosen asset is sent to be added to the watchlist. [ACT-09]
7. The watchlist reloads, and the user is back on the Watchlist screen. [ACT-10]

**3a. The user lacks the permission or the scope to add items.** The user returns to the Watchlist screen, and no dialog opens. [ACT-03, Q-01] The flow ends.

**4a. The user leaves the page with the browser navigation.** The dialog closes. [ACT-14] The flow ends.

**5a. The user selects Cancel or Close.** The dialog closes, nothing is added, and the user returns to the Watchlist screen. [ACT-12, ACT-13] The flow ends.

**5b. The user presses Enter.** The dialog submits only when the form reports itself valid. [ACT-07, Q-03] Continues at step 6.

**6a. Adding the asset fails.** A message says the asset could not be added. The user returns to the Watchlist screen, and the list is not reloaded. [ACT-11, Q-02] The flow ends.

## Which fields apply

| Field                | Cell     | Source                                                                  |
| -------------------- | -------- | ----------------------------------------------------------------------- |
| Name, symbol or ISIN | required | [searchSymbol][dialogHtml] [createWatchlistItemForm][dialog] |

Legend: required means shown, and the form can't be saved while it's empty.

## Rules

| ID     | Rule                                                                                                  | Source |
| ------ | ----------------------------------------------------------------------------------------------------- | ------ |
| ACT-01 | The add button shows only to users with both the create permission and the create scope.              | [GfHomeWatchlistComponent.constructor][watchlist] |
| ACT-02 | Selecting the add button opens the add page on top of the Watchlist screen.                           | [routes][routes] |
| ACT-03 | A user without the permission or the scope is sent back to the Watchlist screen.                      | [ngOnInit][host] [navigateBack][host] |
| ACT-04 | The dialog is full screen width on mobile and a fixed width on other devices.                         | [openDialog][host] |
| ACT-05 | The Name, symbol or ISIN field must be filled.                                                        | [createWatchlistItemForm][dialog] |
| ACT-06 | The form is complete only when the chosen asset has both a data source and a symbol.                  | [validator][dialog] |
| ACT-07 | Pressing Enter submits the form only when the form is valid.                                          | [onSubmit][dialogHtml] |
| ACT-08 | Saving closes the dialog and hands back the data source and symbol of the chosen asset.               | [onSubmit][dialogHtml] [onSubmit][dialog] |
| ACT-09 | After the dialog closes with an asset, the app sends a request to add it.                             | [openDialog][host] |
| ACT-10 | After a successful add, the watchlist reloads and the user returns to the Watchlist screen.           | [openDialog][host] [GfHomeWatchlistComponent.constructor][watchlist] |
| ACT-11 | After a failed add, a message shows for 3 seconds and the user returns to the Watchlist screen.       | [openDialog][host] |
| ACT-12 | Closing the dialog without an asset adds nothing and returns the user to the Watchlist screen.        | [onCancel][dialog] [openDialog][host] |
| ACT-13 | The left button reads Cancel once the form has been edited, and Close before that.                    | [onCancel][dialogHtml] |
| ACT-14 | Leaving the page closes the dialog if it is still open.                                               | [ngOnDestroy][host] |

## Behaviour to confirm

| ID   | Behaviour                                                                                                    | Source |
| ---- | ------------------------------------------------------------------------------------------------------------ | ------ |
| Q-01 | A user without permission is sent back to the Watchlist screen with no message. Confirm this is intended.    | [ngOnInit][host] |
| Q-02 | Resolved: A failed add shows a message for 3 seconds and sends the user back to the list.                    | [openDialog][host] |
| Q-03 | The form check returns a result object when complete as well as when incomplete. Confirm that Enter submits. | [onSubmit][dialogHtml] [validator][dialog] |

## Not covered here

- How the symbol search finds assets.
- How the watchlist list itself is shown and how items are deleted.
- How the server checks and stores the added item.

[watchlist]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[routes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialogHtml]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
