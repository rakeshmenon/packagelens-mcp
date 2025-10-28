import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { httpGet } from "../http.js";

const HEX_API_BASE = "https://hex.pm/api";

// Search packages in Hex.pm registry
export async function search(query: string, size: number): Promise<{ total: number; results: PackageResult[] }> {
  const url = `${HEX_API_BASE}/packages?search=${encodeURIComponent(query)}&sort=recent_downloads`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`Hex search failed: ${res.status} ${res.statusText}`);

  const packages = (await res.json()) as {
    name: string;
    meta?: { description?: string; links?: Record<string, string>; licenses?: string[] };
    releases?: { version: string }[];
    downloads?: { week?: number };
  }[];

  const results: PackageResult[] = packages.slice(0, size).map(pkg => ({
    name: pkg.name,
    version: pkg.releases?.[0]?.version ?? "",
    description: pkg.meta?.description,
    links: {
      homepage: pkg.meta?.links?.Homepage,
      repository: pkg.meta?.links?.GitHub,
    },
    score: pkg.downloads?.week ?? 0,
  }));

  return { total: packages.length, results };
}

// Get package README/description
export async function readme(name: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }> {
  const url = `${HEX_API_BASE}/packages/${encodeURIComponent(name)}`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`Hex package fetch failed: ${res.status} ${res.statusText}`);

  const data = (await res.json()) as {
    name: string;
    releases?: { version: string }[];
    meta?: { description?: string; links?: Record<string, string> };
    docs_html_url?: string;
  };

  return {
    name: data.name,
    version: data.releases?.[0]?.version,
    readme: data.meta?.description,
    repository: data.meta?.links?.GitHub,
    homepage: data.meta?.links?.Homepage ?? data.docs_html_url,
  };
}

// Get package versions
export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }> {
  const url = `${HEX_API_BASE}/packages/${encodeURIComponent(name)}`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`Hex versions failed: ${res.status} ${res.statusText}`);

  const data = (await res.json()) as {
    name: string;
    releases?: { version: string; inserted_at?: string }[];
  };

  let list: PackageVersion[] = (data.releases ?? []).map(rel => ({
    version: rel.version,
    date: rel.inserted_at ?? new Date(0).toISOString(),
  }));

  // Sort newest first
  list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Filter by date if specified
  if (opts?.since) {
    const since = new Date(opts.since);
    if (!isNaN(since.getTime())) {
      list = list.filter(v => new Date(v.date) >= since);
    }
  }

  // Apply limit
  if (opts?.limit && opts.limit > 0) {
    list = list.slice(0, opts.limit);
  }

  return { name, versions: list };
}

// Get package dependencies for a specific version
export async function dependencies(name: string, version?: string): Promise<{ name: string; version?: string; dependencies: DependencyInfo[] }> {
  // If no version specified, get latest
  if (!version) {
    const pkgUrl = `${HEX_API_BASE}/packages/${encodeURIComponent(name)}`;
    const pkgRes = await httpGet(pkgUrl, { retries: 1 });
    if (!pkgRes.ok) throw new Error(`Hex package fetch failed: ${pkgRes.status} ${pkgRes.statusText}`);
    const pkgData = (await pkgRes.json()) as { releases?: { version: string }[] };
    version = pkgData.releases?.[0]?.version;
    if (!version) throw new Error("No releases found for package");
  }

  const url = `${HEX_API_BASE}/packages/${encodeURIComponent(name)}/releases/${encodeURIComponent(version)}`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`Hex release fetch failed: ${res.status} ${res.statusText}`);

  const data = (await res.json()) as {
    version: string;
    requirements?: Record<string, { requirement?: string; optional?: boolean; app?: string }>;
  };

  const deps: DependencyInfo[] = Object.entries(data.requirements ?? {}).map(([depName, depInfo]) => ({
    name: depName,
    version: depInfo.requirement ?? "*",
  }));

  return { name, version: data.version, dependencies: deps };
}

// Get download statistics
export async function downloads(name: string, _period?: "day" | "week" | "month"): Promise<{ downloads: number; start?: string; end?: string; package: string }> {
  const url = `${HEX_API_BASE}/packages/${encodeURIComponent(name)}`;
  const res = await httpGet(url, { retries: 1 });
  if (!res.ok) throw new Error(`Hex downloads failed: ${res.status} ${res.statusText}`);

  const data = (await res.json()) as {
    name: string;
    downloads?: { week?: number };
  };

  // Hex API returns weekly downloads
  return {
    downloads: data.downloads?.week ?? 0,
    package: name,
  };
}
