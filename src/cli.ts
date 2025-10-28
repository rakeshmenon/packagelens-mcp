#!/usr/bin/env node
/**
 * Developer CLI for trying server logic without an MCP client.
 * Supports all ecosystems: npm, pypi, rubygems, crates, packagist, hex
 */
import type { Ecosystem } from "./ecosystems.js";
import { SupportedEcosystems } from "./ecosystems.js";
import * as providers from "./providers.js";
import { extractUsageSnippet } from "./snippet.js";

/** Narrow an arbitrary string to a valid downloads period. */
function isPeriod(x: string): x is "day" | "week" | "month" {
  return x === "day" || x === "week" || x === "month";
}

/** Narrow an arbitrary string to a valid ecosystem. */
function isEcosystem(x: string): x is Ecosystem {
  return SupportedEcosystems.includes(x as Ecosystem);
}

/**
 * Run the demo CLI.
 */
export async function run(argv: string[] = process.argv): Promise<void> {
  const [cmd, ...rest] = argv.slice(2);
  if (!cmd || ["-h", "--help"].includes(cmd)) return help();

  try {
    if (cmd === "search") {
      const ecosystem = rest[0];
      if (!ecosystem || !isEcosystem(ecosystem)) {
        throw new Error(`Usage: search <ecosystem> <query...>\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const query = rest.slice(1).join(" ").trim() || (process.env.QUERY ?? "http client");
      const { total, results } = await providers.searchPackages(ecosystem, query, 10);
      console.log(JSON.stringify({ ecosystem, total, results }, null, 2));
      return;
    }

    if (cmd === "readme") {
      const ecosystem = rest[0];
      const name = rest[1];
      const version = rest[2];
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: readme <ecosystem> <package> [version]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const data = await providers.getRegistryReadme(ecosystem, name, version);
      console.log(`# ${data.name}${data.version ? "@" + data.version : ""} (${ecosystem})`);
      if (data.repository) console.log(`Repository: ${data.repository}`);
      if (data.homepage) console.log(`Homepage: ${data.homepage}`);
      console.log();
      console.log(data.readme ?? "README not available");
      return;
    }

    if (cmd === "info") {
      const ecosystem = rest[0];
      const name = rest[1];
      const version = rest[2];
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: info <ecosystem> <package> [version]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const info = await providers.getRegistryInfo(ecosystem, name, version);
      console.log(JSON.stringify(info, null, 2));
      return;
    }

    if (cmd === "downloads") {
      const ecosystem = rest[0];
      const name = rest[1];
      const raw = rest[2] || (process.env.PERIOD ?? "week");
      const period: "day" | "week" | "month" = isPeriod(raw) ? raw : "week";
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: downloads <ecosystem> <package> [day|week|month]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const dl = await providers.getRegistryDownloads(ecosystem, name, period);
      console.log(JSON.stringify({ ecosystem, ...dl }, null, 2));
      return;
    }

    if (cmd === "snippet") {
      const ecosystem = rest[0];
      const name = rest[1];
      const version = rest[2];
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: snippet <ecosystem> <package> [version]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const meta = await providers.getRegistryReadme(ecosystem, name, version);
      const snip = extractUsageSnippet(meta.readme);
      console.log(JSON.stringify({ ecosystem, name: meta.name, version: meta.version, snippet: snip }, null, 2));
      return;
    }

    if (cmd === "versions") {
      const ecosystem = rest[0];
      const name = rest[1];
      const limit = rest[2] ? parseInt(rest[2], 10) : 20;
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: versions <ecosystem> <package> [limit]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const data = await providers.getRegistryVersions(ecosystem, name, { limit });
      console.log(JSON.stringify({ ecosystem, ...data }, null, 2));
      return;
    }

    if (cmd === "dependencies") {
      const ecosystem = rest[0];
      const name = rest[1];
      const version = rest[2];
      if (!ecosystem || !isEcosystem(ecosystem) || !name) {
        throw new Error(`Usage: dependencies <ecosystem> <package> [version]\nEcosystems: ${SupportedEcosystems.join(", ")}`);
      }
      const data = await providers.getRegistryDependencies(ecosystem, name, version);
      console.log(JSON.stringify({ ecosystem, ...data }, null, 2));
      return;
    }

    if (cmd === "compare") {
      const items: { ecosystem: Ecosystem; name: string }[] = [];
      for (let i = 0; i < rest.length; i += 2) {
        const eco = rest[i];
        const name = rest[i + 1];
        if (!eco || !name) break;
        if (!isEcosystem(eco)) {
          throw new Error(`Invalid ecosystem: ${eco}. Valid: ${SupportedEcosystems.join(", ")}`);
        }
        items.push({ ecosystem: eco, name });
      }
      if (items.length === 0) {
        throw new Error("Usage: compare <eco1> <pkg1> <eco2> <pkg2> ...");
      }
      const comparison = await providers.comparePackagesGeneric(items);
      console.log(JSON.stringify(comparison, null, 2));
      return;
    }

    throw new Error(`Unknown command: ${cmd}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(msg);
    process.exit(1);
  }
}

/** Print CLI help text. */
function help(): void {
  const ecosystems = SupportedEcosystems.join(", ");
  console.log(
    `PackageLens MCP demo CLI - Multi-ecosystem package registry tool

Supported ecosystems: ${ecosystems}

Commands:
  search <ecosystem> <query...>        Search packages
  readme <ecosystem> <pkg> [ver]       Print README for package
  info <ecosystem> <pkg> [ver]         Print enriched info (downloads + GitHub)
  downloads <ecosystem> <pkg> [period] Print downloads (day/week/month)
  snippet <ecosystem> <pkg> [ver]      Extract usage snippet from README
  versions <ecosystem> <pkg> [limit]   List package versions
  dependencies <ecosystem> <pkg> [ver] List package dependencies
  compare <eco1> <pkg1> <eco2> <pkg2>  Compare packages across ecosystems

Examples:
  pnpm demo:search npm react
  pnpm demo:readme pypi requests
  pnpm demo:info rubygems rails
  pnpm demo:downloads crates serde week
  pnpm demo:versions npm typescript 10
  pnpm demo:dependencies hex phoenix
  pnpm demo:compare npm axios pypi requests rubygems httparty
`
  );
}

/* c8 ignore next 3 */
if (!process.env.VITEST) {
  void run();
}
