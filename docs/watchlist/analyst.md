# Watchlist: add a symbol

## What this screen does

The user adds an asset to their watchlist from a dialog called Add asset to watchlist. The dialog opens on top of the Watchlist page. The user reaches it with the add button on that page.

## Flow

1. The user opens the Watchlist page and sees the add button when allowed. [ACT-01]
2. The user opens the Add to Watchlist page, which shows the dialog. [ACT-02, ACT-14]
3. The user types into the Name, symbol or ISIN field. [ACT-04, ACT-05]
4. The user picks an asset from the results. [ACT-06]
5. The user presses Save. [ACT-09]
6. The app sends the asset to the server. [ACT-11]
7. The dialog closes and the Watchlist page reloads its list. [ACT-12]

**2a. The user lacks the permission or scope to add items.**
The app skips the dialog and shows the Watchlist page. [ACT-03]
The flow ends.

**3a. The user presses Cancel or Close.**
The dialog closes without a value and the Watchlist page shows. [ACT-08, ACT-10]
The flow ends.

**3b. The user leaves the page with the browser navigation.**
The dialog closes with the page. [ACT-15]
The flow ends.

**5a. The user presses Enter instead of Save.**
The form saves only when it counts as valid. [ACT-07]
Continues at step 6.

**6a. The server request fails.**
The user returns to the Watchlist page without a message, and the list doesn't reload. [ACT-13]
The flow ends.

## Which fields apply

| Field                | Cell     | Source                                                    |
| -------------------- | -------- | --------------------------------------------------------- |
| Name, symbol or ISIN | required | [searchSymbol][dlgtpl] [createWatchlistItemForm][dlg] |

Legend:

| Cell         | Meaning                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| required     | Shown, and the form can't be saved while it's empty.                                                               |
| entered      | Shown, optional, starts empty.                                                                                     |
| preset N     | Shown with N filled in, the user can change it.                                                                    |
| forced N     | Always N. The user can't change it, because it's hidden or locked.                                                 |
| from account | Set from the selected account's currency, else the user's base currency. A footnote says whether the user sees it. |
| not used     | Hidden, and its value isn't saved.                                                                                 |

## Rules

| ID     | Rule                                                                                  | Source |
| ------ | ------------------------------------------------------------------------------------- | ------ |
| ACT-01 | The add button shows only with the create permission and the create scope.            | [GfHomeWatchlistComponent.constructor][list] |
| ACT-02 | The Add to Watchlist page sits under the Watchlist page and shows the dialog.         | [routes][pageroutes] |
| ACT-03 | Without the permission or scope, the user goes back to the Watchlist page.            | [ngOnInit][host] [navigateBack][host] |
| ACT-04 | The dialog has one search field, labelled Name, symbol or ISIN.                       | [searchSymbol][dlgtpl] |
| ACT-05 | The search field can't be empty.                                                      | [createWatchlistItemForm][dlg] |
| ACT-06 | The form counts as incomplete until the chosen asset has a data source and a symbol. | [validator][dlg] |
| ACT-07 | Pressing Enter in the form saves only when the form is valid.                         | [onSubmit][dlgtpl] |
| ACT-08 | Cancel or Close closes the dialog without a value.                                    | [onCancel][dlg] |
| ACT-09 | Save closes the dialog and hands over the chosen data source and symbol.              | [onSubmit][dlg] |
| ACT-10 | A dialog closed without a data source and symbol saves nothing and goes back.         | [openDialog][host] |
| ACT-11 | A chosen asset is posted to the watchlist endpoint of the server.                     | [openDialog][host] [DataService.postWatchlistItem][dataservice] |
| ACT-12 | After a successful save, the Watchlist page reloads its list and shows again.         | [openDialog][host] [HomeWatchlistService.triggerRefresh][svc] [GfHomeWatchlistComponent.constructor][list] |
| ACT-13 | After a failed save, the user goes back and sees no message.                          | [openDialog][host] |
| ACT-14 | The dialog is full width on mobile devices and a fixed width elsewhere.               | [openDialog][host] |
| ACT-15 | The dialog closes when the user leaves the page.                                      | [ngOnDestroy][host] |

## Behaviour to confirm

| ID   | Behaviour                                                                                                                                         | Source |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Q-01 | Enter saves only for a valid form. The form check returns an error object even when complete, so Enter may never save. Confirm Enter should save. | [onSubmit][dlgtpl] [validator][dlg] |
| Q-02 | A failed save returns the user to the list with no message. Confirm whether the user should be told.                                              | [openDialog][host] |

## Not covered here

- How the search field finds and ranks assets.
- Checks the server runs on the posted asset.
- Showing, sorting and deleting watchlist items.

[list]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[pageroutes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[dlgtpl]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[dlg]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dataservice]: ../../libs/ui/src/lib/services/data.service.ts
[svc]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
