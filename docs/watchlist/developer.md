# Watchlist: developer doc

## Map

| File                                                                    | Role                                                                                                                    | Source                                                                  |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `home-page.routes.ts`                                                   | Nests the create route under the watchlist route.                                                                       | [routes][page-routes]                                                   |
| `home-watchlist.component.ts`                                           | Loads the list and derives the create and delete permissions. It provides the refresh service.                          | [loadWatchlistData][home], [GfHomeWatchlistComponent][home]             |
| `home-watchlist.html`                                                   | Shows the add button, which links to the create route.                                                                  | [hasPermissionToCreateWatchlistItem][home]                              |
| `home-watchlist.service.ts`                                             | Carries the refresh signal from the host to the list.                                                                   | [HomeWatchlistService.triggerRefresh][home-service]                     |
| `watchlist-dialog-host/watchlist-dialog-host.component.ts`              | Checks the permission, opens the dialog and posts the result.                                                           | [ngOnInit][host], [openDialog][host]                                    |
| `create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts` | Builds the form and closes the dialog with the chosen asset.                                                            | [createWatchlistItemForm][dialog], [onSubmit][dialog]                   |
| `create-watchlist-item-dialog/create-watchlist-item-dialog.html`        | Binds the symbol control and the Save, Cancel and Enter handlers.                                                       | [searchSymbol][dialog-html], [onCancel][dialog-html]                    |
| `create-watchlist-item-dialog/interfaces/interfaces.ts`                 | Types the dialog data and the form.                                                                                     | [CreateWatchlistItemDialogParams][ifaces], [CreateWatchlistItemForm][ifaces] |
| `user.service.ts`                                                       | Returns the stored user, or fetches it.                                                                                 | [UserService.get][user-service]                                         |
| `config.ts`                                                             | Holds the default locale.                                                                                               | [DEFAULT_LOCALE][config]                                                |
| `create-watchlist-item.dto.ts`                                          | Defines the request body.                                                                                               | [CreateWatchlistItemDto][create-dto]                                    |
| `asset-profile-identifier.interface.ts`                                 | Types the picked asset.                                                                                                 | [AssetProfileIdentifier][ident]                                         |
| `user.interface.ts`                                                     | Types the user with permissions and scopes.                                                                             | [User][user-iface]                                                      |
| `permissions.ts`                                                        | Names the permissions and tests one.                                                                                    | [permissions][perms], [hasPermission][perms]                            |
| `scopes.ts`                                                             | Names the scopes and tests one.                                                                                         | [scopes][scopes-file], [hasScope][scopes-file]                          |
| `routes.ts`                                                             | Defines the watchlist and create paths.                                                                                 | [internalRoutes][common-routes]                                         |
| `data.service.ts`                                                       | Posts the new item.                                                                                                     | [DataService.postWatchlistItem][data]                                   |

## Lifecycle flow

1. The create path is a child of the watchlist path, and the host component renders on it. [routes][page-routes] [internalRoutes][common-routes]
2. The host gets the user from [UserService.get][user-service]. Without the create permission or without the create scope, it navigates back. [ngOnInit][host]
3. Otherwise it opens the dialog with the device type and the locale, or the default locale. [openDialog][host] [DEFAULT_LOCALE][config]
4. The dialog builds a form with one required `searchSymbol` control and a group validator. [createWatchlistItemForm][dialog]
5. The Save button is disabled while the group has the `incomplete` error. [searchSymbol][dialog-html]
6. On submit the dialog closes with the data source and the symbol. [onSubmit][dialog]
7. The host reads the close result. Without a data source or a symbol it navigates back. [openDialog][host]
8. Otherwise it posts the item and then navigates back. [postWatchlistItem][data] [openDialog][host]
9. On success it first calls the refresh trigger. [HomeWatchlistService.triggerRefresh][home-service]
10. The list component reloads on each refresh signal. [loadWatchlistData][home]
11. When the host is destroyed, it closes the dialog. [ngOnDestroy][host]

## Invariants and gotchas

| ID     | Gotcha                                                                                                                                  | Source                                                         |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| DEV-01 | The group validator is passed unbound as `this.validator`. It must not read `this`.                                                     | [validator][dialog]                                            |
| DEV-02 | `onSubmit` reads the control with optional chaining, so it can close with undefined values. The host treats that as a cancel.           | [onSubmit][dialog], [openDialog][host]                         |
| DEV-03 | `onSubmit` has two callers: the `keyup.enter` binding, guarded by form validity, and `ngSubmit`, which has no guard.                    | [onSubmit][dialog-html]                                        |
| DEV-04 | Cancel, Close and a backdrop close pass no data. The `= {}` default in the host turns that into a navigate back.                        | [onCancel][dialog-html], [openDialog][host]                    |
| DEV-05 | The create and delete flags require the permission and the scope. The host redirects when either is missing.                            | [hasPermissionToCreateWatchlistItem][home], [ngOnInit][host]   |
| DEV-06 | `loadWatchlistData` has three callers: `ngOnInit`, the refresh subscription and `onWatchlistItemDeleted`. A failed load empties the list. | [loadWatchlistData][home]                                   |
| DEV-07 | The refresh service is provided by the list component. The host gets it only as a child of that route.                                  | [GfHomeWatchlistComponent][home], [routes][page-routes]        |
| DEV-08 | `UserService.get` returns the stored user unless forced. The host check can run on an older profile.                                    | [UserService.get][user-service]                                |
| DEV-09 | The dialog is in an overlay, so `ngOnDestroy` closes it. `dialogRef` is unset when the host redirected, so the call is optional.       | [ngOnDestroy][host]                                            |
| DEV-10 | The request carries only the data source and the symbol. The DTO limits the symbol to 255 characters.                                   | [CreateWatchlistItemDto][create-dto], [AssetProfileIdentifier][ident] |
| DEV-11 | The user's `permissions` and `scopes` are plain string lists. The helpers test membership only.                                         | [User][user-iface], [hasPermission][perms], [hasScope][scopes-file] |

## Tests

No spec file covers the list component, the host, the dialog or the data service call. `libs/common/src/lib/scopes.spec.ts` mentions the watchlist scopes.

[common-routes]: ../../libs/common/src/lib/routes/routes.ts
[config]: ../../libs/common/src/lib/config.ts
[create-dto]: ../../libs/common/src/lib/dtos/create-watchlist-item.dto.ts
[data]: ../../libs/ui/src/lib/services/data.service.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[home]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[home-service]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[ident]: ../../libs/common/src/lib/interfaces/asset-profile-identifier.interface.ts
[ifaces]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts
[page-routes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[perms]: ../../libs/common/src/lib/permissions.ts
[scopes-file]: ../../libs/common/src/lib/scopes.ts
[user-iface]: ../../libs/common/src/lib/interfaces/user.interface.ts
[user-service]: ../../apps/client/src/app/services/user/user.service.ts
