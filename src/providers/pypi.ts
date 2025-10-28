import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { httpGet } from "../http.js";

// Cache for PyPI package list (Simple API)
let packageListCache: { data: { name: string }[]; timestamp: number } | null = null;
const PACKAGE_LIST_CACHE_TTL = 3600000; // 1 hour

// Test helper to clear cache
export function clearPackageListCache(): void {
  packageListCache = null;
}

export async function search(query: string, size: number): Promise<{ total: number; results: PackageResult[] }>{
  const q = query.trim().toLowerCase();
  if (!q) return { total: 0, results: [] };

  // Fetch package list (with caching)
  const now = Date.now();
  if (!packageListCache || now - packageListCache.timestamp > PACKAGE_LIST_CACHE_TTL) {
    const url = "https://pypi.org/simple/";
    const res = await httpGet(url, {
      retries: 1,
      headers: { "Accept": "application/vnd.pypi.simple.v1+json" }
    });
    if (!res.ok) throw new Error(`PyPI simple API failed: ${res.status} ${res.statusText}`);
    const data = (await res.json()) as { projects?: { name: string }[] };
    packageListCache = { data: data.projects ?? [], timestamp: now };
  }

  // Filter by keyword
  const keywords = q.split(/\s+/);
  const matches = packageListCache.data.filter(pkg => {
    const name = pkg.name.toLowerCase();
    return keywords.every(kw => name.includes(kw));
  });

  // Get top N results
  const topMatches = matches.slice(0, size);

  // Fetch metadata for each result (in parallel)
  const results = await Promise.all(
    topMatches.map(async (pkg) => {
      try {
        const metaUrl = `https://pypi.org/pypi/${encodeURIComponent(pkg.name)}/json`;
        const metaRes = await httpGet(metaUrl, { retries: 1, timeoutMs: 5000 });
        if (!metaRes.ok) throw new Error(`PyPI metadata failed: ${metaRes.status}`);
        const meta = (await metaRes.json()) as { info?: { summary?: string; home_page?: string; project_urls?: Record<string, string> } };
        const urls = meta.info?.project_urls ?? {};
        return {
          name: pkg.name,
          version: "",
          description: meta.info?.summary,
          links: {
            repository: urls.Source ?? urls.Repository,
            homepage: meta.info?.home_page ?? urls.Homepage,
          },
          score: 0,
        };
      } catch {
        // If metadata fetch fails, return basic info
        return { name: pkg.name, version: "", description: undefined, links: {}, score: 0 };
      }
    })
  );

  return { total: matches.length, results };
}

export async function readme(name: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>{
  const res = await httpGet(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { retries: 1 });
  if (!res.ok) throw new Error(`pypi package fetch failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { info?: { name?: string; version?: string; summary?: string; description?: string; project_urls?: Record<string, string>; home_page?: string } };
  const info = data.info ?? {};
  const repo = Object.entries(info.project_urls ?? {}).find(([k]) => /source|code|github/i.test(k))?.[1];
  return { name: info.name ?? name, version: info.version, readme: info.description, homepage: info.home_page, repository: repo };
}

export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }>{
  const res = await httpGet(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { retries: 1 });
  if (!res.ok) throw new Error(`pypi versions failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { releases?: Record<string, { upload_time_iso_8601?: string }[]> };
  const list: PackageVersion[] = Object.entries(data.releases ?? {}).map(([ver, files]) => ({
    version: ver,
    date: (files?.[0]?.upload_time_iso_8601) ?? new Date(0).toISOString(),
  }));
  list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  if (opts?.since) {
    const since = new Date(opts.since);
    if (!isNaN(since.getTime())) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (new Date(list[i].date) < since) list.splice(i, 1);
      }
    }
  }
  if (opts?.limit && opts.limit > 0) list.splice(opts.limit);
  return { name, versions: list };
}

export async function dependencies(name: string, version?: string): Promise<{ name: string; version?: string; dependencies: DependencyInfo[] }>{
  const res = await httpGet(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { retries: 1 });
  if (!res.ok) throw new Error(`pypi package failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { info?: { requires_dist?: string[]; version?: string } };
  const reqs = data.info?.requires_dist ?? [];
  const deps: DependencyInfo[] = reqs.map(r => ({ name: r.split(" ")[0], version: r })); // split() always returns array with at least one element
  return { name, version: data.info?.version ?? version, dependencies: deps };
}

export function downloads(): never {
  throw new Error("PyPI downloads are not available via official API");
}
