import { IsBoolean, IsDateString, IsOptional, Validate } from 'class-validator';
import { LanguageFilterArrayConstraint } from './language-filter.validator';

export class StartAnalysisDto {
  @Validate(LanguageFilterArrayConstraint)
  languages!: Array<string | null>;

  @IsOptional()
  @IsDateString()
  since?: string;

  @IsOptional()
  @IsBoolean()
  includePrivate?: boolean;
}
