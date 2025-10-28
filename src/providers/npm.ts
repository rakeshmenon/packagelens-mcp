import type { PackageResult, PackageVersion, DependencyInfo } from "../npm.js";
import { searchNpm, getReadme, getPackageVersions, getPackageDependencies } from "../npm.js";
import { downloadsLast } from "../downloads.js";

export async function search(
  query: string,
  size: number,
  from: number,
  weights?: { quality?: number; popularity?: number; maintenance?: number }
): Promise<{ total: number; results: PackageResult[] }>{
  const { total, results } = await searchNpm(query, size, from, weights);
  return { total, results };
}

export async function readme(name: string, version?: string): Promise<{ name: string; version?: string; readme?: string; repository?: string; homepage?: string }>{
  return getReadme(name, version);
}

export async function versions(name: string, opts?: { limit?: number; since?: string }): Promise<{ name: string; versions: PackageVersion[] }>{
  return getPackageVersions(name, opts?.limit, opts?.since);
}

export async function dependencies(name: string, version?: string, opts?: { depth?: number; includeDevDependencies?: boolean }): Promise<{ name: string; version: string; dependencies: DependencyInfo[]; devDependencies?: DependencyInfo[] }>{
  const depth = opts?.depth;
  const includeDev = opts?.includeDevDependencies;
  return getPackageDependencies(name, version, depth, includeDev);
}

export async function downloads(name: string, period: "day" | "week" | "month"): Promise<{ downloads: number; start: string; end: string; package: string }>{
  return downloadsLast(period, name);
}

