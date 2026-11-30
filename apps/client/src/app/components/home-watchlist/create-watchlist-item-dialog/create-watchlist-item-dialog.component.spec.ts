import { ComponentFixture, TestBed } from '@angular/core/testing';
import '@angular/localize/init';
import { MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { GfCreateWatchlistItemDialogComponent } from './create-watchlist-item-dialog.component';
import { CreateWatchlistItemForm } from './interfaces/interfaces';

// The real autocomplete pulls in Ionic, which Jest can't load as ESM
jest.mock('@ghostfolio/ui/symbol-autocomplete', () => {
  const { Component, forwardRef } = jest.requireActual('@angular/core');
  const { NG_VALUE_ACCESSOR } = jest.requireActual('@angular/forms');
  const { MatFormFieldControl } = jest.requireActual(
    '@angular/material/form-field'
  );
  const { Subject } = jest.requireActual('rxjs');

  class GfSymbolAutocompleteComponent {
    public readonly controlType = 'symbol-autocomplete';
    public readonly disabled = false;
    public readonly empty = true;
    public readonly errorState = false;
    public readonly focused = false;
    public readonly id = 'symbol-autocomplete';
    public readonly ngControl = null;
    public readonly placeholder = '';
    public readonly required = false;
    public readonly shouldLabelFloat = false;
    public readonly stateChanges = new Subject();
    public readonly value = null;

    public onContainerClick() {}
    public registerOnChange() {}
    public registerOnTouched() {}
    public setDescribedByIds() {}
    public writeValue() {}
  }

  Component({
    providers: [
      {
        multi: true,
        provide: NG_VALUE_ACCESSOR,
        useExisting: forwardRef(() => GfSymbolAutocompleteComponent)
      },
      {
        provide: MatFormFieldControl,
        useExisting: forwardRef(() => GfSymbolAutocompleteComponent)
      }
    ],
    selector: 'gf-symbol-autocomplete',
    template: ''
  })(GfSymbolAutocompleteComponent);

  return { GfSymbolAutocompleteComponent };
});

describe('GfCreateWatchlistItemDialogComponent', () => {
  let close: jest.Mock;
  let fixture: ComponentFixture<GfCreateWatchlistItemDialogComponent>;
  let form: CreateWatchlistItemForm;

  const getSaveButton = (): HTMLButtonElement => {
    return fixture.nativeElement.querySelector('button[type="submit"]');
  };

  const pickAsset = () => {
    form.controls.searchSymbol.setValue({
      dataSource: 'YAHOO',
      symbol: 'AAPL'
    });
  };

  beforeEach(async () => {
    close = jest.fn();

    await TestBed.configureTestingModule({
      imports: [GfCreateWatchlistItemDialogComponent, NoopAnimationsModule],
      providers: [{ provide: MatDialogRef, useValue: { close } }]
    }).compileComponents();

    fixture = TestBed.createComponent(GfCreateWatchlistItemDialogComponent);
    form = (fixture.componentInstance as any).createWatchlistItemForm;
    fixture.detectChanges();
  });

  const render = () => {
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };

  it('renders a target price and a note field', () => {
    expect(
      fixture.nativeElement.querySelector(
        'input[formControlName="targetPrice"]'
      )
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('textarea[formControlName="note"]')
    ).toBeTruthy();
  });

  it('enables Save for a complete asset without target price and note', () => {
    pickAsset();
    render();

    expect(getSaveButton().disabled).toBe(false);
  });

  it('keeps Save disabled while the asset is incomplete', () => {
    form.controls.targetPrice.setValue(100);
    render();

    expect(getSaveButton().disabled).toBe(true);
  });

  it.each([0, -1])(
    'keeps Save disabled for a target price of %s',
    (targetPrice) => {
      pickAsset();
      form.controls.targetPrice.setValue(targetPrice);
      render();

      expect(form.controls.targetPrice.invalid).toBe(true);
      expect(getSaveButton().disabled).toBe(true);
    }
  );

  it('keeps Save disabled for a target price the browser cannot parse', () => {
    pickAsset();

    // A number input reports '' for text like "1e", which Angular turns into
    // null, the same value as an empty field. Only validity.badInput tells
    // them apart.
    const input: HTMLInputElement = fixture.nativeElement.querySelector(
      'input[formControlName="targetPrice"]'
    );
    Object.defineProperty(input, 'validity', {
      value: { badInput: true }
    });
    input.value = '';
    input.dispatchEvent(new Event('input'));
    render();

    expect(form.controls.targetPrice.value).toBeNull();
    expect(form.controls.targetPrice.invalid).toBe(true);
    expect(getSaveButton().disabled).toBe(true);
  });

  it('accepts a positive target price', () => {
    pickAsset();
    form.controls.targetPrice.setValue(0.5);
    render();

    expect(getSaveButton().disabled).toBe(false);
  });

  it('keeps Save disabled for a note longer than 500 characters', () => {
    pickAsset();
    form.controls.note.setValue('a'.repeat(501));
    render();

    expect(form.controls.note.invalid).toBe(true);
    expect(getSaveButton().disabled).toBe(true);
  });

  it('accepts a note of 500 characters', () => {
    pickAsset();
    form.controls.note.setValue('a'.repeat(500));
    render();

    expect(getSaveButton().disabled).toBe(false);
  });

  it('closes with target price and a trimmed note', () => {
    pickAsset();
    form.controls.targetPrice.setValue(180.5);
    form.controls.note.setValue('  Buy below 180\n');

    (fixture.componentInstance as any).onSubmit();

    expect(close).toHaveBeenCalledWith({
      dataSource: 'YAHOO',
      note: 'Buy below 180',
      symbol: 'AAPL',
      targetPrice: 180.5
    });
  });

  it.each(['', '   \n '])(
    'closes with null target price and null note when left empty (%j)',
    (note) => {
      pickAsset();
      form.controls.note.setValue(note);

      (fixture.componentInstance as any).onSubmit();

      expect(close).toHaveBeenCalledWith({
        dataSource: 'YAHOO',
        note: null,
        symbol: 'AAPL',
        targetPrice: null
      });
    }
  );
});
