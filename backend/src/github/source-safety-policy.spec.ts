import { SourceSafetyPolicy } from './source-safety-policy';

describe('SourceSafetyPolicy', () => {
  const policy = new SourceSafetyPolicy(40_000);

  it.each([
    ['.env', 'sensitive_path'],
    ['config/.env.production', 'sensitive_path'],
    ['certificates/application.pem', 'sensitive_path'],
    ['keys/deploy.key', 'sensitive_path'],
    ['.aws/credentials', 'sensitive_path'],
    ['node_modules/pkg/index.js', 'generated_or_vendor'],
    ['vendor/lib/file.go', 'generated_or_vendor'],
    ['dist/index.js', 'generated_or_vendor'],
    ['image.png', 'binary'],
  ])('excludes %s as %s', (path, reason) => {
    expect(policy.classify(path, 12)).toBe(reason);
  });

  it('excludes oversized files before fetching their contents', () => {
    expect(policy.classify('src/large.ts', 40_001)).toBe('too_large');
  });

  it('excludes high-confidence secrets without returning their value', () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyzABCDEF123456';
    expect(
      policy.classify('src/config.ts', 100, `const key = '${secret}'`),
    ).toBe('suspected_secret');
  });

  it('keeps ordinary README, manifest, and source files eligible', () => {
    expect(policy.classify('README.md', 100, '# Project')).toBeNull();
    expect(policy.classify('package.json', 100, '{"name":"app"}')).toBeNull();
    expect(
      policy.classify('src/main.ts', 100, 'export const run = () => 1'),
    ).toBeNull();
  });
});
