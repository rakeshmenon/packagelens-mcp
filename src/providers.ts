import type { Ecosystem } from "./ecosystems.js";
import type { PackageResult, PackageVersion, DependencyInfo, PackageComparison } from "./npm.js";
import * as npm from "./providers/npm.js";
import * as rubygems from "./providers/rubygems.js";
import * as crates from "./providers/crates.js";
import * as pypi from "./providers/pypi.js";
import * as packagist from "./providers/packagist.js";
import * as hex from "./providers/hex.js";

export type UnifiedPackageResult = PackageResult & { ecosystem: Ecosystem };
export type UnifiedComparison = PackageComparison & { ecosystem: Ecosystem };

// Provider type
type Provider = {
  search: (query: string, size: number, from?: number, weights?: { quality?: number; popularity?: number; maintenance?: number }) => Promise<{ total: number; results: PackageResult[] }>;
  readme: (name: string, version?: string) => Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>;
  versions: (name: string, opts?: { limit?: number; since?: string }) => Promise<{ name: string; versions: PackageVersion[] }>;
  dependencies: (name: string, version?: string, opts?: { depth?: number; includeDevDependencies?: boolean }) => Promise<{ name: string; version?: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }>;
  downloads: (name: string, period?: "day" | "week" | "month") => Promise<{ downloads: number; start?: string; end?: string; package: string }>;
};

// Lazy provider registry - built on demand to support test spies
function getProvider(ecosystem: Ecosystem): Provider {
  const providers: Record<Ecosystem, Provider> = {
    npm: {
      search: (query: string, size: number, from = 0, weights?: { quality?: number; popularity?: number; maintenance?: number }) => npm.search(query, size, from, weights),
      readme: (name: string, version?: string) => npm.readme(name, version),
      versions: (name: string, opts?: { limit?: number; since?: string }) => npm.versions(name, opts),
      dependencies: (name: string, version?: string, opts?: { depth?: number; includeDevDependencies?: boolean }) => npm.dependencies(name, version, opts),
      downloads: (name: string, period: "day" | "week" | "month" = "week") => npm.downloads(name, period),
    },
    pypi: {
      search: (query: string, size: number) => pypi.search(query, size),
      readme: (name: string) => pypi.readme(name),
      versions: (name: string, opts?: { limit?: number; since?: string }) => pypi.versions(name, opts),
      dependencies: (name: string, version?: string) => pypi.dependencies(name, version),
      downloads: () => pypi.downloads(),
    },
    rubygems: {
      search: (query: string, size: number) => rubygems.search(query, size),
      readme: (name: string) => rubygems.readme(name),
      versions: (name: string, opts?: { limit?: number; since?: string }) => rubygems.versions(name, opts),
      dependencies: (name: string, version?: string) => rubygems.dependencies(name, version),
      downloads: (name: string) => rubygems.downloads(name),
    },
    crates: {
      search: (query: string, size: number) => crates.search(query, size),
      readme: (name: string, version?: string) => crates.readme(name, version),
      versions: (name: string, opts?: { limit?: number; since?: string }) => crates.versions(name, opts),
      dependencies: (name: string, version?: string) => crates.dependencies(name, version),
      downloads: (name: string, period: "day" | "week" | "month" = "week") => crates.downloads(name, period),
    },
    packagist: {
      search: (query: string, size: number) => packagist.search(query, size),
      readme: (name: string) => packagist.readme(name),
      versions: (name: string, opts?: { limit?: number; since?: string }) => packagist.versions(name, opts),
      dependencies: (name: string, version?: string) => packagist.dependencies(name, version),
      downloads: (name: string, period: "day" | "week" | "month" = "week") => packagist.downloads(name, period),
    },
    hex: {
      search: (query: string, size: number) => hex.search(query, size),
      readme: (name: string) => hex.readme(name),
      versions: (name: string, opts?: { limit?: number; since?: string }) => hex.versions(name, opts),
      dependencies: (name: string, version?: string) => hex.dependencies(name, version),
      downloads: (name: string, period?: "day" | "week" | "month") => hex.downloads(name, period),
    },
  };

  const provider = providers[ecosystem];
  if (!provider) {
    throw new Error(`Unsupported ecosystem: ${ecosystem}`);
  }
  return provider;
}

// Public API
export async function searchPackages(
  ecosystem: Ecosystem,
  query: string,
  size = 10,
  from = 0,
  weights?: { quality?: number; popularity?: number; maintenance?: number }
): Promise<{ total: number; results: UnifiedPackageResult[] }> {
  const provider = getProvider(ecosystem);
  const { total, results } = await provider.search(query, size, from, weights);
  return { total, results: results.map(r => ({ ...r, ecosystem })) };
}

export async function getRegistryReadme(
  ecosystem: Ecosystem,
  name: string,
  version?: string
): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }> {
  const provider = getProvider(ecosystem);
  return provider.readme(name, version);
}

export async function getRegistryVersions(
  ecosystem: Ecosystem,
  name: string,
  opts?: { limit?: number; since?: string }
): Promise<{ name: string; versions: PackageVersion[] }> {
  const provider = getProvider(ecosystem);
  return provider.versions(name, opts);
}

export async function getRegistryDependencies(
  ecosystem: Ecosystem,
  name: string,
  version?: string,
  opts?: { depth?: number; includeDevDependencies?: boolean }
): Promise<{ name: string; version?: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }> {
  const provider = getProvider(ecosystem);
  return provider.dependencies(name, version, opts);
}

export async function getRegistryDownloads(
  ecosystem: Ecosystem,
  name: string,
  period: "day" | "week" | "month" = "week"
): Promise<{ downloads: number; start?: string; end?: string; package: string }> {
  const provider = getProvider(ecosystem);
  return provider.downloads(name, period);
}

/** Enriched info combining registry metadata, weekly downloads, and GitHub details where possible. */
export async function getRegistryInfo(
  ecosystem: Ecosystem,
  name: string,
  version?: string,
  includeReadme = false
): Promise<{
  ecosystem: Ecosystem;
  name: string;
  version?: string;
  repository?: string;
  homepage?: string;
  github?: { fullName: string; url: string; stars?: number; forks?: number; license?: string } | undefined;
  downloadsLastWeek?: number;
  readme?: string;
}> {
  const meta = await getRegistryReadme(ecosystem, name, version);
  const dl = await getRegistryDownloads(ecosystem, name, "week").catch(() => ({ downloads: 0, package: name }));

  let gh;
  if (meta.repository) {
    const { fetchGithubRepo } = await import("./github.js");
    gh = await fetchGithubRepo(meta.repository).catch(() => undefined);
  }

  return {
    ecosystem,
    name: meta.name ?? name,
    version: meta.version ?? version,
    repository: gh?.url ?? meta.repository,
    homepage: meta.homepage,
    github: gh,
    downloadsLastWeek: dl.downloads,
    readme: includeReadme ? meta.readme : undefined,
  };
}

/** Compare multiple packages across ecosystems. */
export async function comparePackagesGeneric(
  items: { ecosystem: Ecosystem; name: string }[]
): Promise<(UnifiedComparison & { downloadsLastWeek?: number })[]> {
  const results = await Promise.all(
    items.map(async (item) => {
      try {
        const info = await getRegistryInfo(item.ecosystem, item.name);
        return {
          ecosystem: item.ecosystem,
          name: info.name,
          version: info.version,
          repository: info.repository,
          homepage: info.homepage,
          stars: info.github?.stars,
          forks: info.github?.forks,
          license: info.github?.license,
          downloadsLastWeek: info.downloadsLastWeek,
        };
      } catch (e) {
        return {
          ecosystem: item.ecosystem,
          name: item.name,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    })
  );

  return results;
}
