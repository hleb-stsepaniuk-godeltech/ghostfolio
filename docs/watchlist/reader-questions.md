# Watchlist: reader questions

Written at `6483499c3`, before any watchlist doc existed, so the questions don't follow the doc structure. Each answer comes from the code, with the symbol that decides it. Paths are relative to `apps/client/src/app/components/home-watchlist/` unless they start at the repo root.

Scope is adding a symbol to the watchlist, frontend and request contract only, see Doc scope in `CLAUDE.md`. A question whose answer lives on the server is marked out of scope. It still gets scored, as a check that the docs say where the answer is not.

## Analyst

**A1. Who can add a symbol?**
A user who has the `createWatchlistItem` permission and the `watchlist:create` scope. Both are needed, for the add button and for the add route. Decided by `GfHomeWatchlistComponent` constructor (`hasPermissionToCreateWatchlistItem`) and `GfWatchlistDialogHostComponent.ngOnInit`. Which roles get the permission is decided on the server (`getPermissions` in `libs/common/src/lib/permissions.ts`, called from the API user service): Admin and User, not Demo. That part is out of scope.

**A2. How does a user get to the add screen?**
The add button on the Watchlist page opens `/home/watchlist/create`. Opening that address directly works the same. The route is a child of the watchlist route. Decided by the `gf-fab` `routerLink` in `home-watchlist.html` and `routes` in `apps/client/src/app/pages/home/home-page.routes.ts`.

**A3. What happens when a user without the right opens the add address directly?**
No dialog opens. The user is sent back to the Watchlist page, with no message. Decided by `GfWatchlistDialogHostComponent.ngOnInit` and `navigateBack`.

**A4. How does the user pick the symbol, and when can they save?**
Three fields. Name, symbol or ISIN offers search suggestions and is required. Target price and Note are optional. Save stays disabled until a suggestion with a data source and a symbol is picked, and while the target price is not greater than 0 or the note is longer than 500 characters. Typing text without picking leaves it disabled. The note field stops taking input at 500 characters. Decided by `searchSymbol`, `targetPrice` and `note` in `create-watchlist-item-dialog.html` (the Save button's `disabled` binding, the note's `maxlength`), the `FormGroup` in `GfCreateWatchlistItemDialogComponent` (`isPositive`, `Validators.maxLength(NOTE_MAXIMUM_LENGTH)`) and `GfCreateWatchlistItemDialogComponent.validator`. What the search offers is decided by the symbol autocomplete component, outside the source set.

**A5. What happens when the symbol is unknown or can't be added?**
On the client, a symbol that search doesn't offer can't be picked, so it can't be saved (A4). When the server rejects the request, a message appears for 3 seconds, the user is sent back to the Watchlist page and the list isn't reloaded. The message is "This asset is already on your watchlist" when the server answers 409 Conflict, and "Could not add the asset to the watchlist" for any other error. Decided by the `error` callback in `GfWatchlistDialogHostComponent.openDialog` (`HttpStatusCode.Conflict`). Why the server rejects, such as an asset without a currency, is out of scope.

**A6. What does the user see after saving?**
The dialog closes, the item is sent with its target price and note, and on success the watchlist reloads and the user is back on the Watchlist page. The list shows a target price column and a note indicator, turned on by `[showTargetPrice]` and `[showNote]` on `gf-benchmark` in `home-watchlist.html`. How those cells look is decided by the `gf-benchmark` template, outside the source set. Decided by `GfWatchlistDialogHostComponent.openDialog` (`triggerRefresh`, `navigateBack`), the `refresh$` subscription in the `GfHomeWatchlistComponent` constructor and `home-watchlist.html`.

**A7. What does Cancel do, and why does it sometimes say Close?**
The button reads Cancel once the field was changed, Close before. Both close the dialog without saving and go back to the Watchlist page. Closing the dialog any other way does the same. Decided by `onCancel` in `create-watchlist-item-dialog.html` (the `dirty` check), `GfCreateWatchlistItemDialogComponent.onCancel` and the `!dataSource || !symbol` check in `GfWatchlistDialogHostComponent.openDialog`.

**A8. Can a user add a symbol that is already on the watchlist?**
The client doesn't check before sending. It sends the request either way. When the server answers 409 Conflict, the user sees "This asset is already on your watchlist", is sent back to the Watchlist page and the list isn't reloaded. The target price and note typed in the dialog are lost. How the server detects a duplicate is out of scope. Decided by the absence of any check before `postWatchlistItem` and the `error` callback in `GfWatchlistDialogHostComponent.openDialog`.

## Developer

**D1. Where do I add a field to the dialog?**
The same six places still hold: the form type `CreateWatchlistItemForm` (`create-watchlist-item-dialog/interfaces/interfaces.ts`), the `FormGroup` in `GfCreateWatchlistItemDialogComponent`, the template `create-watchlist-item-dialog.html`, the object `onSubmit` closes with, the `afterClosed` handler in `GfWatchlistDialogHostComponent.openDialog` that builds the request, and `CreateWatchlistItemDto` (`libs/common/src/lib/dtos/create-watchlist-item.dto.ts`), which also types `DataService.postWatchlistItem`. If the field has its own validation, the Save button's `disabled` binding in the template too, as for `targetPrice` and `note`. If the field is required, the group `validator` too.

**D2. What request does the client send?**
`POST /api/v1/watchlist` with `{ dataSource, note, symbol, targetPrice }`. Decided by `DataService.postWatchlistItem` (`libs/ui/src/lib/services/data.service.ts`) and the `afterClosed` handler in `GfWatchlistDialogHostComponent.openDialog`. The contract is `CreateWatchlistItemDto`: `dataSource` is a `DataSource` enum value, `symbol` is a string of at most `SYMBOL_MAXIMUM_LENGTH` (255) characters, `targetPrice` is an optional positive number, and `note` is an optional string of at most 500 characters. The dialog sends `null` for an empty target price, and for a note that is empty after trimming.

**D3. What does the server do before storing the item?**
Out of scope. In scope is only the request validation in `CreateWatchlistItemDto` (D2).

**D4. Why is the dialog opened by a route component and not by the watchlist component?**
`GfWatchlistDialogHostComponent` is the component of the `create` child route. It checks access, opens the dialog and sends the request. Leaving the route closes the dialog, because the host closes it in `ngOnDestroy`. Decided by `routes` in `home-page.routes.ts` and `GfWatchlistDialogHostComponent.ngOnDestroy`.

**D5. How does the list know to reload after an add?**
`HomeWatchlistService` is provided by `GfHomeWatchlistComponent`. The host renders in that component's `router-outlet` and injects the same instance. The host calls `triggerRefresh`, and the component reloads in its `refresh$` subscription. Decided by `GfHomeWatchlistComponent` (`providers`, constructor, `loadWatchlistData`), `HomeWatchlistService` and `GfWatchlistDialogHostComponent.openDialog`.

**D6. Where is access checked on the client, and what must change together?**
Twice, with the same two clauses: the button in the `GfHomeWatchlistComponent` constructor, the route in `GfWatchlistDialogHostComponent.ngOnInit`. A change to who can add changes both. The server checks again, out of scope.

**D7. Does pressing Enter save?**
The form's `keyup.enter` handler calls `onSubmit` only when the form is valid. The group `validator` always returns an errors object, `{ incomplete: true }` or `{ incomplete: false }`, so the form status is never valid and that handler never saves. Save uses `hasError('incomplete')`, which is false for `{ incomplete: false }`. Whether the browser submits through the Save button on Enter is runtime behaviour the code doesn't decide. Decided by `GfCreateWatchlistItemDialogComponent.validator` and the `form` element in `create-watchlist-item-dialog.html`.

**D8. Which tests cover adding a symbol?**
Unit specs, no end-to-end test: `create-watchlist-item-dialog.component.spec.ts` (the new controls and Save state), `watchlist-dialog-host.component.spec.ts` (the request and the 409 versus generic message) and `libs/common/src/lib/dtos/create-watchlist-item.dto.spec.ts` (the DTO constraints).
