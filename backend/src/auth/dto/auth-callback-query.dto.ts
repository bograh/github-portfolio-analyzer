import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class AuthCallbackQueryDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  state?: string;
}
