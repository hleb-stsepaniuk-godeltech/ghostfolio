import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CreateWatchlistItemDto } from './create-watchlist-item.dto';

describe('CreateWatchlistItemDto', () => {
  const getErrors = (body: Record<string, unknown>) => {
    return validateSync(
      plainToInstance(CreateWatchlistItemDto, {
        dataSource: 'YAHOO',
        symbol: 'AAPL',
        ...body
      })
    ).map(({ property }) => {
      return property;
    });
  };

  it('accepts an item without target price and note', () => {
    expect(getErrors({})).toEqual([]);
  });

  it('accepts null target price and note', () => {
    expect(getErrors({ note: null, targetPrice: null })).toEqual([]);
  });

  it('accepts a positive target price', () => {
    expect(getErrors({ targetPrice: 0.01 })).toEqual([]);
  });

  it('rejects a target price of 0', () => {
    expect(getErrors({ targetPrice: 0 })).toEqual(['targetPrice']);
  });

  it('rejects a negative target price', () => {
    expect(getErrors({ targetPrice: -1 })).toEqual(['targetPrice']);
  });

  it('rejects a target price that is not a number', () => {
    expect(getErrors({ targetPrice: '100' })).toEqual(['targetPrice']);
  });

  it('accepts a note of 500 characters', () => {
    expect(getErrors({ note: 'a'.repeat(500) })).toEqual([]);
  });

  it('rejects a note longer than 500 characters', () => {
    expect(getErrors({ note: 'a'.repeat(501) })).toEqual(['note']);
  });

  it('rejects a note that is not a string', () => {
    expect(getErrors({ note: 1 })).toEqual(['note']);
  });
});
