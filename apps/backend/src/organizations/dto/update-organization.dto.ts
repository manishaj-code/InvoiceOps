import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsLocale,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export const TAX_REGIMES = ['GENERIC', 'IN_GST'] as const;

const CURRENCIES: readonly string[] = Intl.supportedValuesOf('currency');

/** Optional but not nullable. */
const IfPresent = () => ValidateIf((_object, value) => value !== undefined);

export class UpdateOrganizationDto {
  @ApiPropertyOptional({ example: 'USD' })
  @IfPresent()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsIn(CURRENCIES, { message: 'baseCurrency must be an ISO 4217 code' })
  baseCurrency?: string;

  @ApiPropertyOptional({ example: 'en-US' })
  @IfPresent()
  @IsLocale()
  locale?: string;

  // Money columns are NUMERIC(18,2), so more than 2 places cannot be stored.
  @ApiPropertyOptional({ minimum: 0, maximum: 2 })
  @IfPresent()
  @IsInt()
  @Min(0)
  @Max(2)
  moneyScale?: number;

  @ApiPropertyOptional({ example: '0.01', description: 'Decimal string' })
  @IfPresent()
  @Matches(/^\d{1,4}(\.\d{1,4})?$/, {
    message: 'roundingTolerance must be a decimal string from 0 to 9999.9999',
  })
  roundingTolerance?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IfPresent()
  @IsInt()
  @Min(0)
  @Max(100)
  confidenceHigh?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IfPresent()
  @IsInt()
  @Min(0)
  @Max(100)
  confidenceLow?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 60 })
  @IfPresent()
  @IsInt()
  @Min(0)
  @Max(60)
  dateToleranceDays?: number;

  @ApiPropertyOptional()
  @IfPresent()
  @IsBoolean()
  requireSegregation?: boolean;

  @ApiPropertyOptional()
  @IfPresent()
  @IsBoolean()
  requireLineItems?: boolean;

  @ApiPropertyOptional({ enum: TAX_REGIMES })
  @IfPresent()
  @IsIn(TAX_REGIMES)
  taxRegime?: (typeof TAX_REGIMES)[number];
}
