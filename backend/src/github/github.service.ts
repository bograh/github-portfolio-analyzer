import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Octokit } from 'octokit';
import { randomUUID } from 'node:crypto';
import { Repo } from '../database/entities/repo.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import {
  type ExclusionReason,
  SourceSafetyPolicy,
} from './source-safety-policy';

// Cap how long we're willing to block waiting for a rate-limit reset.
const MAX_RATE_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMIT_RETRIES = 2;
const REPO_CACHE_TTL_MS = 15 * 60 * 1000;
const REPO_REFRESH_CLAIM_TTL_MS = 5 * 60 * 1000;

interface ListReposOptions {
  page: number;
  perPage: number;
  since?: string;
}

export interface TreeNode {
  path: string;
  type: 'blob' | 'tree';
  size: number;
}

export interface RepoFile {
  path: string;
  content: string;
}

export interface RepoContents {
  readme: string | null;
  manifestFiles: RepoFile[];
  sampledSourceFiles: RepoFile[];
  excludedFiles?: Partial<Record<ExclusionReason, number>>;
}

export interface InstallationAccess {
  selection: 'all' | 'selected' | 'missing';
  installationUrl: string | null;
}

export interface RepoCacheState {
  lastSyncedAt: string | null;
  stale: boolean;
  refreshing: boolean;
}

export interface CachedReposResponse {
  repos: Repo[];
  hasMore: boolean;
  sync: RepoCacheState;
}

export interface RepoRefreshResult {
  count: number;
  lastSyncedAt: string;
}

// Manifest / config files that describe a project's stack and dependencies.
const MANIFEST_FILES = new Set([
  'package.json',
  'go.mod',
  'requirements.txt',
  'pyproject.toml',
  'pom.xml',
  'build.gradle',
  'cargo.toml',
  'gemfile',
  'composer.json',
  'dockerfile',
  'docker-compose.yml',
  'tsconfig.json',
]);

// Common entry-point filenames worth always including.
const ENTRY_POINTS = new Set([
  'main.go',
  'index.ts',
  'index.js',
  'main.ts',
  'main.py',
  'app.py',
  'main.rs',
  'application.java',
  'app.tsx',
  'server.ts',
]);

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.rb',
  '.c',
  '.cpp',
  '.cs',
  '.php',
]);

const MAX_SAMPLED_SOURCE_FILES = 8;
// Skip huge blobs to protect the LLM context budget (~40KB per file).
const MAX_FILE_BYTES = 40_000;

@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);

  constructor(
    @InjectRepository(Repo)
    private readonly repoRepo: Repository<Repo>,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
    private readonly config: ConfigService,
  ) {}

  private cacheState(connection: GithubConnection): RepoCacheState {
    const now = Date.now();
    const lastSyncedAt = connection.lastRepoSyncAt;
    const refreshStartedAt = connection.repoSyncStartedAt;
    return {
      lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
      stale:
        lastSyncedAt === null ||
        now - lastSyncedAt.getTime() >= REPO_CACHE_TTL_MS,
      refreshing:
        refreshStartedAt !== null &&
        now - refreshStartedAt.getTime() < REPO_REFRESH_CLAIM_TTL_MS,
    };
  }

  async listCachedRepos(
    userId: string,
    page: number,
    perPage: number,
  ): Promise<CachedReposResponse> {
    const connection = await this.connectionRepo.findOne({
      where: { userId },
    });
    if (!connection) {
      throw new NotFoundException('No GitHub connection found');
    }
    const [repos, total] = await this.repoRepo.findAndCount({
      where: { ownerId: userId, available: true },
      order: { pushedAt: 'DESC', githubId: 'DESC' },
      skip: (page - 1) * perPage,
      take: perPage,
    });
    return {
      repos,
      hasMore: page * perPage < total,
      sync: this.cacheState(connection),
    };
  }

  async refreshRepoCache(
    userId: string,
    accessToken: string,
  ): Promise<RepoRefreshResult> {
    const startedAt = new Date();
    const claimToken = randomUUID();
    const cutoff = new Date(startedAt.getTime() - REPO_REFRESH_CLAIM_TTL_MS);
    const claim = await this.connectionRepo
      .createQueryBuilder()
      .update(GithubConnection)
      .set({ repoSyncStartedAt: startedAt, repoSyncToken: claimToken })
      .where('"userId" = :userId', { userId })
      .andWhere(
        '("repoSyncStartedAt" IS NULL OR "repoSyncStartedAt" < :cutoff)',
        { cutoff },
      )
      .execute();
    if (claim.affected !== 1) {
      throw new ConflictException('Repository refresh already in progress');
    }

    try {
      const upstreamRepos = await this.fetchAllRepos(accessToken);
      const completedAt = new Date();
      await this.repoRepo.manager.transaction(async (manager) => {
        const ownedClaim = await manager.findOne(GithubConnection, {
          where: { userId, repoSyncToken: claimToken },
          lock: { mode: 'pessimistic_write' },
        });
        if (!ownedClaim) {
          throw new ConflictException('Repository refresh claim expired');
        }
        await manager.update(Repo, { ownerId: userId }, { available: false });
        if (upstreamRepos.length > 0) {
          await manager.upsert(
            Repo,
            upstreamRepos.map((repo) => ({
              ...repo,
              ownerId: userId,
              available: true,
            })),
            { conflictPaths: ['ownerId', 'githubId'] },
          );
        }
        await manager.update(
          GithubConnection,
          { userId, repoSyncToken: claimToken },
          {
            lastRepoSyncAt: completedAt,
            repoSyncStartedAt: null,
            repoSyncToken: null,
          },
        );
      });
      return {
        count: upstreamRepos.length,
        lastSyncedAt: completedAt.toISOString(),
      };
    } catch (error) {
      await this.connectionRepo.update(
        { userId, repoSyncToken: claimToken },
        { repoSyncStartedAt: null, repoSyncToken: null },
      );
      throw error;
    }
  }

  private async fetchAllRepos(accessToken: string): Promise<Partial<Repo>[]> {
    const repos: Partial<Repo>[] = [];
    for (let page = 1; ; page += 1) {
      const result = await this.listRepos(accessToken, {
        page,
        perPage: 100,
      });
      repos.push(...result.repos);
      if (!result.hasMore) {
        return repos;
      }
    }
  }

  /**
   * Run an Octokit call, retrying on a primary rate-limit (403 with
   * `x-ratelimit-remaining: 0`) by waiting until the reset time reported by
   * GitHub (bounded by MAX_RATE_LIMIT_WAIT_MS).
   */
  private async withRateLimitRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (caught) {
        const error =
          caught instanceof Error ? caught : new Error(String(caught));
        const waitMs = this.rateLimitWaitMs(error);
        if (waitMs === null || attempt >= MAX_RATE_LIMIT_RETRIES) {
          throw error;
        }
        this.logger.warn(
          `GitHub rate limit hit; waiting ${Math.round(waitMs / 1000)}s before retry ${attempt + 1}/${MAX_RATE_LIMIT_RETRIES}`,
        );
        await sleep(waitMs);
      }
    }
  }

  /** Returns ms to wait for a rate-limited error, or null if not rate-limited. */
  private rateLimitWaitMs(error: unknown): number | null {
    const err = error as {
      status?: number;
      response?: { headers?: Record<string, string> };
    };
    if (err.status !== 403 && err.status !== 429) return null;

    const headers = err.response?.headers ?? {};
    if (headers['x-ratelimit-remaining'] !== '0') return null;

    const reset = Number(headers['x-ratelimit-reset']);
    if (!Number.isFinite(reset)) return null;

    const waitMs = reset * 1000 - Date.now();
    if (waitMs <= 0) return 0;
    return Math.min(waitMs, MAX_RATE_LIMIT_WAIT_MS);
  }

  async listRepos(
    accessToken: string,
    options: ListReposOptions,
  ): Promise<{
    repos: Partial<Repo>[];
    hasMore: boolean;
    allBeforeSince: boolean;
  }> {
    const { page, perPage, since } = options;
    const perPageActual = Math.min(perPage, 100);
    const octokit = new Octokit({ auth: accessToken });

    const response = await this.withRateLimitRetry(() =>
      octokit.request('GET /user/repos', {
        per_page: perPageActual,
        page,
        sort: 'pushed',
        direction: 'desc',
        visibility: 'all',
        affiliation: 'owner,collaborator,organization_member',
      }),
    );

    const sinceDate = since ? new Date(since) : null;
    const repos = response.data;
    const hasMore = repos.length === perPageActual;

    const mapped = repos.map((repo) => ({
      githubId: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description ?? undefined,
      language: repo.language ?? undefined,
      size: repo.size,
      stargazersCount: repo.stargazers_count,
      fork: repo.fork,
      archived: repo.archived,
      private: repo.private,
      pushedAt: repo.pushed_at ? new Date(repo.pushed_at) : undefined,
    }));

    if (!sinceDate) {
      return { repos: mapped, hasMore, allBeforeSince: false };
    }

    const filtered = mapped.filter(
      (repo) => repo.pushedAt && repo.pushedAt >= sinceDate,
    );
    const allBeforeSince =
      filtered.length === 0 &&
      mapped.length > 0 &&
      mapped[mapped.length - 1].pushedAt !== undefined &&
      mapped[mapped.length - 1].pushedAt! < sinceDate;

    return {
      repos: filtered,
      hasMore: hasMore && !allBeforeSince,
      allBeforeSince,
    };
  }

  async getInstallationAccess(
    accessToken: string,
  ): Promise<InstallationAccess> {
    const octokit = new Octokit({ auth: accessToken });
    const response = await this.withRateLimitRetry(() =>
      octokit.request('GET /user/installations', { per_page: 100 }),
    );
    const selections = response.data.installations.map(
      (installation) => installation.repository_selection,
    );

    return {
      selection:
        selections.length === 0
          ? 'missing'
          : selections.every((selection) => selection === 'all')
            ? 'all'
            : 'selected',
      installationUrl:
        this.config.get<string>('GITHUB_APP_INSTALL_URL') ?? null,
    };
  }

  /**
   * Fetch the recursive file tree of a repo's default branch (one API call).
   */
  async fetchFileTree(
    accessToken: string,
    owner: string,
    repo: string,
  ): Promise<TreeNode[]> {
    const octokit = new Octokit({ auth: accessToken });

    const repoInfo = await this.withRateLimitRetry(() =>
      octokit.request('GET /repos/{owner}/{repo}', { owner, repo }),
    );
    const defaultBranch = repoInfo.data.default_branch;

    const tree = await this.withRateLimitRetry(() =>
      octokit.request('GET /repos/{owner}/{repo}/git/trees/{tree_sha}', {
        owner,
        repo,
        tree_sha: defaultBranch,
        recursive: '1',
      }),
    );

    return tree.data.tree
      .filter(
        (node): node is typeof node & { path: string; type: string } =>
          typeof node.path === 'string' &&
          (node.type === 'blob' || node.type === 'tree'),
      )
      .map((node) => ({
        path: node.path,
        type: node.type as 'blob' | 'tree',
        size: node.size ?? 0,
      }));
  }

  /**
   * Fetch a single file's decoded UTF-8 content. Returns null if the path is
   * missing or is not a regular file.
   */
  async fetchFileContent(
    accessToken: string,
    owner: string,
    repo: string,
    path: string,
  ): Promise<string | null> {
    const octokit = new Octokit({ auth: accessToken });

    try {
      const response = await this.withRateLimitRetry(() =>
        octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
          owner,
          repo,
          path,
        }),
      );

      const data = response.data;
      if (Array.isArray(data) || data.type !== 'file' || !data.content) {
        return null;
      }

      return Buffer.from(data.content, 'base64').toString('utf-8');
    } catch {
      return null;
    }
  }

  /**
   * Deep-read strategy (PRD §9): always include README + manifest/config files
   * + entry points, then sample the largest remaining source files. Avoids
   * dumping the whole repo into the prompt.
   */
  async fetchRepoContents(
    accessToken: string,
    owner: string,
    repo: string,
  ): Promise<RepoContents> {
    const tree = await this.fetchFileTree(accessToken, owner, repo);
    const safetyPolicy = new SourceSafetyPolicy(MAX_FILE_BYTES);
    const excludedFiles: Partial<Record<ExclusionReason, number>> = {};
    const exclude = (reason: ExclusionReason) => {
      excludedFiles[reason] = (excludedFiles[reason] ?? 0) + 1;
    };
    const blobs = tree.filter((node) => {
      if (node.type !== 'blob') return false;
      const reason = safetyPolicy.classify(node.path, node.size);
      if (reason) {
        exclude(reason);
        return false;
      }
      return true;
    });

    const readme = await this.fetchReadme(
      accessToken,
      owner,
      repo,
      safetyPolicy,
      exclude,
    );

    const isManifest = (path: string) =>
      MANIFEST_FILES.has(basename(path).toLowerCase());
    const isEntryPoint = (path: string) =>
      ENTRY_POINTS.has(basename(path).toLowerCase());
    const isSource = (path: string) =>
      SOURCE_EXTENSIONS.has(extname(path).toLowerCase());

    const manifestNodes = blobs.filter(
      (n) => isManifest(n.path) || isEntryPoint(n.path),
    );

    // Sample the largest source files that were not already picked as
    // manifests/entry points, preferring shallower (more central) paths on ties.
    const alreadyPicked = new Set(manifestNodes.map((n) => n.path));
    const sourceNodes = blobs
      .filter((n) => isSource(n.path) && !alreadyPicked.has(n.path))
      .sort((a, b) => {
        const depthA = a.path.split('/').length;
        const depthB = b.path.split('/').length;
        if (depthA !== depthB) return depthA - depthB;
        return b.size - a.size;
      })
      .slice(0, MAX_SAMPLED_SOURCE_FILES);

    const manifestFiles = await this.fetchFiles(
      accessToken,
      owner,
      repo,
      manifestNodes.map((n) => n.path),
      safetyPolicy,
      exclude,
    );
    const sampledSourceFiles = await this.fetchFiles(
      accessToken,
      owner,
      repo,
      sourceNodes.map((n) => n.path),
      safetyPolicy,
      exclude,
    );

    return { readme, manifestFiles, sampledSourceFiles, excludedFiles };
  }

  private async fetchReadme(
    accessToken: string,
    owner: string,
    repo: string,
    safetyPolicy: SourceSafetyPolicy,
    exclude: (reason: ExclusionReason) => void,
  ): Promise<string | null> {
    const octokit = new Octokit({ auth: accessToken });
    try {
      const response = await this.withRateLimitRetry(() =>
        octokit.request('GET /repos/{owner}/{repo}/readme', { owner, repo }),
      );
      if (!response.data.content) return null;
      const content = Buffer.from(response.data.content, 'base64').toString(
        'utf-8',
      );
      const reason = safetyPolicy.classify(
        'README.md',
        Buffer.byteLength(content, 'utf8'),
        content,
      );
      if (reason) {
        exclude(reason);
        return null;
      }
      return content;
    } catch {
      return null;
    }
  }

  private async fetchFiles(
    accessToken: string,
    owner: string,
    repo: string,
    paths: string[],
    safetyPolicy: SourceSafetyPolicy,
    exclude: (reason: ExclusionReason) => void,
  ): Promise<RepoFile[]> {
    const files: RepoFile[] = [];
    for (const path of paths) {
      const content = await this.fetchFileContent(
        accessToken,
        owner,
        repo,
        path,
      );
      if (content !== null) {
        const reason = safetyPolicy.classify(
          path,
          Buffer.byteLength(content, 'utf8'),
          content,
        );
        if (reason) {
          exclude(reason);
          continue;
        }
        files.push({ path, content });
      }
    }
    return files;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function basename(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1];
}

function extname(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot);
}
