import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';

export const VENDOR_STATES = ['ACTIVE', 'INACTIVE', 'ALL'] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** An empty or null optional value clears the column. */
const optional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** The details a person can edit; all optional. */
class VendorDetailsDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(optional)
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(20)
  gstin?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(40)
  taxRegNo?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'USD' })
  @IsOptional()
  @Transform(optional)
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a three-letter code' })
  currency?: string | null;
}

export class CreateVendorDto extends VendorDetailsDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;
}

export class UpdateVendorDto extends VendorDetailsDto {
  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;
}

export class MergeVendorDto {
  @ApiProperty({ description: 'The vendor that remains' })
  @IsUUID()
  intoId!: string;

  @ApiProperty({ description: 'Must be true: a merge cannot be undone' })
  @Equals(true, { message: 'confirm must be true' })
  confirm!: boolean;
}

export class LinkVendorDto {
  @ApiProperty()
  @IsUUID()
  vendorId!: string;
}

export class ListVendorsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: VENDOR_STATES, default: 'ACTIVE' })
  @IsOptional()
  @IsIn(VENDOR_STATES)
  state?: (typeof VENDOR_STATES)[number];
}

export class SuggestVendorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  gstin?: string;
}
