import { describe, it, expect, vi, beforeEach } from "vitest";
import { tools, errorMessage } from "../src/tools.js";
import * as providers from "../src/providers.js";
import * as cache from "../src/cache.js";
import * as ecosystemDetector from "../src/ecosystem-detector.js";

describe("errorMessage", () => {
  it("handles Error objects", () => {
    expect(errorMessage(new Error("test error"))).toBe("test error");
  });

  it("handles JSON-serializable values", () => {
    expect(errorMessage({ code: "ERR" })).toBe('{"code":"ERR"}');
  });

  it("handles non-serializable values", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(errorMessage(circular)).toBe("[object Object]");
  });

  it("handles strings", () => {
    expect(errorMessage("plain error")).toBe('"plain error"');
  });
});

describe("tools", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(cache, "cacheGet").mockReturnValue(undefined);
    vi.spyOn(cache, "cacheSet").mockImplementation(() => undefined);
  });

  it("exports 8 tools total", () => {
    expect(tools.length).toBe(8);
  });

  it("includes all smart tools", () => {
    const toolNames = tools.map(t => t.name);
    expect(toolNames).toContain("smart_search");
    expect(toolNames).toContain("smart_package_info");
    expect(toolNames).toContain("smart_get_readme");
    expect(toolNames).toContain("smart_get_usage_snippet");
    expect(toolNames).toContain("smart_get_versions");
    expect(toolNames).toContain("smart_get_dependencies");
    expect(toolNames).toContain("smart_get_downloads");
    expect(toolNames).toContain("compare_packages");
  });

  describe("smart_search", () => {
    it("searches detected ecosystems when context is provided", async () => {
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 1, results: [{ name: "axios", version: "1.0.0", description: "http", links: {}, score: 0, ecosystem: "npm" }] });
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "javascript http client" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("searchedEcosystems");
    });

    it("returns cached result when available", async () => {
      const cachedData = { query: "test", searchedEcosystems: ["npm"], results: [] };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "test" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("searchedEcosystems");
    });

    it("detects ecosystem from codebase when query has no ecosystem keywords", async () => {
      // When running tests in the packagelens-mcp directory (which has package.json),
      // it should auto-detect npm from the codebase
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "http client" });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { searchedEcosystems?: string[] };
      // Should have searched at least one ecosystem (detected from codebase)
      expect(data.searchedEcosystems).toBeDefined();
      expect(data.searchedEcosystems?.length).toBeGreaterThan(0);
    });

    it("returns _meta with ecosystem detection information", async () => {
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "http client" });
      expect(result.isError).toBeUndefined();
      // Should have _meta field with detection information
      expect(result._meta).toBeDefined();
      expect(result._meta).toHaveProperty("detectedEcosystem");
      expect(result._meta).toHaveProperty("detectionMethod");
      expect(result._meta).toHaveProperty("contextHint");
      // Since we're in a directory with package.json, should detect from codebase
      expect(result._meta?.detectionMethod).toBe("codebase");
      expect(result._meta?.manifestFiles).toBeDefined();
    });

    it("returns _meta with query detection method when language is in query", async () => {
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "Python http client" });
      expect(result.isError).toBeUndefined();
      // Should detect from query keywords, not codebase
      expect(result._meta).toBeDefined();
      expect(result._meta?.detectionMethod).toBe("query");
      expect(result._meta?.detectedEcosystem).toBe("pypi");
      expect(result._meta?.manifestFiles).toBeUndefined(); // No manifest files when detecting from query
    });

    it("uses explicit ecosystem parameter when provided", async () => {
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "http client", ecosystem: "crates" });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { searchedEcosystems?: string[] };
      // Should use explicit ecosystem, not detect from codebase
      expect(data.searchedEcosystems).toEqual(["crates"]);
      expect(result._meta?.detectionMethod).toBe("explicit");
      expect(result._meta?.detectedEcosystem).toBe("crates");
    });

    it("includes packageName in detection query when provided", async () => {
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "validation", packageName: "react" });
      expect(result.isError).toBeUndefined();
      // Should detect npm based on "react" package name
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { searchedEcosystems?: string[] };
      expect(data.searchedEcosystems).toBeDefined();
    });

    it("includes suggestion in response when detected from codebase", async () => {
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "validation library" });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { suggestion?: string };
      // Should include STRONG directive to use ecosystem parameter and NOT search others
      expect(data.suggestion).toBeDefined();
      expect(data.suggestion).toContain('CRITICAL');
      expect(data.suggestion).toContain('Do NOT search other ecosystems');
      expect(data.suggestion).toContain('ecosystem="');
    });

    it("asks for clarification when no ecosystems can be detected", async () => {
      // Mock getLikelyEcosystemsWithMeta to return empty array
      vi.spyOn(ecosystemDetector, "getLikelyEcosystemsWithMeta").mockReturnValue({
        ecosystems: [],
        detectionMethod: "none",
      });
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "some ambiguous query" });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { message: string; suggestions: unknown; examples: unknown };
      expect(data.message).toContain("Could not determine which package ecosystem to search");
      expect(data.suggestions).toBeDefined();
      expect(data.examples).toBeDefined();
    });

    it("handles errors in search and returns error result", async () => {
      // Mock to throw in the handler itself
      vi.spyOn(ecosystemDetector, "getLikelyEcosystemsWithMeta").mockImplementation(() => {
        throw new Error("Detection failed");
      });
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "test" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_search error");
      expect(result.content[0].text).toContain("Detection failed");
    });

    it("handles errors gracefully when searchPackages fails", async () => {
      vi.spyOn(providers, "searchPackages").mockRejectedValue(new Error("Network error"));
      const tool = tools.find(t => t.name === "smart_search")!;
      const result = await tool.handler({ query: "python test" });
      // smart_search uses Promise.allSettled, so it doesn't fail completely
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("searchedEcosystems");
    });
  });

  describe("smart_package_info", () => {
    it("detects ecosystem and fetches info", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({ ecosystem: "npm", name: "react", version: "18.0.0", repository: "http://github.com/facebook/react" });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", name: "react", version: "18.0.0" };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure when package not found in any ecosystem", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "unknownpkg123" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("falls back to searching all ecosystems when detection fails", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      const searchMock = vi.spyOn(providers, "searchPackages");
      // Mock all 6 ecosystem searches
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // npm
      searchMock.mockResolvedValueOnce({ total: 1, results: [{ name: "django", version: "4.0", description: "web", links: {}, score: 0, ecosystem: "pypi" }] }); // pypi - found!
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // rubygems
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // crates
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // packagist
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // hex
      vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({ ecosystem: "pypi", name: "django", version: "4.0", repository: "https://github.com/django/django" });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "django" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("django");
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({ ecosystem: "crates", name: "tokio", version: "1.0", repository: "https://github.com/tokio-rs/tokio" });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "tokio", ecosystem: "crates" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("tokio");
    });

    it("includes readme when includeReadme is true", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({ ecosystem: "npm", name: "react", version: "18.0.0", repository: "http://github.com/facebook/react", readme: "# React" });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "react", includeReadme: true });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles errors in getRegistryInfo", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockRejectedValue(new Error("API error"));
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_package_info error");
    });
  });

  describe("smart_get_readme", () => {
    it("fetches readme with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "react", version: "18.0.0", readme: "# React\nLibrary" });
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", name: "react", version: "18.0.0", readme: "# React" };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure and searches all ecosystems", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "unknownpkg456" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("successfully finds package via fallback search", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      const searchMock = vi.spyOn(providers, "searchPackages");
      // Mock all 6 ecosystem searches
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // npm
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // pypi
      searchMock.mockResolvedValueOnce({ total: 1, results: [{ name: "rails", version: "7.0", description: "web", links: {}, score: 0, ecosystem: "rubygems" }] }); // rubygems - found!
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // crates
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // packagist
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // hex
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "rails", version: "7.0", readme: "# Rails" });
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "rails" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("rails");
    });

    it("truncates readme when truncateAt is provided", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "react", version: "18.0.0", readme: "A".repeat(1000) });
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "react", truncateAt: 100 });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { readme: string };
      expect(data.readme).toContain("[... truncated]");
      expect(data.readme.length).toBeLessThan(200);
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "flask", version: "2.0", readme: "# Flask" });
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "flask", ecosystem: "pypi" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("flask");
    });

    it("handles errors in getRegistryReadme", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockRejectedValue(new Error("Network error"));
      const tool = tools.find(t => t.name === "smart_get_readme")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_get_readme error");
    });
  });

  describe("smart_get_usage_snippet", () => {
    it("extracts usage snippet with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "react", version: "18.0.0", readme: "## Usage\n```js\nconst x = 1;\n```" });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("snippet");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", package: "react", version: "18.0.0", snippet: "const x = 1;" };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure and searches all ecosystems", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "unknown789" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("successfully finds package via fallback search", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      const searchMock = vi.spyOn(providers, "searchPackages");
      // Mock all 6 ecosystem searches
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // npm
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // pypi
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // rubygems
      searchMock.mockResolvedValueOnce({ total: 1, results: [{ name: "tokio", version: "1.0", description: "async", links: {}, score: 0, ecosystem: "crates" }] }); // crates - found!
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // packagist
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // hex
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "tokio", version: "1.0", readme: "## Usage\n```rust\nlet x = 1;\n```" });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "tokio" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("tokio");
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "sinatra", version: "2.0", readme: "## Usage\n```rb\nget '/' do\nend\n```" });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "sinatra", ecosystem: "rubygems" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("sinatra");
    });

    it("returns empty snippet when readme is not available", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "react", version: "18.0.0", readme: undefined });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      const text = String(result.content[0].text);
      const data = JSON.parse(text) as { snippet: string };
      expect(data.snippet).toBe("");
    });

    it("handles errors in getRegistryReadme", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockRejectedValue(new Error("Fetch failed"));
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_get_usage_snippet error");
    });
  });

  describe("smart_get_versions", () => {
    it("fetches versions with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "react", versions: [{ version: "18.0.0", date: "2022-03-29" }] });
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", name: "react", versions: [{ version: "18.0.0", date: "2022-03-29" }] };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure and searches all ecosystems", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "unknown999" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("successfully finds package via fallback search", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      const searchMock = vi.spyOn(providers, "searchPackages");
      // Mock all 6 ecosystem searches
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // npm
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // pypi
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // rubygems
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // crates
      searchMock.mockResolvedValueOnce({ total: 1, results: [{ name: "laravel", version: "10.0", description: "framework", links: {}, score: 0, ecosystem: "packagist" }] }); // packagist - found!
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // hex
      vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "laravel", versions: [{ version: "10.0", date: "2023-01-01" }] });
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "laravel" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("laravel");
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "serde", versions: [{ version: "1.0.0", date: "2021-01-01" }] });
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "serde", ecosystem: "crates" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("serde");
    });

    it("handles errors in getRegistryVersions", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockRejectedValue(new Error("Version fetch failed"));
      const tool = tools.find(t => t.name === "smart_get_versions")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_get_versions error");
    });
  });

  describe("smart_get_dependencies", () => {
    it("fetches dependencies with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "react", version: "18.0.0", dependencies: [{ name: "loose-envify", version: "^1.1.0" }] });
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", name: "react", version: "18.0.0", dependencies: [{ name: "loose-envify", version: "^1.1.0" }] };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure and searches all ecosystems", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "unknown111" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("successfully finds package via fallback search", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages")
        .mockResolvedValueOnce({ total: 0, results: [] }) // npm
        .mockResolvedValueOnce({ total: 0, results: [] }) // pypi
        .mockResolvedValueOnce({ total: 0, results: [] }) // rubygems
        .mockResolvedValueOnce({ total: 0, results: [] }) // crates
        .mockResolvedValueOnce({ total: 0, results: [] }) // packagist
        .mockResolvedValueOnce({ total: 1, results: [{ name: "phoenix", version: "1.7", description: "framework", links: {}, score: 0, ecosystem: "hex" }] }); // hex
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "phoenix", version: "1.7", dependencies: [{ name: "plug", version: "~> 1.0" }] });
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "phoenix" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("phoenix");
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "symfony/console", version: "5.0", dependencies: [{ name: "symfony/polyfill", version: "^1.0" }] });
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "symfony/console", ecosystem: "packagist" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("symfony/console");
    });

    it("handles errors in getRegistryDependencies", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockRejectedValue(new Error("Dependencies fetch failed"));
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_get_dependencies error");
    });
  });

  describe("smart_get_downloads", () => {
    it("fetches downloads with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ package: "react", downloads: 50000000 });
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "react", period: "week" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
    });

    it("returns cached result when available", async () => {
      const cachedData = { detectedEcosystem: "npm", package: "react", downloads: 50000000 };
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "react", period: "week" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("react");
    });

    it("handles detection failure and searches all ecosystems", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "unknown222" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
    });

    it("successfully finds package via fallback search", async () => {
      vi.spyOn(ecosystemDetector, "detectEcosystem").mockReturnValue({ ecosystem: null, confidence: "low" });
      const searchMock = vi.spyOn(providers, "searchPackages");
      // Mock all 6 ecosystem searches - npm found first
      searchMock.mockResolvedValueOnce({ total: 1, results: [{ name: "lodash", version: "4.0", description: "utility", links: {}, score: 0, ecosystem: "npm" }] }); // npm - found!
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // pypi
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // rubygems
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // crates
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // packagist
      searchMock.mockResolvedValueOnce({ total: 0, results: [] }); // hex
      vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ package: "lodash", downloads: 10000000 });
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "lodash" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("lodash");
    });

    it("uses explicit ecosystem when provided", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ package: "plug", downloads: 1000000 });
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "plug", ecosystem: "hex", period: "week" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("plug");
    });

    it("handles errors in getRegistryDownloads", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockRejectedValue(new Error("Downloads fetch failed"));
      const tool = tools.find(t => t.name === "smart_get_downloads")!;
      const result = await tool.handler({ packageName: "react", period: "week" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("smart_get_downloads error");
    });
  });

  describe("compare_packages", () => {
    it("compares packages across ecosystems", async () => {
      vi.spyOn(providers, "comparePackagesGeneric").mockResolvedValue([
        { ecosystem: "npm", name: "axios", version: "1.0.0", downloadsLastWeek: 100, stars: 100000, forks: 1000, license: "MIT", error: undefined },
        { ecosystem: "pypi", name: "requests", version: "2.28.0", downloadsLastWeek: 0, stars: 50000, forks: 500, license: "Apache-2.0", error: undefined },
      ]);
      const tool = tools.find(t => t.name === "compare_packages")!;
      const result = await tool.handler({ items: [{ ecosystem: "npm", name: "axios" }, { ecosystem: "pypi", name: "requests" }] });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("axios");
      expect(result.content[0].text).toContain("requests");
    });

    it("returns cached comparison result when available", async () => {
      const cachedData = [
        { ecosystem: "npm", name: "axios", version: "1.0.0", downloadsLastWeek: 100, stars: 100000, forks: 1000, license: "MIT", error: undefined },
      ];
      vi.spyOn(cache, "cacheGet").mockReturnValue(cachedData);
      const tool = tools.find(t => t.name === "compare_packages")!;
      const result = await tool.handler({ items: [{ ecosystem: "npm", name: "axios" }] });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("axios");
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "comparePackagesGeneric").mockRejectedValue(new Error("Failed"));
      const tool = tools.find(t => t.name === "compare_packages")!;
      const result = await tool.handler({ items: [{ ecosystem: "npm", name: "test" }] });
      expect(result.isError).toBe(true);
    });
  });
});
