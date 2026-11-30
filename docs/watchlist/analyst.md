# Add a symbol to the watchlist: analyst doc

## What this screen does

The user adds an asset to their watchlist from a dialog called Add asset to watchlist. They reach it with the add button on the Watchlist page. They can also open the address of the dialog directly. The dialog has one field, Name, symbol or ISIN.

## Flow

1. The user opens the Watchlist page. The page loads the list. [ACT-01]
2. The user selects the add button. The Add asset to watchlist dialog opens over the page. [ACT-02, ACT-03, ACT-13]
3. The user types in Name, symbol or ISIN and picks a suggestion. [ACT-05]
4. Save becomes enabled once the picked suggestion has a data source and a symbol. [ACT-06]
5. The user selects Save. The dialog closes and hands over the data source and symbol. [ACT-07]
6. The app sends the data source and symbol to add the item. [ACT-08]
7. On success the list reloads and the user is back on the Watchlist page. [ACT-09]

**2a. The user has no add button.** The button is shown only with the permission and the scope to create watchlist items. [ACT-03] The flow ends.

**2b. The user opens the add address directly without the permission or the scope.** No dialog opens. The user returns to the Watchlist page and sees no message. [ACT-04] Returns to step 1.

**5a. The user selects Cancel or Close.** The dialog closes and nothing is sent. [ACT-11] Returns to step 1.

**5b. The user closes the dialog in another way.** Nothing is sent and the user returns to the Watchlist page. [ACT-12] Returns to step 1.

**6a. The server rejects the request.** The user returns to the Watchlist page. The list is not reloaded and no message shows. [ACT-10] Returns to step 1.

## Which fields apply

| Field                 | Cell     | Source                                                                                  |
| --------------------- | -------- | --------------------------------------------------------------------------------------- |
| Name, symbol or ISIN¹ | required | [searchSymbol][dialog-html], [createWatchlistItemForm][dialog], [validator][dialog] |

¹ The field starts empty. It counts as filled only after the user picks a suggestion that has a data source and a symbol. Typed text alone leaves Save disabled.

Legend:

- required: shown, and the form can't be saved while it's empty.
- entered: shown, optional, starts empty.
- preset N: shown with N filled in, the user can change it.
- forced N: always N, the user can't change it.
- from account: set from the selected account's currency, else the user's base currency.
- not used: hidden, and its value isn't saved.

## Rules

| ID     | Rule                                                                                                      | Source                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ACT-01 | The Watchlist page loads the list when it opens. A failed load shows an empty list.                       | [ngOnInit][list], [loadWatchlistData][list]                             |
| ACT-02 | The add dialog has its own address under the Watchlist page and opens over the page.                      | [routes][routes], [internalRoutes][route-defs]                          |
| ACT-03 | The add button shows only when the user has the create permission and the create scope for the watchlist. | [hasPermissionToCreateWatchlistItem][list], [hasScope][scopes]          |
| ACT-04 | Without the create permission or without the create scope, the dialog doesn't open. The user returns.     | [ngOnInit][host], [navigateBack][host]                                  |
| ACT-05 | The user picks the symbol from search suggestions. What the search offers is decided outside this doc.    | [searchSymbol][dialog-html]                                             |
| ACT-06 | Save stays disabled until a suggestion with a data source and a symbol is picked.                         | [validator][dialog], [createWatchlistItemForm][dialog]                  |
| ACT-07 | Save closes the dialog and hands the data source and symbol to the page behind it.                        | [onSubmit][dialog]                                                      |
| ACT-08 | After the dialog closes with a data source and a symbol, the app sends only those two values.             | [openDialog][host], [postWatchlistItem][data]                           |
| ACT-09 | When the request succeeds, the list reloads and the user returns to the Watchlist page.                   | [openDialog][host], [triggerRefresh][service], [loadWatchlistData][list] |
| ACT-10 | When the request fails, the user returns to the Watchlist page. No message shows and the list stays.      | [openDialog][host]                                                      |
| ACT-11 | The close button reads Cancel once the field was changed, else Close. Both close without saving.         | [onCancel][dialog-html]                                                 |
| ACT-12 | A close without a data source and a symbol sends nothing and returns the user to the Watchlist page.      | [openDialog][host]                                                      |
| ACT-13 | The dialog is full screen width on mobile devices and a fixed width on other devices.                     | [openDialog][host]                                                      |

## Behaviour to confirm

| ID   | Behaviour                                                                                                                                                  | Source                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Q-01 | The user can add a symbol that is already on the list. The app sends the request without a check. Confirm what the server does.                            | [openDialog][host]                           |
| Q-02 | A rejected request and a missing permission both return the user to the Watchlist page without a message. Confirm that no message is wanted.               | [openDialog][host], [ngOnInit][host]         |
| Q-03 | The Enter key calls Save only when the form is valid. The form always carries an error object, so that call never runs. Confirm what Enter should do.      | [validator][dialog], [onSubmit][dialog-html] |

## Not covered here

- Which roles get the create permission, and how the server checks the request.
- What the server does with duplicates, unknown symbols or assets without a currency.
- How the symbol search finds and ranks suggestions.
- How the list shows items and how the user removes one.
- Granting the scope to a delegated access.

[data]: ../../libs/ui/src/lib/services/data.service.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[list]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[route-defs]: ../../libs/common/src/lib/routes/routes.ts
[routes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[scopes]: ../../libs/common/src/lib/scopes.ts
[service]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
