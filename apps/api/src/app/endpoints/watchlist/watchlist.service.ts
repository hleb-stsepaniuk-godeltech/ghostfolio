import { LogPerformance } from '@ghostfolio/api/interceptors/performance-logging/performance-logging.interceptor';
import { BenchmarkService } from '@ghostfolio/api/services/benchmark/benchmark.service';
import { DataProviderService } from '@ghostfolio/api/services/data-provider/data-provider.service';
import { MarketDataService } from '@ghostfolio/api/services/market-data/market-data.service';
import { PrismaService } from '@ghostfolio/api/services/prisma/prisma.service';
import { DataGatheringService } from '@ghostfolio/api/services/queues/data-gathering/data-gathering.service';
import { SymbolProfileService } from '@ghostfolio/api/services/symbol-profile/symbol-profile.service';
import { getAssetProfileIdentifier } from '@ghostfolio/common/helper';
import {
  AssetProfileIdentifier,
  WatchlistResponse
} from '@ghostfolio/common/interfaces';

import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StatusCodes, getReasonPhrase } from 'http-status-codes';

@Injectable()
export class WatchlistService {
  public constructor(
    private readonly benchmarkService: BenchmarkService,
    private readonly dataGatheringService: DataGatheringService,
    private readonly dataProviderService: DataProviderService,
    private readonly marketDataService: MarketDataService,
    private readonly prismaService: PrismaService,
    private readonly symbolProfileService: SymbolProfileService
  ) {}

  public async createWatchlistItem({
    dataSource,
    note,
    symbol,
    targetPrice,
    userId
  }: {
    note: string | null;
    targetPrice: number | null;
    userId: string;
  } & AssetProfileIdentifier): Promise<void> {
    const symbolProfile = await this.prismaService.symbolProfile.findUnique({
      where: {
        dataSource_symbol: { dataSource, symbol }
      }
    });

    if (!symbolProfile) {
      const assetProfiles = await this.dataProviderService.getAssetProfiles([
        { dataSource, symbol }
      ]);

      const assetProfile =
        assetProfiles[getAssetProfileIdentifier({ dataSource, symbol })];

      if (!assetProfile?.currency) {
        throw new BadRequestException(
          `Asset profile not found for ${symbol} (${dataSource})`
        );
      }

      await this.symbolProfileService.add(
        assetProfile as Prisma.SymbolProfileCreateInput
      );
    }

    await this.dataGatheringService.gatherSymbol({
      dataSource,
      symbol
    });

    try {
      await this.prismaService.watchlistItem.create({
        data: {
          note,
          symbolProfile: {
            connect: {
              dataSource_symbol: { dataSource, symbol }
            }
          },
          targetPrice,
          user: { connect: { id: userId } }
        }
      });
    } catch (error) {
      // A concurrent add of the same asset passed the check in the controller
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new HttpException(
          getReasonPhrase(StatusCodes.CONFLICT),
          StatusCodes.CONFLICT
        );
      }

      throw error;
    }
  }

  public async deleteWatchlistItem({
    dataSource,
    symbol,
    userId
  }: { userId: string } & AssetProfileIdentifier) {
    const symbolProfile = await this.prismaService.symbolProfile.findUnique({
      select: { id: true },
      where: {
        dataSource_symbol: { dataSource, symbol }
      }
    });

    await this.prismaService.watchlistItem.delete({
      where: {
        userId_symbolProfileId: { userId, symbolProfileId: symbolProfile.id }
      }
    });
  }

  @LogPerformance
  public async getWatchlistItems(
    userId: string
  ): Promise<WatchlistResponse['watchlist']> {
    const watchlistItems = await this.prismaService.watchlistItem.findMany({
      select: {
        note: true,
        symbolProfile: {
          select: { currency: true, dataSource: true, symbol: true }
        },
        targetPrice: true
      },
      where: { userId }
    });

    const assetProfileIdentifiers = watchlistItems.map(
      ({ symbolProfile: { dataSource, symbol } }) => {
        return { dataSource, symbol };
      }
    );

    const [assetProfiles, quotes] = await Promise.all([
      this.symbolProfileService.getSymbolProfiles(assetProfileIdentifiers),
      this.dataProviderService.getQuotes({
        items: assetProfileIdentifiers
      })
    ]);

    const watchlist = await Promise.all(
      watchlistItems.map(async ({ note, symbolProfile, targetPrice }) => {
        const { currency, dataSource, symbol } = symbolProfile;

        const assetProfile = assetProfiles.find((profile) => {
          return profile.dataSource === dataSource && profile.symbol === symbol;
        });

        const [allTimeHigh, trends] = await Promise.all([
          this.marketDataService.getMax({
            dataSource,
            symbol
          }),
          this.benchmarkService.getBenchmarkTrends({ dataSource, symbol })
        ]);

        const performancePercent =
          this.benchmarkService.calculateChangeInPercentage(
            allTimeHigh?.marketPrice,
            quotes[getAssetProfileIdentifier({ dataSource, symbol })]
              ?.marketPrice
          );

        return {
          currency,
          dataSource,
          note,
          symbol,
          targetPrice,
          marketCondition:
            this.benchmarkService.getMarketCondition(performancePercent),
          name: assetProfile?.name,
          performances: {
            allTimeHigh: {
              date: allTimeHigh?.date,
              performancePercent:
                this.benchmarkService.getPerformancePercentFromAllTimeHigh(
                  performancePercent
                )
            }
          },
          trend50d: trends.trend50d,
          trend200d: trends.trend200d
        };
      })
    );

    return watchlist.sort((a, b) => {
      return (a.name ?? '').localeCompare(b.name ?? '');
    });
  }

  public async hasWatchlistItem({
    dataSource,
    symbol,
    userId
  }: { userId: string } & AssetProfileIdentifier): Promise<boolean> {
    const assetProfile = await this.prismaService.symbolProfile.findFirst({
      where: {
        dataSource,
        symbol,
        watchedBy: { some: { userId } }
      }
    });

    return !!assetProfile;
  }
}
