import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { httpGet } from "../http.js";

export async function search(query: string, size: number): Promise<{ total: number; results: PackageResult[] }>{
  const url = new URL("https://rubygems.org/api/v1/search.json");
  url.searchParams.set("query", query.trim());
  const res = await httpGet(url.toString(), { retries: 1 });
  if (!res.ok) throw new Error(`rubygems search failed: ${res.status} ${res.statusText}`);
  type Gem = { name: string; version: string; info?: string; homepage_uri?: string; project_uri?: string; source_code_uri?: string; downloads?: number };
  const data = (await res.json()) as Gem[];
  const limited = data.slice(0, size);
  return {
    total: data.length,
    results: limited.map<PackageResult>(g => ({
      name: g.name,
      version: g.version,
      description: g.info,
      links: { npm: g.project_uri, homepage: g.homepage_uri, repository: g.source_code_uri },
      score: 0,
    })),
  };
}

export async function readme(name: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>{
  const url = `https://rubygems.org/api/v1/gems/${encodeURIComponent(name)}.json`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`rubygems gem fetch failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { name?: string; version?: string; info?: string; homepage_uri?: string; source_code_uri?: string };
  return { name: data.name ?? name, version: data.version, readme: data.info, homepage: data.homepage_uri, repository: data.source_code_uri };
}

export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }>{
  const res = await httpGet(`https://rubygems.org/api/v1/versions/${encodeURIComponent(name)}.json`, { retries: 1 });
  if (!res.ok) throw new Error(`rubygems versions failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { number?: string; created_at?: string }[];
  let list: PackageVersion[] = (data ?? []).filter(Boolean).map(v => ({ version: v.number ?? "", date: v.created_at ?? new Date(0).toISOString() }));
  if (opts?.since) {
    const since = new Date(opts.since);
    if (!isNaN(since.getTime())) list = list.filter(v => new Date(v.date) >= since);
  }
  if (opts?.limit && opts.limit > 0) list = list.slice(0, opts.limit);
  return { name, versions: list };
}

export async function dependencies(name: string, version?: string): Promise<{ name: string; version?: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }>{
  const res = await httpGet(`https://rubygems.org/api/v1/gems/${encodeURIComponent(name)}.json`, { retries: 1 });
  if (!res.ok) throw new Error(`rubygems gem failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { version?: string; dependencies?: { runtime?: { name: string; requirements: string }[]; development?: { name: string; requirements: string }[] } };
  return {
    name,
    version: data.version ?? version,
    dependencies: (data.dependencies?.runtime ?? []).map(d => ({ name: d.name, version: d.requirements })),
    devDependencies: (data.dependencies?.development ?? []).map(d => ({ name: d.name, version: d.requirements })),
  };
}

export async function downloads(name: string): Promise<{ downloads: number; package: string }>{
  const res = await httpGet(`https://rubygems.org/api/v1/gems/${encodeURIComponent(name)}.json`, { retries: 1 });
  if (!res.ok) throw new Error(`rubygems gem failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { downloads?: number; version_downloads?: number };
  return { downloads: data.version_downloads ?? data.downloads ?? 0, package: name };
}
