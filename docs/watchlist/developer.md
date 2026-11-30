# Watchlist: add a symbol (developer)

## Map

| File | Role | Source |
| ---- | ---- | ------ |
| `home-watchlist/home-watchlist.component.ts` | Shows the add button by permission and scope. Reloads the list on refresh. | [GfHomeWatchlistComponent.constructor][watchlist] [loadWatchlistData][watchlist] |
| `home-watchlist/home-watchlist.html` | Turns on the note and target price columns of the list. | [onWatchlistItemDeleted][watchlistHtml] |
| `home-watchlist/home-watchlist.service.ts` | Carries the refresh signal from the host to the list. | [HomeWatchlistService.triggerRefresh][service] |
| `home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts` | Gates the route, opens the dialog, posts the result, and words a conflict error apart. | [ngOnInit][host] [openDialog][host] |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts` | Builds the form, checks the target price, and returns the chosen asset with note and target price. | [createWatchlistItemForm][dialog] [isPositive][dialog] [onSubmit][dialog] |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html` | Binds the search, target price and note controls, and the submit and cancel handlers. | [searchSymbol][dialogHtml] [targetPrice][dialogHtml] [note][dialogHtml] [onCancel][dialogHtml] |
| `home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts` | Types the form group. | [CreateWatchlistItemForm][ifaces] |
| `pages/home/home-page.routes.ts` | Mounts the host as a child route of the watchlist. | [routes][routes] |
| `libs/common/src/lib/routes/routes.ts` | Defines the create route path and link. | [internalRoutes][paths] |
| `libs/common/src/lib/permissions.ts` | Defines the create permission and the missing-user default. | [permissions][permissions] [hasPermission][permissions] |
| `libs/common/src/lib/scopes.ts` | Defines the create scope. | [scopes][scopes] |
| `services/user/user.service.ts` | Returns the cached user when there is one. | [UserService.get][userService] |
| `libs/ui/src/lib/services/data.service.ts` | Sends the add request. | [DataService.postWatchlistItem][data] |
| `libs/common/src/lib/dtos/create-watchlist-item.dto.ts` | Shapes the request body, with an optional positive target price. | [CreateWatchlistItemDto][dto] [CreateWatchlistItemDto.targetPrice][dto] |

## Lifecycle flow

1. The router mounts the host as a child of the watchlist route. [routes][routes]
2. The watchlist shows the add button only with permission and scope. [GfHomeWatchlistComponent.constructor][watchlist]
3. The host reads the user, from cache when one is stored. [ngOnInit][host] [UserService.get][userService]
4. Without permission or scope, the host navigates back and opens nothing. [ngOnInit][host] [navigateBack][host]
5. The host opens the dialog with device type and locale, and a width by device. [openDialog][host]
6. The dialog builds a form with a required search control, an optional target price and note, and a group validator. [createWatchlistItemForm][dialog] [isPositive][dialog]
7. Submit comes from the form's submit event, and the dialog closes with the asset, note and target price. [onSubmit][dialogHtml] [onSubmit][dialog]
8. On close, the host navigates back when data source or symbol is missing. [openDialog][host]
9. Otherwise the host posts the asset, note and target price to the watchlist endpoint. [openDialog][host] [DataService.postWatchlistItem][data]
10. On success the host triggers a refresh, then navigates back. [openDialog][host] [HomeWatchlistService.triggerRefresh][service]
11. The watchlist reloads its list when the refresh signal fires. [GfHomeWatchlistComponent.constructor][watchlist]

## Invariants and gotchas

| ID | Gotcha | Source |
| -- | ------ | ------ |
| DEV-01 | Permission and scope are checked twice: in the watchlist for the button, and in the host for the route. Keep both in sync. | [GfHomeWatchlistComponent.constructor][watchlist] [ngOnInit][host] |
| DEV-02 | `navigateBack` has four callers: the denied check in `ngOnInit`, and in `openDialog` the empty-close, error and success handlers. | [navigateBack][host] |
| DEV-03 | `HomeWatchlistService` is provided by the watchlist component. The host must stay a child route to share its instance. | [GfHomeWatchlistComponent][watchlist] [routes][routes] |
| DEV-04 | A dialog closed by backdrop or Escape returns nothing. The default `{}` makes the host treat it as a cancel. | [openDialog][host] |
| DEV-05 | The group validator returns an object in both branches, so the group is always invalid. Enter checks `valid`, so it can never submit. | [validator][dialog] [onSubmit][dialogHtml] |
| DEV-06 | `onSubmit` reads the values with optional chaining and can close with undefined fields. The host then treats it as a cancel. | [onSubmit][dialog] |
| DEV-07 | The dialog lives in an overlay, so `ngOnDestroy` closes it explicitly when the route is left. | [ngOnDestroy][host] |
| DEV-08 | The host passes `deviceType` and `locale` as dialog data, but the dialog injects only `MatDialogRef`. | [openDialog][host] [dialogRef][dialog] |
| DEV-09 | `hasPermission` defaults a missing list to empty, so a missing user is denied and sent back. | [hasPermission][permissions] |
| DEV-10 | The `isPositive` validator reads `badInput` from the input, because text such as `1e` reaches the control as null. | [isPositive][dialog] |
| DEV-11 | The `targetPriceInput` query must be declared before the form, whose validators run on construction. | [targetPriceInput][dialog] |
| DEV-12 | `onSubmit` trims the note and sends `null` for a blank note or an empty target price. | [onSubmit][dialog] |
| DEV-13 | The host picks the snackbar message by the Conflict status. Every other error shows the generic message. | [openDialog][host] |
| DEV-14 | The note limit of 500 is set in the dialog and in the DTO. Change both. | [NOTE_MAXIMUM_LENGTH][dialog] [CreateWatchlistItemDto.note][dto] |

## Tests

No test files are in the source set for this feature.

[watchlist]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[service]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialogHtml]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[watchlistHtml]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.html
[ifaces]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts
[routes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[paths]: ../../libs/common/src/lib/routes/routes.ts
[permissions]: ../../libs/common/src/lib/permissions.ts
[scopes]: ../../libs/common/src/lib/scopes.ts
[userService]: ../../apps/client/src/app/services/user/user.service.ts
[data]: ../../libs/ui/src/lib/services/data.service.ts
[dto]: ../../libs/common/src/lib/dtos/create-watchlist-item.dto.ts
