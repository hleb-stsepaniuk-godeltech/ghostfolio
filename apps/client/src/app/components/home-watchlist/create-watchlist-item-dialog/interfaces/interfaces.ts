import type { AssetProfileIdentifier } from '@ghostfolio/common/interfaces';

import type { FormControl, FormGroup } from '@angular/forms';

export interface CreateWatchlistItemDialogParams {
  deviceType: string;
  locale: string;
}

export type CreateWatchlistItemForm = FormGroup<{
  note: FormControl<string | null>;
  searchSymbol: FormControl<AssetProfileIdentifier | null>;
  targetPrice: FormControl<number | null>;
}>;
