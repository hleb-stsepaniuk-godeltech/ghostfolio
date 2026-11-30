import { HttpException } from '@nestjs/common';
import { DataSource } from '@prisma/client';
import { StatusCodes } from 'http-status-codes';

import { WatchlistController } from './watchlist.controller';
import { WatchlistService } from './watchlist.service';

describe('WatchlistController', () => {
  let createWatchlistItem: jest.Mock;
  let hasWatchlistItem: jest.Mock;
  let watchlistController: WatchlistController;

  beforeEach(() => {
    createWatchlistItem = jest.fn().mockResolvedValue(undefined);
    hasWatchlistItem = jest.fn().mockResolvedValue(false);

    watchlistController = new WatchlistController({
      createWatchlistItem,
      hasWatchlistItem
    } as unknown as WatchlistService);
  });

  describe('createWatchlistItem', () => {
    it('passes target price and note on', async () => {
      await watchlistController.createWatchlistItem(
        {
          dataSource: DataSource.YAHOO,
          note: 'Buy below 180',
          symbol: 'AAPL',
          targetPrice: 180
        },
        { userId: 'user' } as any
      );

      expect(createWatchlistItem).toHaveBeenCalledWith({
        dataSource: DataSource.YAHOO,
        note: 'Buy below 180',
        symbol: 'AAPL',
        targetPrice: 180,
        userId: 'user'
      });
    });

    it('stores null when target price and note are missing', async () => {
      await watchlistController.createWatchlistItem(
        { dataSource: DataSource.YAHOO, symbol: 'AAPL' },
        { userId: 'user' } as any
      );

      expect(createWatchlistItem).toHaveBeenCalledWith({
        dataSource: DataSource.YAHOO,
        note: null,
        symbol: 'AAPL',
        targetPrice: null,
        userId: 'user'
      });
    });

    it('rejects an asset already on the watchlist with 409', async () => {
      hasWatchlistItem.mockResolvedValue(true);

      const promise = watchlistController.createWatchlistItem(
        { dataSource: DataSource.YAHOO, symbol: 'AAPL' },
        { userId: 'user' } as any
      );

      await expect(promise).rejects.toBeInstanceOf(HttpException);
      await expect(promise).rejects.toMatchObject({
        status: StatusCodes.CONFLICT
      });
      expect(hasWatchlistItem).toHaveBeenCalledWith({
        dataSource: DataSource.YAHOO,
        symbol: 'AAPL',
        userId: 'user'
      });
      expect(createWatchlistItem).not.toHaveBeenCalled();
    });
  });
});
