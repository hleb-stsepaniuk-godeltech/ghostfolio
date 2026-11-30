import { NotificationService } from '@ghostfolio/ui/notifications';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import '@angular/localize/init';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { GfBenchmarkComponent } from './benchmark.component';

// Ionic can't be loaded as ESM by Jest
jest.mock('@ionic/angular/standalone', () => {
  const { Component } = jest.requireActual('@angular/core');

  class IonIcon {}

  Component({ selector: 'ion-icon', template: '' })(IonIcon);

  return { IonIcon };
});
jest.mock('ionicons', () => ({ addIcons: () => undefined }));
jest.mock(
  './benchmark-detail-dialog/benchmark-detail-dialog.component',
  () => ({
    GfBenchmarkDetailDialogComponent: class {}
  })
);
jest.mock('../entity-logo/entity-logo.component', () => {
  const { Component, input } = jest.requireActual('@angular/core');

  class GfEntityLogoComponent {
    public readonly dataSource = input();
    public readonly symbol = input();
    public readonly tooltip = input();
  }

  Component({ selector: 'gf-entity-logo', template: '' })(
    GfEntityLogoComponent
  );

  return { GfEntityLogoComponent };
});

describe('GfBenchmarkComponent', () => {
  let fixture: ComponentFixture<GfBenchmarkComponent>;

  const getHeaderCount = () => {
    return fixture.nativeElement.querySelectorAll('th').length;
  };

  const getDisplayedColumns = (): string[] => {
    return (fixture.componentInstance as any).displayedColumns();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GfBenchmarkComponent, NoopAnimationsModule],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
        { provide: MatDialog, useValue: {} },
        { provide: NotificationService, useValue: {} },
        { provide: Router, useValue: { navigate: jest.fn() } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GfBenchmarkComponent);
    fixture.componentRef.setInput('deviceType', 'desktop');
  });

  it('keeps the columns of the Markets page when no opt-in input is set', () => {
    fixture.componentRef.setInput('benchmarks', []);
    fixture.componentRef.setInput('showSymbol', false);
    fixture.detectChanges();

    expect(getDisplayedColumns()).toEqual([
      'name',
      'date',
      'change',
      'marketCondition',
      'actions'
    ]);
    expect(getHeaderCount()).toBe(5);
  });

  it('adds a target price column when opted in', () => {
    fixture.componentRef.setInput('benchmarks', []);
    fixture.componentRef.setInput('showTargetPrice', true);
    fixture.detectChanges();

    expect(getDisplayedColumns()).toEqual([
      'name',
      'date',
      'change',
      'targetPrice',
      'marketCondition',
      'actions'
    ]);
  });

  it('adds a note column when opted in', () => {
    fixture.componentRef.setInput('benchmarks', []);
    fixture.componentRef.setInput('showNote', true);
    fixture.detectChanges();

    expect(getDisplayedColumns()).toEqual([
      'name',
      'date',
      'change',
      'marketCondition',
      'note',
      'actions'
    ]);
  });

  it('shows the note in a tooltip and nothing without a note', () => {
    fixture.componentRef.setInput('benchmarks', [
      {
        currency: 'USD',
        dataSource: 'YAHOO',
        marketCondition: 'NEUTRAL_MARKET',
        name: 'Apple Inc.',
        note: 'Buy below 180',
        performances: { allTimeHigh: { date: null, performancePercent: 0 } },
        symbol: 'AAPL',
        targetPrice: 180,
        trend50d: 'UNKNOWN',
        trend200d: 'UNKNOWN'
      },
      {
        currency: 'USD',
        dataSource: 'YAHOO',
        marketCondition: 'NEUTRAL_MARKET',
        name: 'Microsoft',
        note: null,
        performances: { allTimeHigh: { date: null, performancePercent: 0 } },
        symbol: 'MSFT',
        targetPrice: null,
        trend50d: 'UNKNOWN',
        trend200d: 'UNKNOWN'
      }
    ]);
    fixture.componentRef.setInput('showNote', true);
    fixture.detectChanges();

    const noteCells: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('td.mat-column-note')
    );

    expect(
      noteCells.map((cell) => cell.querySelectorAll('ion-icon').length)
    ).toEqual([1, 0]);
  });
});
