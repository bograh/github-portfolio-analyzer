import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'languageFilterArray' })
export class LanguageFilterArrayConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value) || value.length === 0) return false;
    const filters: unknown[] = value;

    const validItems = filters.every(
      (item) =>
        item === null || (typeof item === 'string' && item.trim().length > 0),
    );
    if (!validItems) return false;

    const normalized = filters.map((item) =>
      typeof item === 'string' ? item : '__NULL_LANGUAGE__',
    );
    return new Set(normalized).size === filters.length;
  }

  defaultMessage(): string {
    return 'languages must be a non-empty array of unique language names or null';
  }
}
