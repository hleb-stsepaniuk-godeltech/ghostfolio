import { SYMBOL_MAXIMUM_LENGTH } from '@ghostfolio/common/config';
import { DataSource } from '@ghostfolio/prisma/enums';

import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength
} from 'class-validator';

export class CreateWatchlistItemDto {
  @IsEnum(DataSource)
  dataSource: DataSource;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @IsString()
  @MaxLength(SYMBOL_MAXIMUM_LENGTH)
  symbol: string;

  @IsNumber()
  @IsOptional()
  @IsPositive()
  targetPrice?: number | null;
}
