# Add a symbol to the watchlist: developer doc

## Map

| File                                                                  | Role                                                                                     | Source                                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts` | Route component. Checks access, opens the dialog, sends the request.                 | [ngOnInit][host], [openDialog][host], [ngOnDestroy][host]       |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts` | Builds the form, decides when it is complete, closes with the result.   | [createWatchlistItemForm][dialog], [validator][dialog], [onSubmit][dialog] |
| `home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html` | Shows the search field, the close button and the Save button.            | [searchSymbol][dialog-html], [onCancel][dialog-html]            |
| `home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts` | Types the form and the data passed to the dialog.                                       | [CreateWatchlistItemForm][interfaces], [CreateWatchlistItemDialogParams][interfaces] |
| `home-watchlist/home-watchlist.component.ts`                          | Loads the list, decides the add and delete access, reloads on refresh.                   | [loadWatchlistData][list], [hasPermissionToCreateWatchlistItem][list] |
| `home-watchlist/home-watchlist.html`                                  | Shows the add button when the access flag is set, and hosts the router outlet.           | [hasPermissionToCreateWatchlistItem][list]                      |
| `home-watchlist/home-watchlist.service.ts`                            | Carries the refresh signal from the host to the list.                                    | [triggerRefresh][service], [refresh$][service]                  |
| `pages/home/home-page.routes.ts`                                      | Nests the create route under the watchlist route.                                        | [routes][routes]                                                |
| `libs/common/src/lib/dtos/create-watchlist-item.dto.ts`               | Request contract: data source and symbol.                                                | [CreateWatchlistItemDto][dto]                                   |
| `libs/ui/src/lib/services/data.service.ts`                            | Sends the add request.                                                                   | [postWatchlistItem][data]                                       |
| `libs/common/src/lib/routes/routes.ts`                                | Holds the path and title of the watchlist and create routes.                             | [internalRoutes][route-defs]                                    |

## Lifecycle flow

1. The add button links to the create route. The route is a child of the watchlist route, so its component renders in the list's outlet. [hasPermissionToCreateWatchlistItem][list], [routes][routes], [internalRoutes][route-defs]
2. The host reads the user with `UserService.get`, which returns the cached user unless forced. [ngOnInit][host], [get][user-service]
3. Without the create permission or without the create scope, the host navigates back and opens no dialog. [ngOnInit][host], [hasPermission][perm], [hasScope][scopes]
4. Otherwise the host opens the dialog with the device type and the locale, or `DEFAULT_LOCALE`. Width is `100vw` on mobile, else `50rem`. [openDialog][host], [DEFAULT_LOCALE][config]
5. The dialog builds a group with one control, `searchSymbol`, required and empty. A group validator marks the form incomplete. [createWatchlistItemForm][dialog], [validator][dialog]
6. The user picks a suggestion. Save is enabled when the form has no `incomplete` error. [searchSymbol][dialog-html], [validator][dialog]
7. Save calls `onSubmit`, which closes the dialog with the data source and symbol of the pick. [onSubmit][dialog-html], [onSubmit][dialog]
8. Cancel, Close or any other close gives no result. The host navigates back and sends nothing. [onCancel][dialog], [openDialog][host]
9. With a data source and a symbol, the host posts them to `/api/v1/watchlist`. [openDialog][host], [postWatchlistItem][data]
10. On success the host triggers the refresh, then navigates back. The list reloads. [openDialog][host], [triggerRefresh][service], [loadWatchlistData][list]
11. On error the host navigates back. Nothing reloads. [openDialog][host]
12. When the route is left, the host closes the dialog. [ngOnDestroy][host]

## Invariants and gotchas

| ID     | Gotcha                                                                                                                                                       | Source                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| DEV-01 | Access is checked twice with the same two clauses: the add button and the route host. A change to who can add changes both.                                  | [hasPermissionToCreateWatchlistItem][list], [ngOnInit][host]            |
| DEV-02 | The group validator always returns an errors object, so the form is never valid. The `keyup.enter` handler needs a valid form and never saves. Save uses `hasError('incomplete')`. | [validator][dialog], [onSubmit][dialog-html] |
| DEV-03 | `onSubmit` reads the control with optional chaining, so a close can carry undefined values. The host drops any close without both values.                    | [onSubmit][dialog], [openDialog][host]                                  |
| DEV-04 | The service is provided by the list component. The host shares that instance only because it renders in the list's outlet. Moving the provider breaks the refresh. | [GfHomeWatchlistComponent][list], [triggerRefresh][service]             |
| DEV-05 | The host stores the dialog reference after opening it. `ngOnDestroy` closes it with optional chaining, so it is safe before the dialog opens.                | [ngOnDestroy][host], [openDialog][host]                                 |
| DEV-06 | The refresh is triggered before the navigation back, and only on success. An error path neither reloads nor shows a message.                                 | [openDialog][host]                                                      |
| DEV-07 | `navigateBack` has four callers: missing access in `ngOnInit`, a close without a result, a request error, a request success.                          | [navigateBack][host], [ngOnInit][host], [openDialog][host]              |
| DEV-08 | The host passes the device type and the locale to the dialog. The dialog class doesn't read them.                                                            | [openDialog][host], [CreateWatchlistItemDialogParams][interfaces]       |
| DEV-09 | The request body holds only the data source and the symbol. The contract requires a `DataSource` value and a string of limited length. The client checks neither. | [CreateWatchlistItemDto][dto], [postWatchlistItem][data]                |
| DEV-10 | `loadWatchlistData` has three callers: `ngOnInit`, the `refresh$` subscription in the constructor and `onWatchlistItemDeleted`. A failed load sets an empty list. | [loadWatchlistData][list]                                               |
| DEV-11 | The access flags are set on each user state change in the constructor. Until a user state arrives, the add button stays hidden.                              | [hasPermissionToCreateWatchlistItem][list]                              |

## Tests

None. No spec file exists under `home-watchlist/`, and none exists for `CreateWatchlistItemDto`.

[config]: ../../libs/common/src/lib/config.ts
[data]: ../../libs/ui/src/lib/services/data.service.ts
[dialog]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/create-watchlist-item-dialog.html
[dto]: ../../libs/common/src/lib/dtos/create-watchlist-item.dto.ts
[host]: ../../apps/client/src/app/components/home-watchlist/watchlist-dialog-host/watchlist-dialog-host.component.ts
[interfaces]: ../../apps/client/src/app/components/home-watchlist/create-watchlist-item-dialog/interfaces/interfaces.ts
[list]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.component.ts
[perm]: ../../libs/common/src/lib/permissions.ts
[route-defs]: ../../libs/common/src/lib/routes/routes.ts
[routes]: ../../apps/client/src/app/pages/home/home-page.routes.ts
[scopes]: ../../libs/common/src/lib/scopes.ts
[service]: ../../apps/client/src/app/components/home-watchlist/home-watchlist.service.ts
[user-service]: ../../apps/client/src/app/services/user/user.service.ts
