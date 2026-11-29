import type { SystemVersionDto } from '@actiondeck/shared';
import { env } from '../config/env.js';
import { appCache } from '../lib/cache.js';

const VERSION_CACHE_KEY = 'system:version-check';
const VERSION_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

function parseSemver(input: string): ParsedSemver | null {
  const cleaned = input.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) {
    return null;
  }
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
    prerelease: match[4] ?? null,
  };
}

export function isNewerSemver(candidate: string, current: string): boolean {
  const a = parseSemver(candidate);
  const b = parseSemver(current);
  if (!a || !b) {
    return false;
  }

  if (a.major !== b.major) {
    return a.major > b.major;
  }
  if (a.minor !== b.minor) {
    return a.minor > b.minor;
  }
  if (a.patch !== b.patch) {
    return a.patch > b.patch;
  }

  // Stable release is newer than a prerelease of the same version
  if (a.prerelease === null && b.prerelease !== null) {
    return true;
  }
  if (a.prerelease !== null && b.prerelease === null) {
    return false;
  }
  if (a.prerelease !== null && b.prerelease !== null) {
    return a.prerelease.localeCompare(b.prerelease, undefined, { numeric: true }) > 0;
  }

  return false;
}

interface GithubReleaseApiResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  body?: string | null;
}

export async function getSystemVersionInfo(forceRefresh = false): Promise<SystemVersionDto> {
  const checkedAt = new Date().toISOString();

  if (env.disableUpdateCheck) {
    return {
      currentVersion: env.appVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      publishedAt: null,
      releaseNotes: null,
      checkedAt,
      updateCheckDisabled: true,
      githubRepo: env.githubRepo,
    };
  }

  if (!forceRefresh) {
    const cached = appCache.get<SystemVersionDto>(VERSION_CACHE_KEY);
    if (cached) {
      return cached;
    }
  }

  const fallback: SystemVersionDto = {
    currentVersion: env.appVersion,
    latestVersion: null,
    updateAvailable: false,
    releaseUrl: `https://github.com/${env.githubRepo}/releases`,
    publishedAt: null,
    releaseNotes: null,
    checkedAt,
    updateCheckDisabled: false,
    githubRepo: env.githubRepo,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      `https://api.github.com/repos/${env.githubRepo}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `ActionDeck/${env.appVersion}`,
        },
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      // Gracefully handle 404 (no release published yet) or transient rate limits
      appCache.set(VERSION_CACHE_KEY, fallback, VERSION_CACHE_TTL_MS);
      return fallback;
    }

    const data = (await response.json()) as GithubReleaseApiResponse;
    const rawTag = data.tag_name?.trim() || null;
    const latestVersion = rawTag ? rawTag.replace(/^v/i, '') : null;
    const updateAvailable = latestVersion
      ? isNewerSemver(latestVersion, env.appVersion)
      : false;

    const releaseNotes =
      typeof data.body === 'string' && data.body.trim().length > 0
        ? data.body.trim().slice(0, 1200)
        : null;

    const result: SystemVersionDto = {
      currentVersion: env.appVersion,
      latestVersion,
      updateAvailable,
      releaseUrl: data.html_url ?? fallback.releaseUrl,
      publishedAt: data.published_at ?? null,
      releaseNotes,
      checkedAt,
      updateCheckDisabled: false,
      githubRepo: env.githubRepo,
    };

    appCache.set(VERSION_CACHE_KEY, result, VERSION_CACHE_TTL_MS);
    return result;
  } catch {
    appCache.set(VERSION_CACHE_KEY, fallback, 10 * 60 * 1000);
    return fallback;
  }
}
