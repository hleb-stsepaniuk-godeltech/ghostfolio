import {
  AssetProfileIdentifier,
  Benchmark
} from '@ghostfolio/common/interfaces';

export interface WatchlistResponse {
  watchlist: (AssetProfileIdentifier & {
    currency: string;
    marketCondition: Benchmark['marketCondition'];
    name: string;
    note: string | null;
    performances: Benchmark['performances'];
    targetPrice: number | null;
    trend50d: Benchmark['trend50d'];
    trend200d: Benchmark['trend200d'];
  })[];
}
