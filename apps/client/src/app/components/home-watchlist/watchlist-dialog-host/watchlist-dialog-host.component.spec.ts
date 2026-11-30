import { UserService } from '@ghostfolio/client/services/user/user.service';
import { permissions } from '@ghostfolio/common/permissions';
import { scopes } from '@ghostfolio/common/scopes';
import { DataService } from '@ghostfolio/ui/services';

import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import '@angular/localize/init';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { DeviceDetectorService } from 'ngx-device-detector';
import { of, Subject, throwError } from 'rxjs';

import { HomeWatchlistService } from '../home-watchlist.service';
import { GfWatchlistDialogHostComponent } from './watchlist-dialog-host.component';

// These modules pull in Ionic, which Jest can't load as ESM. The host only
// needs the classes as injection tokens.
jest.mock(
  '../create-watchlist-item-dialog/create-watchlist-item-dialog.component',
  () => ({ GfCreateWatchlistItemDialogComponent: class {} })
);
jest.mock('@ghostfolio/client/services/user/user.service', () => ({
  UserService: class {}
}));
jest.mock('@ghostfolio/ui/services', () => ({ DataService: class {} }));

describe('GfWatchlistDialogHostComponent', () => {
  let afterClosed: Subject<unknown>;
  let fixture: ComponentFixture<GfWatchlistDialogHostComponent>;
  let navigate: jest.Mock;
  let postWatchlistItem: jest.Mock;
  let snackBarOpen: jest.Mock;
  let triggerRefresh: jest.Mock;

  beforeEach(async () => {
    afterClosed = new Subject();
    navigate = jest.fn().mockResolvedValue(true);
    postWatchlistItem = jest.fn();
    snackBarOpen = jest.fn();
    triggerRefresh = jest.fn();

    await TestBed.configureTestingModule({
      imports: [GfWatchlistDialogHostComponent],
      providers: [
        { provide: DataService, useValue: { postWatchlistItem } },
        {
          provide: DeviceDetectorService,
          useValue: { getDeviceInfo: () => ({ deviceType: 'desktop' }) }
        },
        {
          provide: HomeWatchlistService,
          useValue: { triggerRefresh }
        },
        {
          provide: MatDialog,
          useValue: {
            open: () => ({ afterClosed: () => afterClosed, close: jest.fn() })
          }
        },
        { provide: MatSnackBar, useValue: { open: snackBarOpen } },
        { provide: Router, useValue: { navigate } },
        {
          provide: UserService,
          useValue: {
            get: () =>
              of({
                permissions: [permissions.createWatchlistItem],
                scopes: [scopes.watchlistCreate],
                settings: {}
              })
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GfWatchlistDialogHostComponent);
    fixture.detectChanges();
  });

  const closeDialog = (result: unknown) => {
    afterClosed.next(result);
    afterClosed.complete();
  };

  it('sends target price and note with the request', () => {
    postWatchlistItem.mockReturnValue(of({}));

    closeDialog({
      dataSource: 'YAHOO',
      note: 'Buy below 180',
      symbol: 'AAPL',
      targetPrice: 180
    });

    expect(postWatchlistItem).toHaveBeenCalledWith({
      dataSource: 'YAHOO',
      note: 'Buy below 180',
      symbol: 'AAPL',
      targetPrice: 180
    });
    expect(triggerRefresh).toHaveBeenCalled();
    expect(snackBarOpen).not.toHaveBeenCalled();
  });

  it('shows a distinct message when the asset is already on the watchlist', () => {
    postWatchlistItem.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: HttpStatusCode.Conflict })
      )
    );

    closeDialog({ dataSource: 'YAHOO', symbol: 'AAPL' });

    expect(snackBarOpen).toHaveBeenCalledWith(
      'This asset is already on your watchlist',
      undefined,
      { duration: 3000 }
    );
    expect(triggerRefresh).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalled();
  });

  it('shows the generic message for any other error', () => {
    postWatchlistItem.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({ status: HttpStatusCode.InternalServerError })
      )
    );

    closeDialog({ dataSource: 'YAHOO', symbol: 'AAPL' });

    expect(snackBarOpen).toHaveBeenCalledWith(
      'Could not add the asset to the watchlist',
      undefined,
      { duration: 3000 }
    );
    expect(triggerRefresh).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalled();
  });
});
