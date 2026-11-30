# Watchlist: add a symbol (developer)

## Map

| File | Role | Source |
| ---- | ---- | ------ |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts` | Builds the form with a required search control and closes with the data source and symbol. | [createWatchlistItemForm][dlg] [onSubmit][dlg] |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html` | Binds the search control and wires the submit events. | [searchSymbol][dlgtpl] [onSubmit][dlgtpl] |
| `home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts` | Types the form and the dialog params. | [CreateWatchlistItemForm][ifaces] [CreateWatchlistItemDialogParams][ifaces] |
| `home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts` | Checks permission, opens the dialog and posts the result. | [ngOnInit][host] [openDialog][host] |
| `home-watchlist/home-watchlist.component.ts` | Shows the add button by permission and reloads on refresh. | [GfHomeWatchlistComponent.constructor][list] |
| `home-watchlist/home-watchlist.service.ts` | Carries the refresh signal from the host to the list. | [HomeWatchlistService.triggerRefresh][svc] |
| `pages/home/home-page.routes.ts` | Registers the host as the create child route. | [routes][pageroutes] |
| `libs/common/src/lib/routes/routes.ts` | Holds the create path and router link. | [internalRoutes][routesf] |
| `libs/common/src/lib/permissions.ts` | Defines the create permission. | [permissions][perms] |
| `libs/common/src/lib/scopes.ts` | Defines the create scope. | [scopes][scopesf] |
| `libs/common/src/lib/interfaces/asset-profile-identifier.interface.ts` | Shapes the search control value. | [AssetProfileIdentifier][ident] |
| `libs/common/src/lib/dtos/create-watchlist-item.dto.ts` | Shapes the request body. | [CreateWatchlistItemDto][dto] |
| `libs/ui/src/lib/services/data.service.ts` | Posts the item. | [DataService.postWatchlistItem][dataservice] |
| `apps/client/src/app/services/user/user.service.ts` | Serves the user, from cache when it can. | [UserService.get][userservice] |

## Lifecycle flow

1. The create route is a child of the watchlist route and renders the host. [routes][pageroutes]
2. The host reads the user with `get`, which returns the cached user when present. [ngOnInit][host] [UserService.get][userservice]
3. Without the permission or scope the host navigates back. Otherwise it opens the dialog. [ngOnInit][host] [navigateBack][host]
4. The host opens the dialog with a width by device type. [openDialog][host]
5. The dialog builds a form group with a required control and a group validator. [createWatchlistItemForm][dlg]
6. The template binds `searchSymbol` and submits through `ngSubmit`. [onSubmit][dlgtpl] [searchSymbol][dlgtpl]
7. Submit closes the dialog with the data source and symbol. [onSubmit][dlg]
8. On close, the host navigates back when either value is missing. [openDialog][host]
9. Otherwise the host posts the item to the server. [DataService.postWatchlistItem][dataservice]
10. On success the host triggers a refresh, and the list reloads. [HomeWatchlistService.triggerRefresh][svc] [GfHomeWatchlistComponent.constructor][list]

## Invariants and gotchas

| ID | Gotcha | Source |
| -- | ------ | ------ |
| DEV-01 | The validator returns an error object in both branches, so the group is always invalid. The Enter handler tests `valid`, so Enter never submits. | [validator][dlg] [onSubmit][dlgtpl] |
| DEV-02 | The validator is passed unbound, so it can't use `this`. | [createWatchlistItemForm][dlg] |
| DEV-03 | The permission check reads the cached user, so changed permissions show only after a refetch. | [UserService.get][userservice] [ngOnInit][host] |
| DEV-04 | The dialog lives in an overlay, so `ngOnDestroy` closes it. The ref is unset when `ngOnInit` navigates away first. | [ngOnDestroy][host] [openDialog][host] |
| DEV-05 | `navigateBack` is called from `ngOnInit`, and from the close, error and success handlers in `openDialog`. | [navigateBack][host] |
| DEV-06 | A failed post is swallowed. The user sees no message and the list isn't reloaded. | [openDialog][host] |
| DEV-07 | The host passes locale and device type, but the dialog injects only its dialog ref. | [openDialog][host] [dialogRef][dlg] |
| DEV-08 | The list and the host both check permission and scope. Change both together. | [GfHomeWatchlistComponent.constructor][list] [ngOnInit][host] |
| DEV-09 | The request body holds the data source and symbol only. | [CreateWatchlistItemDto][dto] |
| DEV-10 | Submit with a missing value closes with undefined fields, which the host treats as cancel. | [onSubmit][dlg] [openDialog][host] |

## Tests

The source set holds no tests for this feature.

[dlg]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dlgtpl]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[ifaces]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[list]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[svc]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
[pageroutes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[routesf]: ../../libs/common/src/lib/routes/routes.ts
[perms]: ../../libs/common/src/lib/permissions.ts
[scopesf]: ../../libs/common/src/lib/scopes.ts
[ident]: ../../libs/common/src/lib/interfaces/asset-profile-identifier.interface.ts
[dto]: ../../libs/common/src/lib/dtos/create-watchlist-item.dto.ts
[dataservice]: ../../libs/ui/src/lib/services/data.service.ts
[userservice]: ../../apps/client/src/app/services/user/user.service.ts
