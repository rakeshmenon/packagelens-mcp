import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { httpGet } from "../http.js";

export async function search(query: string, size: number): Promise<{ total: number; results: PackageResult[] }>{
  const url = new URL("https://crates.io/api/v1/crates");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("per_page", String(size));
  const res = await httpGet(url.toString(), { retries: 1 });
  if (!res.ok) throw new Error(`crates search failed: ${res.status} ${res.statusText}`);
  type Crate = { id: string; name: string; description?: string; max_version?: string; homepage?: string; repository?: string };
  const data = (await res.json()) as { crates: Crate[]; meta?: { total?: number } };
  return {
    total: data.meta?.total ?? data.crates.length,
    results: (data.crates ?? []).map<PackageResult>(c => ({
      name: c.name,
      version: c.max_version ?? "",
      description: c.description,
      links: { homepage: c.homepage, repository: c.repository },
      score: 0,
    })),
  };
}

export async function readme(name: string, version?: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>{
  if (!version) {
    const infoRes = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, { retries: 1 });
    if (!infoRes.ok) throw new Error(`crates crate fetch failed: ${infoRes.status} ${infoRes.statusText}`);
    const info = (await infoRes.json()) as { crate?: { name?: string; max_version?: string; homepage?: string; repository?: string } };
    version = info.crate?.max_version;
    const readmeRes = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}/${encodeURIComponent(version ?? "")}/readme`, { retries: 1 });
    const readmeText = readmeRes.ok ? await readmeRes.text() : undefined;
    return { name: info.crate?.name ?? name, version, readme: readmeText, homepage: info.crate?.homepage, repository: info.crate?.repository };
  }
  const readmeRes = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}/${encodeURIComponent(version)}/readme`, { retries: 1 });
  const readmeText = readmeRes.ok ? await readmeRes.text() : undefined;
  const infoRes = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, { retries: 1 });
  const info = (await infoRes.json()) as { crate?: { homepage?: string; repository?: string } };
  return { name, version, readme: readmeText, homepage: info.crate?.homepage, repository: info.crate?.repository };
}

export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }>{
  const res = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, { retries: 1 });
  if (!res.ok) throw new Error(`crates versions failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { versions?: { num?: string; created_at?: string }[] };
  let list: PackageVersion[] = (data.versions ?? []).map(v => ({ version: v.num ?? "", date: v.created_at ?? new Date(0).toISOString() }));
  if (opts?.since) {
    const since = new Date(opts.since);
    if (!isNaN(since.getTime())) list = list.filter(v => new Date(v.date) >= since);
  }
  if (opts?.limit && opts.limit > 0) list = list.slice(0, opts.limit);
  return { name, versions: list };
}

export async function dependencies(name: string, version?: string): Promise<{ name: string; version?: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }>{
  if (!version) {
    const infoRes = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, { retries: 1 });
    if (!infoRes.ok) throw new Error(`crates crate failed: ${infoRes.status} ${infoRes.statusText}`);
    const info = (await infoRes.json()) as { crate?: { max_version?: string } };
    version = info.crate?.max_version;
  }
  const res = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}/${encodeURIComponent(version ?? "")}/dependencies`, { retries: 1 });
  if (!res.ok) throw new Error(`crates dependencies failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { dependencies?: { crate_id: string; req: string; kind?: string }[] };
  const runtime = (data.dependencies ?? []).filter(d => d.kind !== "dev").map(d => ({ name: d.crate_id, version: d.req }));
  const dev = (data.dependencies ?? []).filter(d => d.kind === "dev").map(d => ({ name: d.crate_id, version: d.req }));
  return { name, version, dependencies: runtime, devDependencies: dev };
}

export async function downloads(name: string, period: "day" | "week" | "month"): Promise<{ downloads: number; start?: string; end?: string; package: string }>{
  const res = await httpGet(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}/downloads`, { retries: 1 });
  if (!res.ok) throw new Error(`crates downloads failed: ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { version_downloads?: { date: string; downloads: number }[]; meta?: { extra_downloads?: { date: string; downloads: number }[] } };
  const series = data.meta?.extra_downloads ?? [];
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  let days = 7;
  if (period === "day") days = 1; else if (period === "month") days = 30;
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - (days - 1));
  const start = startDate.toISOString().slice(0, 10);
  const sum = series.filter(p => p.date >= start && p.date <= end).reduce((acc, p) => acc + p.downloads, 0);
  return { downloads: sum, start, end, package: name };
}
