import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';

interface ListReposOptions {
  page: number;
  perPage: number;
}

interface GitHubRepoResponse {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  size: number;
  stargazers_count: number;
  fork: boolean;
  archived: boolean;
  pushed_at: string | null;
}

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
    const url = `https://api.github.com/user/repos?per_page=${perPageActual}&page=${page}&sort=pushed&direction=desc`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github.v3+json',
      },
    });

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status}`);
    }

    const repos = (await response.json()) as GitHubRepoResponse[];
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
}
