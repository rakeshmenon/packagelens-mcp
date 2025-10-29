/**
 * Tool definitions and handlers for PackageLens MCP server.
 * Each tool follows the pattern: validate input -> check cache -> execute -> cache result -> return.
 */
import { cacheGet, cacheSet, key } from "./cache.js";
import { SupportedEcosystems, type Ecosystem } from "./ecosystems.js";
import { searchPackages, getRegistryReadme, getRegistryVersions, getRegistryDependencies, getRegistryDownloads, getRegistryInfo, comparePackagesGeneric } from "./providers.js";
import { extractUsageSnippet } from "./snippet.js";
import { detectEcosystem, getLikelyEcosystemsWithMeta } from "./ecosystem-detector.js";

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
export type ToolResult = {
  content: ToolContent[];
  isError?: true;
  _meta?: Record<string, unknown>;
};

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
  {
    name: "smart_search",
    description: "Search for packages with automatic ecosystem detection OR explicit specification via ecosystem parameter. CRITICAL RULES: (1) If a previous search in this conversation returned results from ONE ecosystem (e.g., npm), you MUST use that SAME ecosystem parameter for ALL follow-up searches. (2) Do NOT search multiple ecosystems unless the user EXPLICITLY asks to compare ecosystems. (3) Do NOT add language keywords (Python, Rust, etc.) to follow-up queries - just use the ecosystem parameter. (4) When response includes 'suggestion' field, follow it exactly.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query (e.g., 'react hooks', 'async runtime', 'HTTP client')" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem (npm, pypi, rubygems, crates, packagist, hex). Use this to maintain consistency across searches." },
        packageName: { type: "string", description: "Optional specific package name for better ecosystem detection" },
        size: { type: "number", minimum: 1, maximum: 50, default: 10, description: "Max results per ecosystem" },
      },
      required: ["query"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { query, ecosystem, packageName, size = 10 } = args as { query: string; ecosystem?: Ecosystem; packageName?: string; size?: number };
      try {
        const k = key(["smart_search", query, ecosystem, packageName, size]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        // If explicit ecosystem provided, use it
        let ecosystems: Ecosystem[];
        let detectionMethod: "explicit" | "query" | "codebase" | "none";
        let manifestFiles: string[] | undefined;

        if (ecosystem) {
          ecosystems = [ecosystem];
          detectionMethod = "explicit";
        } else {
          // Detect likely ecosystems with metadata
          const detection = getLikelyEcosystemsWithMeta(query + (packageName ? " " + packageName : ""), process.cwd());
          ecosystems = detection.ecosystems;
          detectionMethod = detection.detectionMethod;
          manifestFiles = detection.manifestFiles;
        }

        // If no ecosystems detected, ask user for clarification
        if (ecosystems.length === 0) {
          return {
            content: [{
              type: "text",
              text: JSON.stringify({
                query,
                message: "Could not determine which package ecosystem to search. Please specify the language or ecosystem in your query.",
                suggestions: [
                  "Add 'JavaScript', 'TypeScript', 'js', or 'npm' for npm packages",
                  "Add 'Python' or 'py' for PyPI packages",
                  "Add 'Ruby' or 'gem' for RubyGems",
                  "Add 'Rust' or 'cargo' for Crates.io",
                  "Add 'PHP' or 'composer' for Packagist",
                  "Add 'Elixir' for Hex packages",
                ],
                examples: [
                  `"${query} for Python"`,
                  `"${query} in JavaScript"`,
                  `"Rust ${query}"`,
                ],
              }, null, 2),
            }],
          };
        }

        // Search across detected ecosystems
        const results = await Promise.allSettled(
          ecosystems.map(eco => searchPackages(eco, query, size, 0))
        );

        const aggregated = results
          .map((result, idx) => {
            if (result.status === "fulfilled") {
              return { ecosystem: ecosystems[idx], ...result.value };
            }
            return { ecosystem: ecosystems[idx], total: 0, results: [], error: String(result.reason) };
          })
          .filter(r => r.total > 0 || r.error);

        // Build context hint based on detection method
        let contextHint = "";
        let suggestionText = "";
        if (detectionMethod === "explicit") {
          contextHint = `Using explicitly specified ecosystem: ${ecosystems[0]}`;
        } else if (detectionMethod === "codebase") {
          contextHint = `Detected ${ecosystems[0]} from project files (${manifestFiles?.join(", ")}). REQUIRED: Use ecosystem="${ecosystems[0]}" in ALL follow-up queries.`;
          suggestionText = `CRITICAL: Use ecosystem="${ecosystems[0]}" for ALL follow-up searches. Do NOT search other ecosystems (Python/Rust/Ruby) unless user explicitly requests comparison.`;
        } else if (detectionMethod === "query") {
          contextHint = `Detected ${ecosystems[0]} from query keywords. REQUIRED: Use ecosystem="${ecosystems[0]}" in ALL follow-up queries.`;
          suggestionText = `CRITICAL: Use ecosystem="${ecosystems[0]}" for ALL follow-up searches. Do NOT search other ecosystems unless user explicitly requests comparison.`;
        }

        const response = {
          query,
          searchedEcosystems: ecosystems,
          results: aggregated,
          ...(suggestionText ? { suggestion: suggestionText } : {}),
        };

        cacheSet(k, response, 60_000);
        return {
          content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
          _meta: {
            detectedEcosystem: ecosystems[0], // Primary ecosystem
            allDetectedEcosystems: ecosystems,
            detectionMethod,
            manifestFiles,
            contextHint,
          },
        };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_search error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_package_info",
    description: "Get detailed package information with automatic ecosystem detection or explicit specification. If ecosystem parameter is provided, uses that. Otherwise detects from package name patterns and context.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name (e.g., 'react', 'django', 'rails')" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem to search in" },
        context: { type: "string", description: "Optional context to help detect ecosystem (e.g., 'for Python', 'JavaScript library', 'Rust crate')" },
        includeReadme: { type: "boolean", default: false, description: "Include README in response" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, includeReadme = false } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; includeReadme?: boolean };
      try {
        const k = key(["smart_package_info", packageName, ecosystem, context, includeReadme]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        // Use explicit ecosystem if provided, otherwise detect
        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);

        if (!detection.ecosystem) {
          // Try searching across all ecosystems to find the package
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(
            ecosystems.map(eco => searchPackages(eco, packageName, 1, 0))
          );

          const found = searchResults
            .map((result, idx) => ({ eco: ecosystems[idx], result }))
            .find(({ result }) => result.status === "fulfilled" && result.value.total > 0);

          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
            detection.confidence = "medium" as const;
          } else {
            return {
              isError: true,
              content: [{
                type: "text",
                text: `Could not detect ecosystem for package "${packageName}". Please specify the ecosystem explicitly using get_package_info tool.`,
              }],
            };
          }
        }

        const info = await getRegistryInfo(detection.ecosystem, packageName, undefined, includeReadme);
        const response = {
          detectedEcosystem: detection.ecosystem,
          confidence: detection.confidence,
          ...info,
        };

        cacheSet(k, response, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_package_info error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_get_readme",
    description: "Get package README with automatic ecosystem detection or explicit specification.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem" },
        context: { type: "string", description: "Optional context for ecosystem detection" },
        version: { type: "string", description: "Optional specific version" },
        truncateAt: { type: "number", description: "Optional truncation length" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, version, truncateAt } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; version?: string; truncateAt?: number };
      try {
        const k = key(["smart_get_readme", packageName, ecosystem, context, version, truncateAt]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);
        if (!detection.ecosystem) {
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(ecosystems.map(eco => searchPackages(eco, packageName, 1, 0)));
          const found = searchResults.map((result, idx) => ({ eco: ecosystems[idx], result })).find(({ result }) => result.status === "fulfilled" && result.value.total > 0);
          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
          } else {
            return { isError: true, content: [{ type: "text", text: `Could not detect ecosystem for "${packageName}"` }] };
          }
        }

        let data = await getRegistryReadme(detection.ecosystem, packageName, version);
        if (truncateAt && data.readme && data.readme.length > truncateAt) {
          data = { ...data, readme: data.readme.slice(0, truncateAt) + "\n\n[... truncated]" };
        }
        const response = { detectedEcosystem: detection.ecosystem, confidence: detection.confidence, ...data };
        cacheSet(k, response, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_get_readme error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_get_usage_snippet",
    description: "Extract usage examples from package README with automatic ecosystem detection or explicit specification.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem" },
        context: { type: "string", description: "Optional context for ecosystem detection" },
        version: { type: "string", description: "Optional specific version" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, version } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; version?: string };
      try {
        const k = key(["smart_get_usage_snippet", packageName, ecosystem, context, version]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);
        if (!detection.ecosystem) {
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(ecosystems.map(eco => searchPackages(eco, packageName, 1, 0)));
          const found = searchResults.map((result, idx) => ({ eco: ecosystems[idx], result })).find(({ result }) => result.status === "fulfilled" && result.value.total > 0);
          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
          } else {
            return { isError: true, content: [{ type: "text", text: `Could not detect ecosystem for "${packageName}"` }] };
          }
        }

        const meta = await getRegistryReadme(detection.ecosystem, packageName, version);
        const snippet = meta.readme ? extractUsageSnippet(meta.readme) : "";
        const response = { detectedEcosystem: detection.ecosystem, confidence: detection.confidence, package: packageName, version: meta.version, snippet };
        cacheSet(k, response, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_get_usage_snippet error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_get_versions",
    description: "List package versions with automatic ecosystem detection or explicit specification.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem" },
        context: { type: "string", description: "Optional context for ecosystem detection" },
        limit: { type: "number", description: "Max versions to return" },
        since: { type: "string", description: "Filter versions since date/period" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, limit, since } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; limit?: number; since?: string };
      try {
        const k = key(["smart_get_versions", packageName, ecosystem, context, limit, since]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);
        if (!detection.ecosystem) {
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(ecosystems.map(eco => searchPackages(eco, packageName, 1, 0)));
          const found = searchResults.map((result, idx) => ({ eco: ecosystems[idx], result })).find(({ result }) => result.status === "fulfilled" && result.value.total > 0);
          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
          } else {
            return { isError: true, content: [{ type: "text", text: `Could not detect ecosystem for "${packageName}"` }] };
          }
        }

        const data = await getRegistryVersions(detection.ecosystem, packageName, { limit, since });
        const response = { detectedEcosystem: detection.ecosystem, confidence: detection.confidence, ...data };
        cacheSet(k, response, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_get_versions error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_get_dependencies",
    description: "Get package dependencies with automatic ecosystem detection or explicit specification.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem" },
        context: { type: "string", description: "Optional context for ecosystem detection" },
        version: { type: "string", description: "Optional specific version" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, version } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; version?: string };
      try {
        const k = key(["smart_get_dependencies", packageName, ecosystem, context, version]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);
        if (!detection.ecosystem) {
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(ecosystems.map(eco => searchPackages(eco, packageName, 1, 0)));
          const found = searchResults.map((result, idx) => ({ eco: ecosystems[idx], result })).find(({ result }) => result.status === "fulfilled" && result.value.total > 0);
          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
          } else {
            return { isError: true, content: [{ type: "text", text: `Could not detect ecosystem for "${packageName}"` }] };
          }
        }

        const data = await getRegistryDependencies(detection.ecosystem, packageName, version);
        const response = { detectedEcosystem: detection.ecosystem, confidence: detection.confidence, ...data };
        cacheSet(k, response, 5 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_get_dependencies error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "smart_get_downloads",
    description: "Get package download statistics with automatic ecosystem detection or explicit specification.",
    inputSchema: {
      type: "object",
      properties: {
        packageName: { type: "string", description: "Package name" },
        ecosystem: { type: "string", enum: SupportedEcosystems as unknown as string[], description: "Optional: Explicitly specify ecosystem" },
        context: { type: "string", description: "Optional context for ecosystem detection" },
        period: { type: "string", enum: ["day", "week", "month"], default: "week", description: "Time period" },
      },
      required: ["packageName"],
      additionalProperties: false,
    },
    handler: async (args: unknown): Promise<ToolResult> => {
      const { packageName, ecosystem, context, period = "week" } = args as { packageName: string; ecosystem?: Ecosystem; context?: string; period?: string };
      try {
        const k = key(["smart_get_downloads", packageName, ecosystem, context, period]);
        const cached = cacheGet<unknown>(k);
        if (cached) return { content: [{ type: "text", text: JSON.stringify(cached, null, 2) }] };

        const detection = ecosystem ? { ecosystem, confidence: "high" as const } : detectEcosystem(packageName, context);
        if (!detection.ecosystem) {
          const ecosystems: Ecosystem[] = ["npm", "pypi", "rubygems", "crates", "packagist", "hex"];
          const searchResults = await Promise.allSettled(ecosystems.map(eco => searchPackages(eco, packageName, 1, 0)));
          const found = searchResults.map((result, idx) => ({ eco: ecosystems[idx], result })).find(({ result }) => result.status === "fulfilled" && result.value.total > 0);
          if (found?.result.status === "fulfilled") {
            detection.ecosystem = found.eco;
          } else {
            return { isError: true, content: [{ type: "text", text: `Could not detect ecosystem for "${packageName}"` }] };
          }
        }

        const data = await getRegistryDownloads(detection.ecosystem, packageName, period as "day" | "week" | "month");
        const response = { detectedEcosystem: detection.ecosystem, confidence: detection.confidence, ...data };
        cacheSet(k, response, 10 * 60_000);
        return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: `smart_get_downloads error: ${errorMessage(err)}` }] };
      }
    },
  },

  {
    name: "compare_packages",
    description: "Compare multiple SPECIFIC packages across different ecosystems. ONLY use this when user EXPLICITLY asks to compare packages from DIFFERENT ecosystems (e.g., 'compare axios from npm vs requests from PyPI'). Do NOT use this for general searches or when staying within one ecosystem.",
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
];
