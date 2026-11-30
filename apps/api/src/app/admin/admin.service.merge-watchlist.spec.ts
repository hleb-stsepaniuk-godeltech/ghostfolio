import { AssetProfilesService } from '@ghostfolio/api/app/endpoints/asset-profiles/asset-profiles.service';
import { BenchmarkService } from '@ghostfolio/api/services/benchmark/benchmark.service';
import { PrismaService } from '@ghostfolio/api/services/prisma/prisma.service';
import { SymbolProfileService } from '@ghostfolio/api/services/symbol-profile/symbol-profile.service';

import { DataSource } from '@prisma/client';

import { AdminService } from './admin.service';

describe('AdminService.mergeAssetProfile (watchlist)', () => {
  let adminService: AdminService;
  let findUnique: jest.Mock;
  let transaction: jest.Mock;
  let updateMany: jest.Mock;

  const source = { dataSource: DataSource.YAHOO, symbol: 'OLD' };
  const target = { dataSource: DataSource.YAHOO, symbol: 'NEW' };

  beforeEach(() => {
    findUnique = jest.fn(({ where }) => {
      const isSource = where.dataSource_symbol.symbol === source.symbol;

      return Promise.resolve({
        currency: 'USD',
        id: isSource ? 'source-id' : 'target-id',
        userId: null,
        watchedBy: isSource
          ? [{ userId: 'only-source' }, { userId: 'both' }]
          : [{ userId: 'both' }]
      });
    });
    transaction = jest.fn().mockResolvedValue([]);
    updateMany = jest.fn().mockReturnValue('move-watchlist-items');

    adminService = new AdminService(
      {
        gatherSymbolAndEmitPortfolioChangedEvents: jest
          .fn()
          .mockResolvedValue(undefined)
      } as unknown as AssetProfilesService,
      {
        isBenchmark: jest.fn().mockResolvedValue(false)
      } as unknown as BenchmarkService,
      null,
      null,
      null,
      null,
      {
        $transaction: transaction,
        assetProfileSplit: { count: jest.fn().mockResolvedValue(0) },
        marketData: {
          createMany: jest.fn(),
          deleteMany: jest.fn(),
          findMany: jest.fn().mockResolvedValue([])
        },
        order: { updateMany: jest.fn() },
        symbolProfile: { delete: jest.fn(), findUnique, update: jest.fn() },
        watchlistItem: { updateMany }
      } as unknown as PrismaService,
      null,
      {
        getSymbolProfiles: jest.fn().mockResolvedValue([{}])
      } as unknown as SymbolProfileService
    );
  });

  it('moves the items of users who do not watch the target, with their target price and note', async () => {
    await adminService.mergeAssetProfile(source, target);

    // Moving the row keeps its target price and note. The item of a user who
    // watches both asset profiles stays on the source and is deleted with it.
    // The condition is evaluated by the update inside the transaction, not
    // from a snapshot read before it.
    expect(updateMany).toHaveBeenCalledWith({
      data: { symbolProfileId: 'target-id' },
      where: {
        symbolProfileId: 'source-id',
        user: { watchlist: { none: { symbolProfileId: 'target-id' } } }
      }
    });
    expect(transaction.mock.calls[0][0]).toContain('move-watchlist-items');
  });
});
