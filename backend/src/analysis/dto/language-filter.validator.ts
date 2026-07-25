import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'languageFilterArray' })
export class LanguageFilterArrayConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (!Array.isArray(value) || value.length === 0) return false;

    const validItems = value.every(
      (item) =>
        item === null ||
        (typeof item === 'string' && item.trim().length > 0),
    );
    if (!validItems) return false;

    const normalized = value.map((item) =>
      item === null ? '__NULL_LANGUAGE__' : item,
    );
    return new Set(normalized).size === value.length;
  }

  defaultMessage(): string {
    return 'languages must be a non-empty array of unique language names or null';
  }
}
