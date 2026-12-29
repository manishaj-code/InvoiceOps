import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeEmail } from '../../common/security/email';
import { MAX_PASSWORD_LENGTH } from '../../common/security/password';

export class LoginDto {
  @ApiProperty({ example: 'admin@demo.invoiceops.test' })
  @Transform(({ value }: { value: unknown }) => normalizeEmail(value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  // No minimum beyond 1: the policy applies when a password is set, not here.
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PASSWORD_LENGTH)
  password!: string;
}
