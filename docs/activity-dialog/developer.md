# Activity dialog: developer view

## Map

| File                                                  | Role                                                                                                                         | Source                                                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `activities-page.routes.ts`                           | Maps the create, clone and update addresses to the host and passes the mode as route data.                                  | [routes][page-routes]                                                                 |
| `activity-dialog-host.component.ts`                   | Loads the user and activity, decides the exits, opens the dialog and sends the result.                                       | [ngOnInit][host], [isWriteRestricted][host], [openDialog][host]                       |
| `activity-dialog-mode.type.ts`                        | Names the three route modes.                                                                                                 | [ActivityDialogMode][mode-type]                                                       |
| `create-or-update-activity-dialog.component.ts`       | Builds the form, reacts to control changes and maps the form to the request body.                                            | [ngOnInit][dialog], [onSubmit][dialog], [syncUpdateAccountBalanceControl][dialog]     |
| `create-or-update-activity-dialog.html`               | Shows and hides each control per type and mode.                                                                              | [type][dialog-html], [quantity][dialog-html], [onSubmit][dialog-html]                 |
| `interfaces.ts`                                       | Types the data the host passes to the dialog.                                                                                | [CreateOrUpdateActivityDialogParams][interfaces]                                      |
| `activity-type.type.ts`                               | Adds Valuable to the stored types for the form.                                                                              | [ActivityType][activity-type]                                                         |
| `create-order.dto.ts`, `update-order.dto.ts`          | Hold the rules that the save check and the server apply.                                                                     | [CreateOrderDto][create-dto], [UpdateOrderDto][update-dto]                            |
| `form.util.ts`                                        | Runs the DTO rules in the browser and marks failing controls.                                                                | [validateObjectForForm][form-util]                                                    |
| `data.service.ts`                                     | Sends the requests the dialog and host make.                                                                                 | [DataService.postActivity][data-service], [DataService.putActivity][data-service]     |
| `user.service.ts`                                     | Returns the cached user, or fetches it when forced.                                                                          | [UserService.get][user-service]                                                       |
| `config.ts`                                           | Holds the note length limit and the sub classes per class.                                                                   | [COMMENT_MAXIMUM_LENGTH][config], [ASSET_CLASS_MAPPING][config]                       |
| `permissions.ts`, `scopes.ts`                         | Hold the permission and scope checks the host uses.                                                                          | [hasPermission][permissions], [hasScope][scopes]                                      |

## Lifecycle flow

1. The routes file nests the create address and the `:activityId` clone and update addresses under the activities page. Each passes its mode as route data. [routes][page-routes]
2. The host reads the mode once and observes `activityId`, since the router reuses the component. [ngOnInit][host]
3. Each new id closes the open dialog, then loads the user, and the activity when an id is present. [closeDialog][host], [DataService.fetchActivity][data-service]
4. A load failure navigates back to the activities page. [ngOnInit][host]
5. Update needs the activity, the update-activity permission, and the update-activity scope outside restricted view. Otherwise it navigates back. [isWriteRestricted][host], [hasPermission][permissions]
6. Clone without an activity navigates back. Clone and create need the create-activity permission and scope outside restricted view. [ngOnInit][host]
7. Create and clone pass an activity with `id` null, today's date, fee 0 and no unit price. The type is the original's, else Buy. [ngOnInit][host], [CreateOrUpdateActivityDialogParams][interfaces]
8. The host opens the dialog with the user, the user's accounts and a device-dependent size. [openDialog][host]
9. The dialog sets `mode` to update when the activity has an id, else create. It reads the currencies and loads the active holdings for the asset search. [ngOnInit][dialog], [DataService.fetchPortfolioHoldings][data-service]
10. The dialog allows tag creation without impersonation and with the create-own-tag permission. [ImpersonationStorageService.getId][impersonation]
11. The dialog builds the form from the activity. Type starts undefined and is set after the subscriptions exist. [ngOnInit][dialog]
12. Setting the type runs the type subscription, which adjusts validators and values. In update mode, the asset search and Type are then disabled. [ngOnInit][dialog]
13. A symbol on the activity loads its market price on open. [DataService.fetchSymbolItem][data-service]
14. On submit the dialog maps the form to the request body and runs the DTO check. In create mode it also sends the cash balance flag. [onSubmit][dialog], [validateObjectForForm][form-util]
15. A passing check closes the dialog with the body. A failing check marks the controls and keeps it open. [onSubmit][dialog]
16. Cancel closes the dialog with no result. The host navigates back. [onCancel][dialog-html], [openDialog][host]
17. A result is sent with update or create per mode. Success refreshes the user and navigates back. Failure navigates back. [DataService.putActivity][data-service], [DataService.postActivity][data-service]
18. Leaving the route closes the dialog. [ngOnDestroy][host]

## Invariants and gotchas

| ID     | Gotcha                                                                                                                                                                                                       | Source                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| DEV-01 | The host closes the open dialog on each id change, and `dialogClosed` stops its result handler. A replaced dialog is not read as a cancel.                                                                  | [closeDialog][host]                                                                         |
| DEV-02 | The dialog's `mode` comes from the activity id, not the route. A clone has `id` null, so the dialog treats it as create.                                                                                   | [ngOnInit][dialog], [ngOnInit][host]                                                        |
| DEV-03 | The type control starts undefined and is set after the subscriptions exist. This runs the type subscription on open. Update then disables Type, and `.value` still reads on a disabled control.            | [ngOnInit][dialog]                                                                          |
| DEV-04 | The type subscription runs on open and on each user change. Its first branch covers Valuable and a Buy with data source `MANUAL`. On open the data source control holds the original activity's data source.    | [ngOnInit][dialog]                                                                          |
| DEV-05 | `syncUpdateAccountBalanceControl` has three callers. They are the `accountId` subscription, the `date` subscription and the type subscription. Changes to the data source do not call it.                  | [syncUpdateAccountBalanceControl][dialog]                                                   |
| DEV-06 | The type subscription's `updateValueAndValidity` calls re-emit on `searchSymbol`. On open with an asset, this runs `updateAssetProfile`. It runs again on a later change to Buy, Dividend or Sell. In create mode, which includes clone, the load then sets both currencies and the data source. | [updateAssetProfile][dialog]                                                                |
| DEV-07 | In update mode `searchSymbol.disable()` also emits. For Buy, Dividend and Sell it loads the asset on open. Update mode leaves the currencies and data source alone.                                         | [ngOnInit][dialog], [updateAssetProfile][dialog]                                            |
| DEV-08 | The `searchSymbol` subscription clears `data.activity.assetProfile` when the control is invalid. It writes to `data.activity`, not the form.                              | [ngOnInit][dialog]                                                                          |
| DEV-09 | The Currency and Data Source controls are always hidden. An empty required one disables Save with no visible cause. | [currency][dialog-html], [dataSource][dialog-html]                                          |
| DEV-10 | Name and the asset search are shown by whether the control has a required validator. The type subscription sets that validator, and a change of validators needs `updateValueAndValidity` to show.         | [name][dialog-html], [searchSymbol][dialog-html]                                            |
| DEV-11 | The total runs through `valueChanges` with a 300 ms delay. Setting a control, such as the type on open, also triggers it. Buy, Fee and Valuable add the Fee. The others subtract it.                      | [ngOnInit][dialog]                                                                          |
| DEV-12 | The `accountId` subscription resets both currencies for Fee, Interest, Liability and Valuable. It does not list a manually sourced Buy, so an account change leaves that currency alone.                                       | [ngOnInit][dialog]                                                                          |
| DEV-13 | Switching type keeps the earlier set values. Quantity, Unit Price and Fee keep the value of the last type that set them.                                                                                    | [ngOnInit][dialog]                                                                          |
| DEV-14 | `assetSubClassOptions` is filled only when the `assetClass` control changes. A clone or update opens with an empty sub class list, and a class change clears the sub class.                               | [ngOnInit][dialog], [assetSubClass][dialog-html]                                            |
| DEV-15 | `onSubmit` sends Asset Class and Sub Class for Valuable and in update mode. In create mode other types send `undefined`.                                                                                   | [onSubmit][dialog]                                                                          |
| DEV-16 | `onSubmit` sends Valuable as type `BUY`. Fee, Interest, Liability and Valuable send data source `MANUAL` and no search symbol, so the symbol is the Name.                                                  | [onSubmit][dialog]                                                                          |
| DEV-17 | The symbol is the search value's symbol, else the Name. A manually sourced Buy keeps the search value. While it holds a value, the Name does not reach the symbol.                                                  | [onSubmit][dialog]                                                                          |
| DEV-18 | Only create sends `updateAccountBalance`, and `CreateOrderDto` has it. `UpdateOrderDto` has no such field, and update adds `id` instead.                                                                                                  | [CreateOrderDto.updateAccountBalance][create-dto], [UpdateOrderDto][update-dto]             |
| DEV-19 | The DTO check skips `dataSource` and `date`. A failure sets an error on the control of the same name, hidden or not, and `onSubmit` logs the rejection. A property with no such control, such as `symbol` or `customCurrency`, marks nothing.                                                   | [validateObjectForForm][form-util]                                                          |
| DEV-20 | `CreateOrderDto.dataSource` is optional. `UpdateOrderDto.dataSource` is a required string.                                                                                                                  | [CreateOrderDto.dataSource][create-dto], [UpdateOrderDto.dataSource][update-dto]            |
| DEV-21 | A new tag is posted when the `tags` control holds an entry with no id and `hasPermissionToCreateOwnTag` is true. The control is then set again with the saved tag, and the user is refreshed.                                                        | [ngOnInit][dialog], [DataService.postTag][data-service]                                     |
| DEV-22 | The Apply market price button reads `data.activity.type`, the type the dialog opened with. It sets the price currency from the `currency` control, not from the current select.                           | [applyCurrentMarketPrice][dialog-html], [applyCurrentMarketPrice][dialog]                   |
| DEV-23 | The host refreshes the user after a save without the destroy reference. Navigating back destroys the host, and the refreshed user makes the activities page reload.                                      | [ngOnInit][host]                                                                            |
| DEV-24 | `UserService.get` returns the cached user unless forced. The permission and scope checks read that cached user.                                                                                            | [UserService.get][user-service]                                                             |
| DEV-25 | `typesTranslationMap` is a `Map` filled by bracket assignment, and the template reads it by bracket. `Map.get` finds nothing in it.                                                                        | [GfCreateOrUpdateActivityDialogComponent.typesTranslationMap][dialog]                       |
| DEV-26 | The form's `comment` limit is the `maxlength` attribute and the DTO. `getStringOrNull` turns a blank note into null.                                                                                       | [comment][dialog-html], [getStringOrNull][helper]                                           |

## Adding an activity type

1. Add the value to the form's type list. Prisma stores the stored types. [ActivityType][activity-type], [Type][prisma]
2. Add it to the DTO type rule. `UpdateOrderDto.type` accepts any string. [CreateOrderDto.type][create-dto], [UpdateOrderDto.type][update-dto]
3. Add a `mat-option` with a description to the Type select. [type][dialog-html]
4. Decide where the template hides Quantity. [quantity][dialog-html]
5. Decide where it hides the price, and which label the `@switch` gives it. [unitPrice][dialog-html]
6. Decide where it hides Fee. [fee][dialog-html]
7. Decide whether it shows Asset Class and Asset Sub Class. [assetClass][dialog-html]
8. Decide whether the Apply market price button shows, which lists Buy and Sell. [applyCurrentMarketPrice][dialog-html]
9. Add a branch to the type subscription for validators, currency, Fee, Quantity and Unit Price. [ngOnInit][dialog]
10. Decide the total's sign in the form subscription, which adds the Fee for Buy, Fee and Valuable. [ngOnInit][dialog]
11. Decide whether the `accountId` and `searchSymbol` subscriptions list it. They list Fee, Interest, Liability, Valuable, and Buy, Dividend, Sell. [ngOnInit][dialog]
12. Decide whether it joins the Update Cash Balance exclusions, which list Liability and Valuable. [syncUpdateAccountBalanceControl][dialog]
13. Decide its request mapping: data source, symbol, type and asset class. [onSubmit][dialog]
14. Add its label. The dialog reads it through `translate`, in code outside the source set. [GfCreateOrUpdateActivityDialogComponent.typesTranslationMap][dialog]
15. The host defaults to Buy and needs no change unless the default changes. [ngOnInit][host]

## Tests

No spec file covers the host or the dialog. In the source set, `helper.spec.ts` covers `getStringOrNull`. `scopes.spec.ts` covers the scope helpers. [getStringOrNull][helper], [hasScope][scopes]

[page-routes]: ../../apps/client/src/app/pages/portfolio/activities/activities-page.routes.ts
[host]: ../../apps/client/src/app/pages/portfolio/activities/activity-dialog-host/activity-dialog-host.component.ts
[mode-type]: ../../apps/client/src/app/pages/portfolio/activities/activity-dialog-host/types/activity-dialog-mode.type.ts
[dialog]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/create-or-update-activity-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/create-or-update-activity-dialog.html
[interfaces]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/interfaces/interfaces.ts
[activity-type]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/types/activity-type.type.ts
[create-dto]: ../../libs/common/src/lib/dtos/create-order.dto.ts
[update-dto]: ../../libs/common/src/lib/dtos/update-order.dto.ts
[form-util]: ../../libs/common/src/lib/utils/form.util.ts
[data-service]: ../../libs/ui/src/lib/services/data.service.ts
[user-service]: ../../apps/client/src/app/services/user/user.service.ts
[impersonation]: ../../apps/client/src/app/services/impersonation-storage.service.ts
[config]: ../../libs/common/src/lib/config.ts
[helper]: ../../libs/common/src/lib/helper.ts
[permissions]: ../../libs/common/src/lib/permissions.ts
[scopes]: ../../libs/common/src/lib/scopes.ts
[prisma]: ../../prisma/schema.prisma
