import { BenchmarkService } from '@ghostfolio/api/services/benchmark/benchmark.service';
import { DataProviderService } from '@ghostfolio/api/services/data-provider/data-provider.service';
import { MarketDataService } from '@ghostfolio/api/services/market-data/market-data.service';
import { PrismaService } from '@ghostfolio/api/services/prisma/prisma.service';
import { DataGatheringService } from '@ghostfolio/api/services/queues/data-gathering/data-gathering.service';
import { SymbolProfileService } from '@ghostfolio/api/services/symbol-profile/symbol-profile.service';

import { DataSource, Prisma } from '@prisma/client';
import { StatusCodes } from 'http-status-codes';

import { WatchlistService } from './watchlist.service';

describe('WatchlistService', () => {
  let create: jest.Mock;
  let deleteFn: jest.Mock;
  let findMany: jest.Mock;
  let findUnique: jest.Mock;
  let watchlistService: WatchlistService;

  beforeEach(() => {
    create = jest.fn().mockResolvedValue(undefined);
    deleteFn = jest.fn().mockResolvedValue(undefined);
    findMany = jest.fn();
    findUnique = jest.fn().mockResolvedValue({ id: 'profile' });

    watchlistService = new WatchlistService(
      {
        calculateChangeInPercentage: jest.fn().mockReturnValue(0),
        getBenchmarkTrends: jest
          .fn()
          .mockResolvedValue({ trend50d: 'UNKNOWN', trend200d: 'UNKNOWN' }),
        getMarketCondition: jest.fn().mockReturnValue('NEUTRAL_MARKET'),
        getPerformancePercentFromAllTimeHigh: jest.fn().mockReturnValue(0)
      } as unknown as BenchmarkService,
      {
        gatherSymbol: jest.fn().mockResolvedValue(undefined)
      } as unknown as DataGatheringService,
      {
        getQuotes: jest.fn().mockResolvedValue({})
      } as unknown as DataProviderService,
      {
        getMax: jest.fn().mockResolvedValue(undefined)
      } as unknown as MarketDataService,
      {
        symbolProfile: { findUnique },
        watchlistItem: { create, delete: deleteFn, findMany }
      } as unknown as PrismaService,
      {
        getSymbolProfiles: jest
          .fn()
          .mockResolvedValue([
            { dataSource: DataSource.YAHOO, name: 'Apple Inc.', symbol: 'AAPL' }
          ])
      } as unknown as SymbolProfileService
    );
  });

  it('creates an item with target price and note', async () => {
    await watchlistService.createWatchlistItem({
      dataSource: DataSource.YAHOO,
      note: 'Buy below 180',
      symbol: 'AAPL',
      targetPrice: 180,
      userId: 'user'
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        note: 'Buy below 180',
        symbolProfile: {
          connect: {
            dataSource_symbol: { dataSource: DataSource.YAHOO, symbol: 'AAPL' }
          }
        },
        targetPrice: 180,
        user: { connect: { id: 'user' } }
      }
    });
  });

  it('answers 409 when a concurrent add created the item first', async () => {
    create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        clientVersion: 'test',
        code: 'P2002'
      })
    );

    await expect(
      watchlistService.createWatchlistItem({
        dataSource: DataSource.YAHOO,
        note: null,
        symbol: 'AAPL',
        targetPrice: null,
        userId: 'user'
      })
    ).rejects.toMatchObject({ status: StatusCodes.CONFLICT });
  });

  it('deletes the item of the user', async () => {
    await watchlistService.deleteWatchlistItem({
      dataSource: DataSource.YAHOO,
      symbol: 'AAPL',
      userId: 'user'
    });

    expect(deleteFn).toHaveBeenCalledWith({
      where: {
        userId_symbolProfileId: { symbolProfileId: 'profile', userId: 'user' }
      }
    });
  });

  it('returns currency, target price and note per item', async () => {
    findMany.mockResolvedValue([
      {
        note: 'Buy below 180',
        symbolProfile: {
          currency: 'USD',
          dataSource: DataSource.YAHOO,
          symbol: 'AAPL'
        },
        targetPrice: 180
      }
    ]);

    const [item] = await watchlistService.getWatchlistItems('user');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user' } })
    );
    expect(item).toMatchObject({
      currency: 'USD',
      dataSource: DataSource.YAHOO,
      name: 'Apple Inc.',
      note: 'Buy below 180',
      symbol: 'AAPL',
      targetPrice: 180
    });
  });
});
