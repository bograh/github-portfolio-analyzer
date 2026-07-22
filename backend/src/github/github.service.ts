import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Octokit } from 'octokit';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';

interface ListReposOptions {
  page: number;
  perPage: number;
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
  constructor(
    @InjectRepository(Repo)
    private readonly repoRepo: Repository<Repo>,
  ) {}

  async listRepos(
    accessToken: string,
    options: ListReposOptions,
  ): Promise<{ repos: Partial<Repo>[]; hasMore: boolean }> {
    const { page, perPage } = options;
    const perPageActual = Math.min(perPage, 100);
    const octokit = new Octokit({ auth: accessToken });

    const response = await octokit.request('GET /user/repos', {
      per_page: perPageActual,
      page,
      sort: 'pushed',
      direction: 'desc',
    });

    const repos = response.data;
    const hasMore = repos.length === perPageActual;

    return {
      repos: repos.map((repo) => ({
        githubId: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        description: repo.description ?? undefined,
        language: repo.language ?? undefined,
        size: repo.size,
        stargazersCount: repo.stargazers_count,
        fork: repo.fork,
        archived: repo.archived,
        pushedAt: repo.pushed_at ? new Date(repo.pushed_at) : undefined,
      })),
      hasMore,
    };
  }

  async fetchAndUpsertRepos(user: User, accessToken: string): Promise<Repo[]> {
    const allRepos: Repo[] = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const { repos } = await this.listRepos(accessToken, { page, perPage });
      if (repos.length === 0) break;

      for (const repoData of repos) {
        let repo: Repo | null = await this.repoRepo.findOne({
          where: { githubId: repoData.githubId },
          relations: { owner: true },
        });

        if (repo) {
          Object.assign(repo, repoData);
          repo.ownerId = user.id;
        } else {
          repo = this.repoRepo.create({
            ...repoData,
            ownerId: user.id,
          } as Repo);
        }

        const saved = await this.repoRepo.save(repo);
        allRepos.push(saved);
      }

      if (repos.length < perPage) break;
      page++;
    }

    return allRepos;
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

    const repoInfo = await octokit.request('GET /repos/{owner}/{repo}', {
      owner,
      repo,
    });
    const defaultBranch = repoInfo.data.default_branch;

    const tree = await octokit.request(
      'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
      { owner, repo, tree_sha: defaultBranch, recursive: '1' },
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
      const response = await octokit.request(
        'GET /repos/{owner}/{repo}/contents/{path}',
        { owner, repo, path },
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
    const blobs = tree.filter(
      (n) => n.type === 'blob' && n.size <= MAX_FILE_BYTES,
    );

    const readme = await this.fetchReadme(accessToken, owner, repo);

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
    );
    const sampledSourceFiles = await this.fetchFiles(
      accessToken,
      owner,
      repo,
      sourceNodes.map((n) => n.path),
    );

    return { readme, manifestFiles, sampledSourceFiles };
  }

  private async fetchReadme(
    accessToken: string,
    owner: string,
    repo: string,
  ): Promise<string | null> {
    const octokit = new Octokit({ auth: accessToken });
    try {
      const response = await octokit.request(
        'GET /repos/{owner}/{repo}/readme',
        { owner, repo },
      );
      if (!response.data.content) return null;
      return Buffer.from(response.data.content, 'base64').toString('utf-8');
    } catch {
      return null;
    }
  }

  private async fetchFiles(
    accessToken: string,
    owner: string,
    repo: string,
    paths: string[],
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
        files.push({ path, content });
      }
    }
    return files;
  }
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
