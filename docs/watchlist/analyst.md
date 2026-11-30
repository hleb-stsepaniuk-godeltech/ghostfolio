# Watchlist: analyst doc

## What this screen does

The Watchlist page lists the assets the user follows. The user adds an asset in the Add asset to watchlist dialog. They reach the dialog with the add button, or by opening the Add to Watchlist address directly.

## Flow

1. The user opens the Watchlist page and the list of assets loads. [ACT-01]
2. The user selects the add button. [ACT-02]
3. The Add asset to watchlist dialog opens. [ACT-05, ACT-06]
4. The user types in Name, symbol or ISIN and picks an asset. [ACT-07]
5. The user selects Save. [ACT-07, ACT-09]
6. The asset is sent to the server, the list reloads and the user is back on the Watchlist page. [ACT-09]

**1a. The list fails to load.** The list is empty. [ACT-01] Continues at step 2.

**2a. The user lacks the permission or scope to add.** The add button is not shown. [ACT-02] The flow ends.

**3a. The user opens the Add to Watchlist address without the permission or scope.** The dialog does not open and the user is sent to the Watchlist page. [ACT-05] The flow ends.

**4a. The user selects Cancel or Close.** The dialog closes without adding an asset and the user is back on the Watchlist page. [ACT-08] The flow ends.

**4b. The user leaves the route while the dialog is open.** The dialog closes. [ACT-12] The flow ends.

**5a. The server request fails.** The user is back on the Watchlist page and the list does not reload. [ACT-10] The flow ends.

## Which fields apply

| Field                 | Cell       | Source                                                        |
| --------------------- | ---------- | ------------------------------------------------------------- |
| Name, symbol or ISIN¹ | required   | [searchSymbol][dialog-html], [createWatchlistItemForm][dialog] |

¹ The form can't be saved until an asset with a data source and a symbol is picked.

Legend: required = shown, and the form can't be saved while it's empty.

## Rules

| ID     | Rule                                                                                                           | Source                                                                    |
| ------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ACT-01 | The Watchlist page loads the list from the server. When loading fails, the list is empty.                      | [loadWatchlistData][home]                                                 |
| ACT-02 | The add button is shown when the user has the create permission and the create scope.                          | [hasPermissionToCreateWatchlistItem][home]                                |
| ACT-03 | The delete permission is passed on when the user has the delete permission and the delete scope. A delete reloads the list. | [hasPermissionToDeleteWatchlistItem][home], [onWatchlistItemDeleted][home] |
| ACT-05 | Without the create permission or the create scope, the add address sends the user to the Watchlist page.       | [ngOnInit][host]                                                          |
| ACT-06 | The dialog is 50rem wide, and full width on a mobile device.                                                   | [openDialog][host]                                                        |
| ACT-07 | Save is disabled until an asset with a data source and a symbol is picked.                                     | [validator][dialog], [onSubmit][dialog-html]                              |
| ACT-08 | The button reads Cancel when the form was changed, else Close. It closes the dialog without adding.            | [onCancel][dialog-html], [openDialog][host]                               |
| ACT-09 | Save sends the data source and the symbol. On success the list reloads and the user returns to the Watchlist page. | [openDialog][host], [postWatchlistItem][data]                         |
| ACT-10 | When the request fails, the user returns to the Watchlist page without a list reload.                          | [openDialog][host]                                                        |
| ACT-11 | The request needs a known data source and a symbol of at most 255 characters.                                  | [CreateWatchlistItemDto][create-dto]                                      |
| ACT-12 | The dialog closes when the user leaves the route.                                                              | [ngOnDestroy][host]                                                       |

## Behaviour to confirm

| ID   | Behaviour                                                                                                              | Source                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Q-01 | A failed add and a failed list load show no message. Confirm that the user needs none.                                 | [openDialog][host], [loadWatchlistData][home]       |
| Q-02 | The permission check uses the stored user profile when there is one. Confirm that a stale profile is acceptable.       | [UserService.get][user-service], [ngOnInit][host]   |
| Q-03 | The dialog receives the device type and the locale, and the form does not read them. Confirm that they are needed.     | [CreateWatchlistItemDialogParams][ifaces], [openDialog][host] |

## Not covered here

- The list itself, its columns and the delete control. The benchmark list component draws them.
- Searching for an asset. The symbol search component does it.
- The server side of adding and deleting an asset.
- The Premium badge next to the page title.

[create-dto]: ../../libs/common/src/lib/dtos/create-watchlist-item.dto.ts
[data]: ../../libs/ui/src/lib/services/data.service.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[home]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[ifaces]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts
[user-service]: ../../apps/client/src/app/services/user/user.service.ts
