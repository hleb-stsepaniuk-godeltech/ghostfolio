import type { AssetProfileIdentifier } from '@ghostfolio/common/interfaces';
import { GfSymbolAutocompleteComponent } from '@ghostfolio/ui/symbol-autocomplete';

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { CreateWatchlistItemForm } from './interfaces/interfaces';

const NOTE_MAXIMUM_LENGTH = 500;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'h-100' },
  imports: [
    FormsModule,
    GfSymbolAutocompleteComponent,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule
  ],
  selector: 'gf-create-watchlist-item-dialog',
  styleUrls: ['./create-watchlist-item-dialog.component.scss'],
  templateUrl: 'create-watchlist-item-dialog.html'
})
export class GfCreateWatchlistItemDialogComponent {
  protected readonly NOTE_MAXIMUM_LENGTH = NOTE_MAXIMUM_LENGTH;

  // Declared before the form, whose validators run on construction
  private readonly targetPriceInput =
    viewChild<ElementRef<HTMLInputElement>>('targetPriceInput');

  protected readonly createWatchlistItemForm: CreateWatchlistItemForm =
    new FormGroup(
      {
        note: new FormControl<string | null>(null, [
          Validators.maxLength(NOTE_MAXIMUM_LENGTH)
        ]),
        searchSymbol: new FormControl<AssetProfileIdentifier | null>(null, [
          Validators.required
        ]),
        targetPrice: new FormControl<number | null>(null, [
          (control) => this.isPositive(control)
        ])
      },
      {
        validators: this.validator
      }
    );

  private readonly dialogRef =
    inject<MatDialogRef<GfCreateWatchlistItemDialogComponent>>(MatDialogRef);

  protected onCancel() {
    this.dialogRef.close();
  }

  protected onSubmit() {
    const { note, searchSymbol, targetPrice } =
      this.createWatchlistItemForm.controls;

    this.dialogRef.close({
      dataSource: searchSymbol.value?.dataSource,
      note: note.value?.trim() || null,
      symbol: searchSymbol.value?.symbol,
      targetPrice: targetPrice.value ?? null
    });
  }

  private isPositive(
    control: AbstractControl<number | null>
  ): ValidationErrors | null {
    // A number input reports text it cannot parse, like "1e", as an empty
    // value, which only validity.badInput tells apart from an empty field
    if (this.targetPriceInput()?.nativeElement.validity?.badInput) {
      return { positive: true };
    }

    if (control.value === null || control.value > 0) {
      return null;
    }

    return { positive: true };
  }

  private validator(control: CreateWatchlistItemForm): ValidationErrors {
    const searchSymbolControl = control.controls.searchSymbol;

    if (
      searchSymbolControl.valid &&
      searchSymbolControl.value?.dataSource &&
      searchSymbolControl.value?.symbol
    ) {
      return { incomplete: false };
    }

    return { incomplete: true };
  }
}
