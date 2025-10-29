import { describe, it, expect, vi, beforeEach } from "vitest";
import { tools, errorMessage } from "../src/tools.js";
import * as providers from "../src/providers.js";
import * as cache from "../src/cache.js";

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

    it("handles errors gracefully", async () => {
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

    it("handles detection failure", async () => {
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "smart_package_info")!;
      const result = await tool.handler({ packageName: "unknownpkg123" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Could not detect ecosystem");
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
  });

  describe("smart_get_usage_snippet", () => {
    it("extracts usage snippet with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "react", version: "18.0.0", readme: "## Usage\n```js\nconst x = 1;\n```" });
      const tool = tools.find(t => t.name === "smart_get_usage_snippet")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("snippet");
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
  });

  describe("smart_get_dependencies", () => {
    it("fetches dependencies with auto-detection", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "react", version: "18.0.0", dependencies: [{ name: "loose-envify", version: "^1.1.0" }] });
      const tool = tools.find(t => t.name === "smart_get_dependencies")!;
      const result = await tool.handler({ packageName: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("detectedEcosystem");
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

    it("handles errors", async () => {
      vi.spyOn(providers, "comparePackagesGeneric").mockRejectedValue(new Error("Failed"));
      const tool = tools.find(t => t.name === "compare_packages")!;
      const result = await tool.handler({ items: [{ ecosystem: "npm", name: "test" }] });
      expect(result.isError).toBe(true);
    });
  });
});
