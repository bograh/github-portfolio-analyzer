export type ExclusionReason =
  | 'sensitive_path'
  | 'generated_or_vendor'
  | 'binary'
  | 'too_large'
  | 'suspected_secret';

const SENSITIVE_FILENAME = /(^|\/)\.env(?:\.|$)|\.(?:pem|key|p12|pfx|crt)$/i;
const SENSITIVE_PATH = /(^|\/)(?:\.aws|\.ssh|certificates?|secrets?)(?:\/|$)/i;
const GENERATED_OR_VENDOR =
  /(^|\/)(?:node_modules|vendor|dist|build|coverage|\.next)(?:\/|$)/i;
const BINARY_EXTENSION =
  /\.(?:png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|woff2?|ttf|eot|mp3|mp4|mov|exe|dll|so|dylib)$/i;
const SECRET_PATTERN =
  /(?:gh[pousr]_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|(?:api[_-]?key|secret|token)\s*[:=]\s*['"]?[A-Za-z0-9_\-/+=]{20,})/i;

export class SourceSafetyPolicy {
  constructor(private readonly maxBytes: number) {}

  classify(
    path: string,
    size: number,
    content?: string,
  ): ExclusionReason | null {
    if (SENSITIVE_FILENAME.test(path) || SENSITIVE_PATH.test(path)) {
      return 'sensitive_path';
    }
    if (GENERATED_OR_VENDOR.test(path)) return 'generated_or_vendor';
    if (BINARY_EXTENSION.test(path)) return 'binary';
    if (size > this.maxBytes) return 'too_large';
    if (content !== undefined && SECRET_PATTERN.test(content)) {
      return 'suspected_secret';
    }
    return null;
  }
}
