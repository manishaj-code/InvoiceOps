import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trim } from '../../common/http/trim';

export const MAIL_PORTS = [993, 143] as const;
export const MAIL_SECURITY = ['TLS', 'STARTTLS'] as const;
export const MIN_INTERVAL_MINUTES = 5;
export const MAX_INTERVAL_MINUTES = 1440;

/** A host name or an IP address; no scheme, path or port. */
const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$|^[0-9A-Fa-f:]+$/;
/** An address, or `@domain` for everyone at a domain. */
const SENDER = /^([^\s@]+)?@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+)+$/;
// eslint-disable-next-line no-control-regex
const NO_CONTROL_CHARS = /^[^\u0000-\u001f\u007f]+$/;

const lower = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? (value as unknown[]).map((item) =>
        typeof item === 'string' ? item.trim().toLowerCase() : item,
      )
    : value;

export class SaveEmailSettingsDto {
  @ApiProperty({ example: 'imap.gmail.com' })
  @Transform(trim)
  @IsString()
  @MaxLength(253)
  @Matches(HOST, { message: 'host must be a server name or IP address' })
  host!: string;

  @ApiProperty({ enum: MAIL_PORTS })
  @IsIn(MAIL_PORTS)
  port!: (typeof MAIL_PORTS)[number];

  @ApiProperty({ enum: MAIL_SECURITY })
  @IsIn(MAIL_SECURITY)
  security!: (typeof MAIL_SECURITY)[number];

  @ApiProperty({ example: 'invoices@example.com' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  emailAddress!: string;

  @ApiPropertyOptional({
    description:
      'Write-only. Omit to keep the stored one; required when the server or address changes.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password?: string;

  @ApiProperty({ example: 'INBOX' })
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  @Matches(NO_CONTROL_CHARS, { message: 'folder is not a valid folder name' })
  folder!: string;

  @ApiProperty({
    minimum: MIN_INTERVAL_MINUTES,
    maximum: MAX_INTERVAL_MINUTES,
  })
  @IsInt()
  @Min(MIN_INTERVAL_MINUTES)
  @Max(MAX_INTERVAL_MINUTES)
  intervalMinutes!: number;

  @ApiProperty({
    type: [String],
    description: 'Addresses or @domain. Empty: every email is held.',
  })
  @Transform(lower)
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @Matches(SENDER, {
    each: true,
    message: 'allowedSenders must be email addresses or @domain',
  })
  allowedSenders!: string[];
}

export class SetIntakeEnabledDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
