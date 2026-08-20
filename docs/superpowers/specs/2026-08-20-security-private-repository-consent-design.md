# Security and Private Repository Consent Design

## Goal

Harden authentication and secret handling, and require a separate, revocable opt-in before private repository source code can be analyzed by an LLM.

## Authentication

The GitHub login endpoint generates a cryptographically random OAuth state value. It stores the state in a short-lived, HTTP-only, secure-in-production, SameSite=Lax cookie and includes it in the GitHub authorization URL. The callback requires both `code` and `state`, compares the returned value to the cookie with a timing-safe comparison, clears the state cookie after use, and rejects missing, expired, reused, or mismatched state.

JWT signing and GitHub-token encryption use independent required configuration values. `JWT_SECRET` is a high-entropy signing secret. `TOKEN_ENCRYPTION_KEY` is a base64-encoded 32-byte AES-256 key; startup validation rejects other lengths or encodings. Encrypted values use a versioned envelope so a future key ring can decrypt old records while new records use the current key. The first version is `v1:<iv>:<ciphertext>:<tag>`.

`POST /auth/logout` clears the JWT cookie. Existing seven-day JWT expiry remains, while explicit revocation is limited to clearing the current browser session; server-side session storage is outside this scope.

## Private Repository Consent

Each user has one consent record containing `privateAnalysisEnabled`, `acceptedAt`, and `policyVersion`. The default is disabled. Authenticated endpoints expose current consent, grant the current policy version, and revoke consent. Grant and revoke operations are idempotent.

Repository metadata remains visible because it is already obtained through the GitHub connection. Pass 1 excludes private repositories unless consent is active. The frontend shows private repositories as excluded, explains that selected source files are sent to the configured AI provider, and provides an explicit enable/revoke control. Revocation blocks future private analysis but preserves historical analyses and exports.

The start-analysis response includes public/private selected counts. Requests that attempt to include private repositories without consent fail with a stable validation code rather than silently expanding scope.

## Source Safety Policy

Deep-read collection applies one centralized path-and-content policy before any content enters an LLM prompt. It excludes dotenv files, credential/config secrets, private keys and certificates, common cloud credential files, dependency/vendor directories, generated/build output, binary files, and files above the configured byte limit. A high-confidence secret detector excludes matching files without logging or returning the matched value.

Collection returns exclusion counts grouped by non-sensitive reason. Logs may include repository ID, path category, and counts, but never source contents, tokens, secret matches, or private repository names at info level.

## Error Handling and Compatibility

Configuration errors fail at startup with actionable variable names. Existing encrypted tokens without the `v1` prefix are treated as legacy ciphertext and remain decryptable during the migration window; the next successful OAuth connection rewrites them in the versioned format.

Existing users receive a disabled consent record through a migration-safe default. Public-only analysis continues without additional interaction.

## Testing

Unit tests cover OAuth state creation, match, mismatch, expiry, reuse prevention, cookie clearing, strict key validation, encryption compatibility, logout, and consent transitions. Service tests prove private repositories are excluded by default and included only after consent. Source-policy tests use synthetic files and assert that secret values never appear in results or logs. Frontend tests cover the separate opt-in, revoke flow, explanatory copy, and repository eligibility states.
