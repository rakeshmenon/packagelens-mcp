import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { httpGet } from "../http.js";

export async function search(query: string, size: number): Promise<{ total: number; results: PackageResult[] }>{
  const url = new URL("https://packagist.org/search.json");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("per_page", String(size));
  const res = await httpGet(url.toString(), { retries: 1 });
  if (!res.ok) throw new Error(`packagist search failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { total?: number; results?: { name: string; description?: string; repository?: string; homepage?: string }[] };
  const results: PackageResult[] = (data.results ?? []).map(r => ({ name: r.name, version: "", description: r.description, links: { repository: r.repository, homepage: r.homepage }, score: 0 }));
  return { total: data.total ?? results.length, results };
}

export async function readme(name: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>{
  const url = `https://packagist.org/packages/${encodeURIComponent(name)}.json`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`packagist package failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { package?: { name: string; description?: string; repository?: string; versions?: Record<string, { version?: string; description?: string; homepage?: string; source?: { url?: string } }> } };
  const pkg = data.package;
  if (!pkg) throw new Error("Package not found");
  const versions = pkg.versions ?? {};
  const versionKeys = Object.keys(versions).sort((a, b) => (a < b ? 1 : -1));
  const latestVersion = versionKeys.length > 0 ? versionKeys[0] : undefined;
  const latest = latestVersion ? versions[latestVersion] : undefined;
  return { name: pkg.name, version: latestVersion, readme: latest?.description ?? pkg.description, repository: latest?.source?.url ?? pkg.repository, homepage: latest?.homepage };
}

export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }>{
  const url = `https://packagist.org/packages/${encodeURIComponent(name)}.json`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`packagist versions failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { package?: { versions?: Record<string, { time?: string; version?: string }> } };
  const map = data.package?.versions ?? {};
  const list: PackageVersion[] = Object.entries(map).map(([ver, meta]) => ({ version: ver, date: meta.time ?? new Date(0).toISOString() }));
  list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  if (opts?.since) {
    const since = new Date(opts.since);
    if (!isNaN(since.getTime())) {
      for (let i = list.length - 1; i >= 0; i--) if (new Date(list[i].date) < since) list.splice(i, 1);
    }
  }
  if (opts?.limit && opts.limit > 0) list.splice(opts.limit);
  return { name, versions: list };
}

export async function dependencies(name: string, version?: string): Promise<{ name: string; version?: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }>{
  const url = `https://packagist.org/packages/${encodeURIComponent(name)}.json`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`packagist package failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { package?: { versions?: Record<string, { require?: Record<string, string>; "require-dev"?: Record<string, string> }> } };
  const versions = data.package?.versions ?? {};
  let chosenVer: string | undefined;
  if (version && versions[version]) {
    chosenVer = version;
  } else {
    const keys = Object.keys(versions).sort((a, b) => (a < b ? 1 : -1));
    chosenVer = keys.length > 0 ? keys[0] : undefined;
  }
  const meta = chosenVer ? versions[chosenVer] : undefined;
  const deps: DependencyInfo[] = Object.entries(meta?.require ?? {}).map(([n, v]) => ({ name: n, version: v }));
  const dev: DependencyInfo[] = Object.entries(meta?.["require-dev"] ?? {}).map(([n, v]) => ({ name: n, version: v }));
  return { name, version: chosenVer, dependencies: deps, devDependencies: dev };
}

export async function downloads(name: string, period: "day" | "week" | "month"): Promise<{ downloads: number; package: string }>{
  const url = `https://packagist.org/packages/${encodeURIComponent(name)}.json`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`packagist stats failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { package?: { downloads?: { total?: number; monthly?: number; daily?: number } } };
  const d = data.package?.downloads;
  let downloads = 0;
  if (period === "day") downloads = d?.daily ?? 0;
  else if (period === "month") downloads = d?.monthly ?? 0;
  else if (period === "week") downloads = (d?.daily ?? 0) * 7;
  return { downloads, package: name };
}
