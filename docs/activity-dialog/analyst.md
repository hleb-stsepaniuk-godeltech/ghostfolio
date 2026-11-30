# Activity dialog: analyst view

## What this screen does

The user adds, clones or updates one activity of their portfolio in a dialog. The dialog opens over the activities page.

Add Activity, Clone Activity and Update Activity each have their own address under the activities page. The dialog hands the filled form back to the page. The page saves it and returns to the activities page.

## Activity types

The Type field offers these seven types when the user adds or clones an activity. Update mode locks the Type.

| Type      | What it records                                                      | Source                                                          |
| --------- | -------------------------------------------------------------------- | --------------------------------------------------------------- |
| Buy       | Buying stocks, ETFs, bonds, cryptocurrencies or commodities.         | [type][dialog-html]                                             |
| Sell      | Selling stocks, ETFs, bonds, cryptocurrencies or commodities.        | [type][dialog-html]                                             |
| Dividend  | A distribution of corporate earnings for an asset.                   | [type][dialog-html]                                             |
| Fee       | A one-time fee or annual account fees. It has no asset.              | [type][dialog-html]                                             |
| Interest  | Revenue for lending out money. It has no asset.                      | [type][dialog-html]                                             |
| Liability | A mortgage, personal loan or credit card. It has no asset.           | [type][dialog-html]                                             |
| Valuable  | Luxury items, real estate or private companies. It is saved as a Buy. | [type][dialog-html], [onSubmit][dialog-html], [ActivityType][activity-type] |

## Flow

The main path adds a Buy of an asset found by search, from the activities page.

1. The user opens Add Activity from the activities page. [ACT-01]
2. The page loads the user, checks permission and scope, and opens the dialog. [ACT-02, ACT-05]
3. The dialog shows Type Buy, Date today and Fee 0. [ACT-06, ACT-09]
4. The user picks an asset in Name, symbol or ISIN. [ACT-10]
5. The screen loads the asset, fills the currencies from it and learns its market price. [ACT-11, ACT-18]
6. The user enters Quantity and Unit Price. The Date can be changed. [ACT-17, ACT-29, ACT-30]
7. The user may enter Account, Update Cash Balance, Fee, Note and Tags. [ACT-12, ACT-13, ACT-20, ACT-22]
8. The total beside the buttons updates from the entries. [ACT-19]
9. The user clicks Save, once the form has changes and is valid. The entries are checked. [ACT-23, ACT-25, ACT-31]
10. The dialog closes. The page sends the activity, refreshes the user and returns to the activities page. [ACT-28]

**1a. The user opens Clone Activity for an existing activity.** The page loads the original and checks the same permission and scope as for Add Activity. The dialog starts from the original. Date is today, Fee is 0 and Unit Price is empty. [ACT-02, ACT-04, ACT-06] Continues at step 3.

**1b. The user opens Clone Activity, and the original is missing or the check fails.** The page returns to the activities page without opening the dialog. [ACT-02, ACT-04, ACT-05] The flow ends.

**1c. The user opens Update Activity for an existing activity.** The dialog loads the activity with its saved values. Type and the asset are locked. [ACT-03, ACT-07] Continues at step 6.

**1d. The user opens Update Activity, and the activity is missing or the check fails.** The page returns to the activities page without opening the dialog. [ACT-03, ACT-05] The flow ends.

**2a. The user has no permission or scope to create activities, or is in restricted view.** The page returns to the activities page without opening the dialog. [ACT-02] The flow ends.

**2b. Loading the user fails.** The page returns to the activities page. [ACT-05] The flow ends.

**3a. The user picks Sell.** The fields match Buy. [ACT-10, ACT-17, ACT-18] Continues at step 4.

**3b. The user picks Dividend.** The fields match Buy, and the price field is labelled Dividend. [ACT-10, ACT-17] Continues at step 4.

**3c. The user picks Fee.** The asset search is replaced by Name. Quantity and Unit Price are hidden and set by the screen. The currency follows the account. [ACT-14, ACT-15, ACT-16, ACT-17] Continues at step 7.

**3d. The user picks Interest.** The asset search is replaced by Name. Quantity is hidden and set by the screen. The price field is labelled Value. [ACT-14, ACT-15, ACT-16, ACT-17] Continues at step 6.

**3e. The user picks Liability.** The fields match Interest, but Fee is hidden and set by the screen. Update Cash Balance stays unchecked and locked. [ACT-13, ACT-14, ACT-15, ACT-16, ACT-17] Continues at step 6.

**3f. The user picks Valuable.** The fields match Liability. Asset Class and Asset Sub Class appear. [ACT-13, ACT-14, ACT-15, ACT-16, ACT-17, ACT-21] Continues at step 6.

**4a. The asset cannot be loaded.** The screen drops its copy of the asset profile. No field changes, and the user can pick again. [ACT-11] Returns to step 4.

**5a. The user clicks the button that applies the current market price.** The screen sets Unit Price to the market price. It sets the price currency to the hidden Currency field's value. [ACT-18] Continues at step 6.

**9a. The entries fail the check.** Fields show a message, and the dialog stays open. [ACT-25] Returns to step 6.

**9b. The user clicks Cancel or Close.** The dialog closes without saving, and the page returns to the activities page. [ACT-24] The flow ends.

**10a. Sending the activity fails.** The page returns to the activities page and shows no message. [ACT-28] The flow ends.

## Which fields apply

Cells describe adding an activity. Type is the column, so it has no row.

| Field                      | Buy                    | Sell                   | Dividend               | Fee                   | Interest              | Liability             | Valuable              | Source                                                                                                  |
| -------------------------- | ---------------------- | ---------------------- | ---------------------- | --------------------- | --------------------- | --------------------- | --------------------- | ------------------------------------------------------------------------------------------------------- |
| Account                    | entered¹               | entered¹               | entered¹               | entered¹              | entered¹              | entered¹              | entered¹              | [accountId][dialog-html], [ngOnInit][dialog]                                                            |
| Update Cash Balance        | entered²               | entered²               | entered²               | entered²              | entered²              | forced false          | forced false          | [updateAccountBalance][dialog-html], [syncUpdateAccountBalanceControl][dialog]                          |
| Name, symbol or ISIN       | required³              | required               | required               | not used              | not used              | not used              | not used              | [searchSymbol][dialog-html], [ngOnInit][dialog]                                                         |
| Name                       | not used³              | not used               | not used               | required              | required              | required              | required              | [name][dialog-html]                                                                                     |
| Date                       | preset today           | preset today           | preset today           | preset today          | preset today          | preset today          | preset today          | [date][dialog-html], [ngOnInit][host]                                                                   |
| Quantity                   | required⁴              | required⁴              | required⁴              | forced 0              | forced 1              | forced 1              | forced 1              | [quantity][dialog-html]                                                                                 |
| Unit Price, Dividend or Value | required⁴           | required⁴              | required⁴              | forced 0              | required              | required              | required              | [unitPrice][dialog-html]                                                                                |
| Currency of the price      | preset the asset's currency⁵ | preset the asset's currency⁵ | preset the asset's currency⁵ | from account⁶ | from account⁶ | from account⁶ | from account⁶ | [currencyOfUnitPrice][dialog-html]                                                                      |
| Fee                        | preset 0               | preset 0               | preset 0               | preset 0              | preset 0              | forced 0              | forced 0              | [fee][dialog-html], [ngOnInit][dialog]                                                                  |
| Note                       | entered                | entered                | entered                | entered               | entered               | entered               | entered               | [comment][dialog-html], [CreateOrderDto.comment][create-dto]                                            |
| Asset Class                | not used               | not used               | not used               | not used              | not used              | not used              | entered               | [assetClass][dialog-html], [onSubmit][dialog-html]                                                      |
| Asset Sub Class            | not used               | not used               | not used               | not used              | not used              | not used              | entered               | [assetSubClass][dialog-html]                                                                            |
| Tags                       | entered                | entered                | entered                | entered               | entered               | entered               | entered               | [tags][dialog-html], [CreateOrderDto.tags][create-dto]                                                  |

Legend:

- required: shown, and the form can't be saved while it's empty.
- entered: shown, optional, starts empty.
- preset N: shown with N filled in, the user can change it.
- forced N: always N. The user can't change it, because it's hidden or locked.
- from account: set from the selected account's currency, else the user's base currency. A footnote says whether the user sees it.
- not used: hidden, and its value isn't saved for this type.

Footnotes:

1. The dialog fills Account with the user's account when the user has exactly one account. A clone starts with the original's account.
2. The checkbox starts unchecked. It stays locked unless an account is chosen and the Date is today. The type must not be Liability or Valuable. The activity must not be a Buy of a manually sourced asset.
3. A Buy of a manually sourced asset, such as a clone of one, shows required Name. It hides Name, symbol or ISIN. The saved symbol is the asset's.
4. A clone starts with the original's Quantity. Update mode starts with the saved Quantity and Unit Price. A clone starts with Unit Price empty.
5. The select shows once an asset is picked. A clone starts with the activity's own price currency until the asset loads. A clone of a manually sourced Buy starts with the account's currency, else the base currency. Update keeps the saved one.
6. The user sees the select for Interest, Liability and Valuable. For Fee the select is hidden, and the currency shows beside Fee.

Update mode differs from the cells above:

- Update Cash Balance is hidden.
- Date starts from the saved value. Fee starts from the saved value, except for Liability, Valuable and a manually sourced Buy. These set Fee to 0 on open. [ACT-16]
- Type and asset are locked.
- Asset Class and Asset Sub Class are sent with the save, whatever the type. [ACT-21]

## Rules

| ID     | Rule                                                                                                                                                                  | Source                                                                         |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| ACT-01 | Add Activity, Clone Activity and Update Activity each open the dialog under the activities page, and the page needs sign-in.                                           | [routes][page-routes]                                                          |
| ACT-02 | Add and Clone need the create-activity permission and scope. A user in restricted view is sent back to the activities page.                                            | [ngOnInit][host], [isWriteRestricted][host], [hasPermission][permissions]      |
| ACT-03 | Update needs the activity to load, the update-activity permission and scope, and a user not in restricted view. Otherwise the user is sent back.                       | [ngOnInit][host], [isWriteRestricted][host], [hasPermission][permissions]      |
| ACT-04 | Clone loads the original activity by its id. A missing original sends the user back to the activities page.                                                            | [ngOnInit][host], [DataService.fetchActivity][data-service]                    |
| ACT-05 | A failure while loading the user or the activity sends the user back to the activities page.                                                                           | [ngOnInit][host], [UserService.get][user-service]                              |
| ACT-06 | Add starts with Type Buy, Date today, Fee 0 and an empty Unit Price. Clone keeps the original's other values but sets Date to today, Fee to 0 and Unit Price to empty. | [ngOnInit][host]                                                               |
| ACT-07 | In update mode, Type and the asset search are locked.                                                                                                                  | [ngOnInit][dialog]                                                             |
| ACT-08 | The type list has Buy, Fee, Dividend, Interest, Liability, Sell and Valuable, each with a short description.                                                           | [type][dialog-html], [ActivityType][activity-type]                             |
| ACT-09 | On a mobile device the dialog fills the screen width. Otherwise it is 50rem wide.                                                                                      | [openDialog][host]                                                             |
| ACT-10 | The asset search lists the user's active holdings by name when empty. It leaves out holdings whose sub class is Cash. Buy, Sell and Dividend require an asset, except a Buy of a manually sourced asset.         | [ngOnInit][dialog], [searchSymbol][dialog-html]                                |
| ACT-11 | Picking an asset for Buy, Dividend or Sell loads it. A clone or an update of such a type also loads it on open. A failed load drops the dialog's copy of the asset profile and changes no field. In add and clone mode, a loaded asset sets both currencies and the data source.             | [updateAssetProfile][dialog]                                                   |
| ACT-12 | The dialog fills Account when adding and the user has exactly one account and none is set. The Account list includes an empty choice.                                  | [ngOnInit][dialog], [accountId][dialog-html]                                   |
| ACT-13 | Update Cash Balance is available when four conditions hold. An account is chosen. The Date is today. The type is not Liability or Valuable. The activity is not a Buy of a manually sourced asset. Otherwise it is unchecked and locked. | [syncUpdateAccountBalanceControl][dialog]                                      |
| ACT-14 | For Fee, Interest, Liability, Valuable and a manually sourced Buy, the currency is the account's currency, else the base currency. It is set when the type is set, including on open. An Account change updates it for all of these except the manually sourced Buy.                         | [ngOnInit][dialog]                                                             |
| ACT-15 | Fee, Interest, Liability, Valuable and a manually sourced Buy ask for Name instead of the asset search.                                                                | [ngOnInit][dialog], [name][dialog-html]                                        |
| ACT-16 | Picking Fee sets Quantity to 0. Picking Interest, Liability or Valuable sets Quantity to 1. Liability, Valuable and a manually sourced Buy set Fee to 0. Liability and Valuable hide Fee. | [ngOnInit][dialog], [fee][dialog-html]                                                             |
| ACT-17 | The price field reads Dividend for Dividend, Value for Interest, Liability and Valuable, and Unit Price otherwise. Fee hides it and sets it to 0.                      | [unitPrice][dialog-html], [ngOnInit][dialog]                                   |
| ACT-18 | The market price button shows when four conditions hold. The price currency is the asset's currency. A market price is known. The Date is today. The activity opened as Buy or Sell. | [applyCurrentMarketPrice][dialog-html], [applyCurrentMarketPrice][dialog]      |
| ACT-19 | The total is Quantity times price plus Fee for Buy, Fee and Valuable. For the other types it is minus Fee. It updates 300 milliseconds after a change. The unit is the price currency, else the base currency.                 | [ngOnInit][dialog]                                                             |
| ACT-20 | Note takes at most 2000 characters. The save trims the Note and sends a blank Note as no note. | [comment][dialog-html], [COMMENT_MAXIMUM_LENGTH][config], [CreateOrderDto.comment][create-dto], [getStringOrNull][helper]                    |
| ACT-21 | Asset Class and Asset Sub Class show for Valuable. The sub class list fills when the user changes the class. A clone or update opens with an empty list. A class change clears the sub class. Add and clone send them for Valuable. Update always sends them. | [assetClass][dialog-html], [ASSET_CLASS_MAPPING][config], [onSubmit][dialog-html] |
| ACT-22 | A new tag is created at once when typed, if the user has the create-own-tag permission and is not impersonating. Otherwise the new tag is not created. | [ngOnInit][dialog], [ImpersonationStorageService.getId][impersonation], [DataService.postTag][data-service] |
| ACT-23 | Save is enabled once the form has changes and is valid. Enter submits a valid form, with or without changes, except inside Note.                                                                | [onSubmit][dialog-html], [comment][dialog-html]                                |
| ACT-24 | The left button reads Cancel once the form has changes, else Close. It closes the dialog without saving.                                                               | [onCancel][dialog-html]                                                        |
| ACT-25 | Save checks the entries against the server rules. Date and data source are left out of the check. A failure marks the fields and keeps the dialog open.                | [validateObjectForForm][form-util], [CreateOrderDto][create-dto], [UpdateOrderDto][update-dto] |
| ACT-26 | Fee, Interest, Liability and Valuable are saved with the manual data source, and their symbol is the Name. Valuable is saved as Buy.                                                    | [onSubmit][dialog-html]                                                        |
| ACT-27 | Adding sends the Update Cash Balance value with the activity. Update does not.                                                                                          | [onSubmit][dialog-html]                                                        |
| ACT-28 | After Save the page sends the activity. Success refreshes the user data. Success and failure both return to the activities page.                                       | [ngOnInit][host], [DataService.postActivity][data-service], [DataService.putActivity][data-service] |
| ACT-29 | The Date picker allows only dates after 1 January 1970.                                                                                                                     | [date][dialog-html], [CreateOrderDto.date][create-dto]                         |
| ACT-30 | The save check rejects a negative Quantity, price or Fee. | [CreateOrderDto.quantity][create-dto], [CreateOrderDto.unitPrice][create-dto], [CreateOrderDto.fee][create-dto] |
| ACT-31 | Save stays disabled while Type, Date, Fee, Quantity, the price or the price currency is empty. This holds for hidden fields too. Update mode skips the locked Type. | [type][dialog-html], [date][dialog-html], [fee][dialog-html], [quantity][dialog-html], [unitPrice][dialog-html], [currencyOfUnitPrice][dialog-html], [onSubmit][dialog-html] |

## Behaviour to confirm

| ID   | Behaviour                                                                                                                                                                | Source                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Q-01 | The market price button checks the type the activity opened with, not the type picked. Add opens as Buy, so the button shows after the user picks Sell. A cloned Dividend never shows it. | [applyCurrentMarketPrice][dialog-html]                                |
| Q-02 | Switching type leaves the earlier set values. Fee then Buy keeps Quantity 0 and Unit Price 0. Liability then Interest keeps Fee 0. Confirm that this is wanted.                                              | [ngOnInit][dialog]                                                    |
| Q-03 | Update mode sends Asset Class and Asset Sub Class although the fields are hidden. Confirm that the saved values are meant to be sent.                                    | [onSubmit][dialog-html]                                               |
| Q-04 | The save check can mark a hidden field, such as Currency, with an error. The user sees no message, and the dialog stays open.                                            | [validateObjectForForm][form-util]                                    |
| Q-05 | A failed send returns to the activities page with no message, and the entries are lost.                                                                                  | [ngOnInit][host]                                                      |
| Q-06 | A manually sourced Buy requires Name, but the saved symbol comes from the asset, not the Name.                                                                           | [onSubmit][dialog]                                                    |

## Not covered here

- Sign-in and the guard on the activities route.
- The activities page, its list and its buttons that open the dialog.
- The server rules that store the activity and set the data source for types without an asset.
- The account selector, tag selector, asset search and value display components.

[page-routes]: ../../apps/client/src/app/pages/portfolio/activities/activities-page.routes.ts
[host]: ../../apps/client/src/app/pages/portfolio/activities/activity-dialog-host/activity-dialog-host.component.ts
[dialog]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/create-or-update-activity-dialog.component.ts
[dialog-html]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/create-or-update-activity-dialog.html
[activity-type]: ../../apps/client/src/app/pages/portfolio/activities/create-or-update-activity-dialog/types/activity-type.type.ts
[permissions]: ../../libs/common/src/lib/permissions.ts
[data-service]: ../../libs/ui/src/lib/services/data.service.ts
[user-service]: ../../apps/client/src/app/services/user/user.service.ts
[impersonation]: ../../apps/client/src/app/services/impersonation-storage.service.ts
[config]: ../../libs/common/src/lib/config.ts
[helper]: ../../libs/common/src/lib/helper.ts
[form-util]: ../../libs/common/src/lib/utils/form.util.ts
[create-dto]: ../../libs/common/src/lib/dtos/create-order.dto.ts
[update-dto]: ../../libs/common/src/lib/dtos/update-order.dto.ts
