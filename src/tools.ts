/**
 * Tool definitions and handlers for PackageLens MCP server.
 * Each tool follows the pattern: validate input -> check cache -> execute -> cache result -> return.
 */
import { cacheGet, cacheSet, key } from "./cache.js";
import { SupportedEcosystems, type Ecosystem } from "./ecosystems.js";
import { searchPackages, getRegistryReadme, getRegistryVersions, getRegistryDependencies, getRegistryDownloads, getRegistryInfo, comparePackagesGeneric } from "./providers.js";
import { extractUsageSnippet } from "./snippet.js";

/** Normalize an unknown error into a human-readable message. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export type ToolContent = { type: "text"; text: string };
export type ToolResult = { content: ToolContent[]; isError?: true };

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
  handler: (args: unknown) => Promise<ToolResult>;
};

export const tools: ToolDefinition[] = [
  // Generic, multi-ecosystem tools
  {
    name: "search_packages",
    description: "Search packages across ecosystems (npm, rubygems, crates, pypi).",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems, description: "Package ecosystem (e.g., npm)" },
        query: { type: "string", description: "Search text, e.g. 'react debounce'" },
        size: { type: "number", minimum: 1, maximum: 250, default: 10 },
        from: { type: "number", minimum: 0, default: 0 },
        weights: {
          type: "object",
          properties: {
            quality: { type: "number" },
            popularity: { type: "number" },
            maintenance: { type: "number" },
          },
          additionalProperties: false,
          description: "npm-only ranking weights (quality, popularity, maintenance)",
        },
      },
      required: ["ecosystem", "query"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, query, size = 10, from = 0, weights } = args as { ecosystem: Ecosystem; query: string; size?: number; from?: number; weights?: { quality?: number; popularity?: number; maintenance?: number } };
        const k = key(["search", ecosystem, query, size, from, weights ?? {}]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await searchPackages(ecosystem, query, size, from, weights);
        cacheSet(k, data);
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `search_packages error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_package_readme",
    description: "Get README/description for a package by ecosystem.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
        truncateAt: { type: "number" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version, truncateAt } = args as { ecosystem: Ecosystem; name: string; version?: string; truncateAt?: number };
        const k = key(["pkg_readme", ecosystem, name, version ?? "latest", truncateAt ?? 0]);
        const cached = cacheGet<string>(k);
        if (cached) return { content: [{ type: "text", text: cached }] };
        const data = await getRegistryReadme(ecosystem, name, version);
        const readme = typeof truncateAt === "number" && data.readme ? data.readme.slice(0, truncateAt) : data.readme;
        const metadata = { ecosystem, name: data.name, version: data.version, repository: data.repository, homepage: data.homepage };
        const output = `${JSON.stringify(metadata, null, 2)}\n\n--- README ---\n${readme ?? "README not available"}`;
        cacheSet(k, output, 5 * 60_000);
        return { content: [{ type: "text", text: output }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_package_readme error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_package_info",
    description: "Get enriched package info with weekly downloads and GitHub details (when available).",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
        includeReadme: { type: "boolean", default: false },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version, includeReadme = false } = args as { ecosystem: Ecosystem; name: string; version?: string; includeReadme?: boolean };
        const k = key(["pkg_info", ecosystem, name, version ?? "latest", includeReadme]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const info = await getRegistryInfo(ecosystem, name, version, includeReadme);
        cacheSet(k, info, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(info, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_package_info error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_usage_snippet",
    description: "Extract a likely usage snippet from a package's README across ecosystems.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version } = args as { ecosystem: Ecosystem; name: string; version?: string };
        const data = await getRegistryReadme(ecosystem, name, version);
        const snippet = extractUsageSnippet(data.readme);
        const payload = { ecosystem, name: data.name, version: data.version, snippet };
        return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_usage_snippet error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_package_versions",
    description: "List versions for a package with optional since/limit filters across ecosystems.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        limit: { type: "number", minimum: 1 },
        since: { type: "string" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, limit, since } = args as { ecosystem: Ecosystem; name: string; limit?: number; since?: string };
        const k = key(["reg_versions2", ecosystem, name, limit ?? 0, since ?? ""]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryVersions(ecosystem, name, { limit, since });
        cacheSet(k, data, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_package_versions error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_package_dependencies",
    description: "Get dependencies for a package across ecosystems (depth/includeDev for npm only).",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
        depth: { type: "number", minimum: 1, maximum: 3, description: "npm only" },
        includeDevDependencies: { type: "boolean", description: "npm only" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version, depth, includeDevDependencies } = args as { ecosystem: Ecosystem; name: string; version?: string; depth?: number; includeDevDependencies?: boolean };
        const k = key(["reg_deps2", ecosystem, name, version ?? "latest", depth ?? 0, includeDevDependencies ?? false]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryDependencies(ecosystem, name, version, { depth, includeDevDependencies });
        cacheSet(k, data, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_package_dependencies error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_package_downloads",
    description: "Get downloads for a package across ecosystems (where available).",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        period: { type: "string", enum: ["day", "week", "month"], default: "week" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, period = "week" } = args as { ecosystem: Ecosystem; name: string; period?: "day" | "week" | "month" };
        const k = key(["reg_downloads2", ecosystem, name, period]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryDownloads(ecosystem, name, period);
        cacheSet(k, data, 10 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_package_downloads error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "compare_packages",
    description: "Compare multiple packages across ecosystems (downloads, stars, license, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: { type: "object", properties: { ecosystem: { type: "string", enum: SupportedEcosystems }, name: { type: "string" } }, required: ["ecosystem", "name"], additionalProperties: false },
          minItems: 1,
          maxItems: 10,
          description: "Array of {ecosystem,name} to compare",
        },
      },
      required: ["items"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { items } = args as { items: { ecosystem: Ecosystem; name: string }[] };
        const k = key(["compare2", ...items.map(i => `${i.ecosystem}:${i.name}`).sort()]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await comparePackagesGeneric(items);
        cacheSet(k, data, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `compare_packages error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "search_by_keywords",
    description: "Search packages by keywords with AND/OR operator across ecosystems.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        keywords: { type: "array", items: { type: "string" }, minItems: 1 },
        operator: { type: "string", enum: ["AND", "OR"], default: "AND" },
        size: { type: "number", minimum: 1, maximum: 250, default: 10 },
      },
      required: ["ecosystem", "keywords"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, keywords, operator = "AND", size = 10 } = args as { ecosystem: Ecosystem; keywords: string[]; operator?: "AND" | "OR"; size?: number };
        const query = operator === "AND" ? keywords.join(" ") : keywords.join(" OR ");
        const { total, results } = await searchPackages(ecosystem, query, size, 0);
        const payload = { total, results };
        return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `search_by_keywords error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_registry_readme",
    description: "Get README/description for a package in a specific ecosystem.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
        truncateAt: { type: "number" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version, truncateAt } = args as { ecosystem: Ecosystem; name: string; version?: string; truncateAt?: number };
        const k = key(["reg_readme", ecosystem, name, version ?? "latest"]);
        const cached = cacheGet<unknown>(k) as { name: string; version?: string; readme?: string; repository?: string; homepage?: string } | undefined;
        const data = cached ?? (await getRegistryReadme(ecosystem, name, version));
        if (!cached) cacheSet(k, data, 5 * 60_000);
        const readme = typeof truncateAt === "number" && data.readme ? data.readme.slice(0, truncateAt) : data.readme;
        const metadata = { ecosystem, name: data.name, version: data.version, repository: data.repository, homepage: data.homepage };
        const output = `${JSON.stringify(metadata, null, 2)}\n\n--- README ---\n${readme ?? "README not available"}`;
        return { content: [{ type: "text", text: output }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_registry_readme error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_registry_versions",
    description: "List versions for a package in a specific ecosystem.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name } = args as { ecosystem: Ecosystem; name: string };
        const k = key(["reg_versions", ecosystem, name]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryVersions(ecosystem, name);
        cacheSet(k, data, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_registry_versions error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_registry_dependencies",
    description: "Get dependency info for a package in a specific ecosystem.",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        version: { type: "string" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, version } = args as { ecosystem: Ecosystem; name: string; version?: string };
        const k = key(["reg_deps", ecosystem, name, version ?? "latest"]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryDependencies(ecosystem, name, version);
        cacheSet(k, data, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_registry_dependencies error: ${errorMessage(err)}` }] };
      }
    },
  },
  {
    name: "get_registry_downloads",
    description: "Get downloads for a package in a specific ecosystem (where available).",
    inputSchema: {
      type: "object",
      properties: {
        ecosystem: { type: "string", enum: SupportedEcosystems },
        name: { type: "string" },
        period: { type: "string", enum: ["day", "week", "month"], default: "week" },
      },
      required: ["ecosystem", "name"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      try {
        const { ecosystem, name, period = "week" } = args as { ecosystem: Ecosystem; name: string; period?: "day" | "week" | "month" };
        const k = key(["reg_downloads", ecosystem, name, period]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };
        const data = await getRegistryDownloads(ecosystem, name, period);
        cacheSet(k, data, 10 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify({ ecosystem, ...data }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `get_registry_downloads error: ${errorMessage(err)}` }] };
      }
    },
  },
];
