import type { Benchmark } from '@ghostfolio/common/interfaces';

export interface BenchmarkItem extends Benchmark {
  currency?: string;
  note?: string | null;
  targetPrice?: number | null;
}
