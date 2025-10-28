import { describe, it, expect, vi, beforeEach } from "vitest";
import { tools, errorMessage } from "../src/tools.js";
import * as providers from "../src/providers.js";
import * as cache from "../src/cache.js";
export type { UnifiedComparison } from "../src/providers.js";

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

  describe("search_packages", () => {
    it("searches ecosystem with default parameters", async () => {
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 1, results: [{ name: "x", version: "1.0.0", description: "d", links: {}, score: 0, ecosystem: "npm" }] });
      const tool = tools.find(t => t.name === "search_packages")!;
      const result = await tool.handler({ ecosystem: "npm", query: "react" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("\"total\": 1");
      expect(providers.searchPackages).toHaveBeenCalledWith("npm", "react", 10, 0, undefined);
    });

    it("passes npm ranking weights when provided", async () => {
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
      const tool = tools.find(t => t.name === "search_packages")!;
      await tool.handler({ ecosystem: "npm", query: "react", weights: { quality: 0.5, popularity: 0.4, maintenance: 0.1 } });
      expect(providers.searchPackages).toHaveBeenCalledWith("npm", "react", 10, 0, { quality: 0.5, popularity: 0.4, maintenance: 0.1 });
    });

    it("returns cached results", async () => {
      vi.spyOn(cache, "cacheGet").mockReturnValue({ total: 1, results: [] });
      const spy = vi.spyOn(providers, "searchPackages");
      const tool = tools.find(t => t.name === "search_packages")!;
      const result = await tool.handler({ ecosystem: "npm", query: "cached" });
      expect(result.isError).toBeUndefined();
      expect(spy).not.toHaveBeenCalled();
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "searchPackages").mockRejectedValue(new Error("Network error"));
      const tool = tools.find(t => t.name === "search_packages")!;
      const result = await tool.handler({ ecosystem: "npm", query: "fail" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Network error");
    });
  });

  describe("get_registry_readme", () => {
    it("fetches and truncates readme", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", version: "1.0.0", readme: "This is a very long readme" });
      const tool = tools.find(t => t.name === "get_registry_readme")!;
      const result = await tool.handler({ ecosystem: "npm", name: "pkg", truncateAt: 7 });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("This is");
    });

    it("uses cache when available", async () => {
      vi.spyOn(cache, "cacheGet").mockReturnValue({ name: "cached", readme: "ok" });
      const spy = vi.spyOn(providers, "getRegistryReadme");
      const tool = tools.find(t => t.name === "get_registry_readme")!;
      await tool.handler({ ecosystem: "npm", name: "cached" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockRejectedValue(new Error("Not found"));
      const tool = tools.find(t => t.name === "get_registry_readme")!;
      const result = await tool.handler({ ecosystem: "npm", name: "missing" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Not found");
    });

    it("falls back when readme is missing", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", version: "1.0.0" });
      const tool = tools.find(t => t.name === "get_registry_readme")!;
      const result = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(result.content[0].text).toContain("README not available");
    });
  });

  describe("get_registry_versions", () => {
    it("fetches versions", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "pkg", versions: [{ version: "1.0.0", date: "2024-01-01" }] });
      const tool = tools.find(t => t.name === "get_registry_versions")!;
      const result = await tool.handler({ ecosystem: "rubygems", name: "pkg" });
      expect(result.isError).toBeUndefined();
      const data = JSON.parse(result.content[0].text) as { versions: { version: string }[] };
      expect(data.versions).toHaveLength(1);
    });

    it("uses cache when available", async () => {
      vi.spyOn(cache, "cacheGet").mockReturnValue({ name: "cached", versions: [] });
      const spy = vi.spyOn(providers, "getRegistryVersions");
      const tool = tools.find(t => t.name === "get_registry_versions")!;
      await tool.handler({ ecosystem: "crates", name: "cached" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockRejectedValue(new Error("Failed"));
      const tool = tools.find(t => t.name === "get_registry_versions")!;
      const result = await tool.handler({ ecosystem: "npm", name: "fail" });
      expect(result.isError).toBe(true);
    });
  });

  describe("get_registry_downloads", () => {
    it("fetches downloads (npm)", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 5000, start: "2024-01-01", end: "2024-01-07", package: "pkg" });
      const tool = tools.find(t => t.name === "get_registry_downloads")!;
      const result = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(result.isError).toBeUndefined();
      const data = JSON.parse(result.content[0].text) as { downloads: number };
      expect(data.downloads).toBe(5000);
    });

    it("uses cache when available", async () => {
      vi.spyOn(cache, "cacheGet").mockReturnValue({ downloads: 1, package: "cached" });
      const spy = vi.spyOn(providers, "getRegistryDownloads");
      const tool = tools.find(t => t.name === "get_registry_downloads")!;
      await tool.handler({ ecosystem: "crates", name: "cached" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockRejectedValue(new Error("API error"));
      const tool = tools.find(t => t.name === "get_registry_downloads")!;
      const result = await tool.handler({ ecosystem: "rubygems", name: "fail" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("API error");
    });
  });

  describe("get_registry_dependencies", () => {
    it("fetches dependencies", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "pkg", version: "1.0.0", dependencies: [{ name: "dep", version: "^1" }] });
      const tool = tools.find(t => t.name === "get_registry_dependencies")!;
      const result = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(result.isError).toBeUndefined();
      const data = JSON.parse(result.content[0].text) as { dependencies: unknown[] };
      expect(data.dependencies).toHaveLength(1);
    });

    it("uses cache when available", async () => {
      vi.spyOn(cache, "cacheGet").mockReturnValue({ name: "cached", dependencies: [] });
      const spy = vi.spyOn(providers, "getRegistryDependencies");
      const tool = tools.find(t => t.name === "get_registry_dependencies")!;
      await tool.handler({ ecosystem: "npm", name: "cached" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("handles errors", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockRejectedValue(new Error("Failed"));
      const tool = tools.find(t => t.name === "get_registry_dependencies")!;
      const result = await tool.handler({ ecosystem: "pypi", name: "fail" });
      expect(result.isError).toBe(true);
    });
  });

  describe("ecosystem versions tools", () => {
    it("get_package_readme returns content with metadata", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", version: "1.0.0", readme: "# x", repository: "r", homepage: "h" });
      const tool = tools.find(t => t.name === "get_package_readme")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.content[0].text).toContain("# x");
      expect(providers.getRegistryReadme).toHaveBeenCalled();
    });

    it("get_package_readme uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce("CACHED");
      const spy = vi.spyOn(providers, "getRegistryReadme");
      const tool = tools.find(t => t.name === "get_package_readme")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.content[0].text).toBe("CACHED");
      expect(spy).not.toHaveBeenCalled();
    });

    it("get_package_readme truncates when requested", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", version: "1.0.0", readme: "ABCDEFGHIJ" });
      const tool = tools.find(t => t.name === "get_package_readme")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg", truncateAt: 4 });
      expect(res.content[0].text).toContain("ABCD");
    });

    it("get_package_readme handles missing readme gracefully", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", version: "1.0.0" });
      const tool = tools.find(t => t.name === "get_package_readme")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.content[0].text).toContain("README not available");
    });

    it("get_package_readme handles errors", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockRejectedValue(new Error("err"));
      const tool = tools.find(t => t.name === "get_package_readme")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("get_package_info returns enriched info", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({ ecosystem: "npm", name: "pkg", version: "1.0.0", downloadsLastWeek: 100 });
      const tool = tools.find(t => t.name === "get_package_info")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      const data = JSON.parse(res.content[0].text) as { downloadsLastWeek: number };
      expect(data.downloadsLastWeek).toBe(100);
    });

    it("get_package_info uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce({ ok: true });
      const spy = vi.spyOn(providers, "getRegistryInfo");
      const tool = tools.find(t => t.name === "get_package_info")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.content[0].text).toContain("ok");
      expect(spy).not.toHaveBeenCalled();
    });

    it("get_package_info handles errors", async () => {
      vi.spyOn(providers, "getRegistryInfo").mockRejectedValue(new Error("x"));
      const tool = tools.find(t => t.name === "get_package_info")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("get_usage_snippet extracts snippet", async () => {
      const snippet = await import("../src/snippet.js");
      vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({ name: "pkg", readme: "```js\ncode\n```" });
      vi.spyOn(snippet, "extractUsageSnippet").mockReturnValue({ code: "code", language: "js" });
      const tool = tools.find(t => t.name === "get_usage_snippet")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      const data = JSON.parse(res.content[0].text) as { snippet: { code: string } };
      expect(data.snippet.code).toBe("code");
    });

    it("get_usage_snippet handles errors", async () => {
      vi.spyOn(providers, "getRegistryReadme").mockRejectedValue(new Error("x"));
      const tool = tools.find(t => t.name === "get_usage_snippet")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("get_package_versions passes options", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "pkg", versions: [] });
      const tool = tools.find(t => t.name === "get_package_versions")!;
      await tool.handler({ ecosystem: "npm", name: "pkg", limit: 5, since: "2024-01-01" });
      expect(providers.getRegistryVersions).toHaveBeenCalledWith("npm", "pkg", { limit: 5, since: "2024-01-01" });
    });

    it("get_package_versions uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce({ name: "pkg", versions: [] });
      const spy = vi.spyOn(providers, "getRegistryVersions");
      const tool = tools.find(t => t.name === "get_package_versions")!;
      await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("get_package_versions handles errors", async () => {
      vi.spyOn(providers, "getRegistryVersions").mockRejectedValue(new Error("bad"));
      const tool = tools.find(t => t.name === "get_package_versions")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("get_package_dependencies passes npm-only knobs", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({ name: "pkg", version: "1.0.0", dependencies: [] });
      const tool = tools.find(t => t.name === "get_package_dependencies")!;
      await tool.handler({ ecosystem: "npm", name: "pkg", depth: 2, includeDevDependencies: true });
      expect(providers.getRegistryDependencies).toHaveBeenCalledWith("npm", "pkg", undefined, { depth: 2, includeDevDependencies: true });
    });

    it("get_package_dependencies uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce({ name: "pkg", dependencies: [] });
      const spy = vi.spyOn(providers, "getRegistryDependencies");
      const tool = tools.find(t => t.name === "get_package_dependencies")!;
      await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("get_package_dependencies handles errors", async () => {
      vi.spyOn(providers, "getRegistryDependencies").mockRejectedValue(new Error("oops"));
      const tool = tools.find(t => t.name === "get_package_dependencies")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("get_package_downloads delegates", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 1, package: "pkg" });
      const tool = tools.find(t => t.name === "get_package_downloads")!;
      await tool.handler({ ecosystem: "rubygems", name: "pkg", period: "month" });
      expect(providers.getRegistryDownloads).toHaveBeenCalledWith("rubygems", "pkg", "month");
    });

    it("get_package_downloads uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce({ downloads: 1 });
      const spy = vi.spyOn(providers, "getRegistryDownloads");
      const tool = tools.find(t => t.name === "get_package_downloads")!;
      await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(spy).not.toHaveBeenCalled();
    });

    it("get_package_downloads handles errors", async () => {
      vi.spyOn(providers, "getRegistryDownloads").mockRejectedValue(new Error("boom"));
      const tool = tools.find(t => t.name === "get_package_downloads")!;
      const res = await tool.handler({ ecosystem: "npm", name: "pkg" });
      expect(res.isError).toBe(true);
    });

    it("compare_packages works", async () => {
      vi.spyOn(providers, "comparePackagesGeneric").mockResolvedValue([{ ecosystem: "npm", name: "a" } as unknown as providers.UnifiedComparison]);
      const tool = tools.find(t => t.name === "compare_packages")!;
      const res = await tool.handler({ items: [{ ecosystem: "npm", name: "a" }] });
      const data = JSON.parse(res.content[0].text) as unknown[];
      expect(data).toHaveLength(1);
    });

    it("compare_packages uses cache", async () => {
      const cg = vi.spyOn(cache, "cacheGet");
      cg.mockReturnValueOnce([{ name: "a" }]);
      const spy = vi.spyOn(providers, "comparePackagesGeneric");
      const tool = tools.find(t => t.name === "compare_packages")!;
      await tool.handler({ items: [{ ecosystem: "npm", name: "a" }] });
      expect(spy).not.toHaveBeenCalled();
    });

    it("compare_packages handles errors", async () => {
      vi.spyOn(providers, "comparePackagesGeneric").mockRejectedValue(new Error("fail"));
      const tool = tools.find(t => t.name === "compare_packages")!;
      const res = await tool.handler({ items: [{ ecosystem: "npm", name: "a" }] });
      expect(res.isError).toBe(true);
    });

    it("search_by_keywords builds query and delegates", async () => {
      vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 1, results: [] });
      const tool = tools.find(t => t.name === "search_by_keywords")!;
      await tool.handler({ ecosystem: "npm", keywords: ["react", "hooks"], operator: "AND", size: 5 });
      expect(providers.searchPackages).toHaveBeenCalledWith("npm", "react hooks", 5, 0);
    });

    it("search_by_keywords handles errors", async () => {
      vi.spyOn(providers, "searchPackages").mockRejectedValue(new Error("err"));
      const tool = tools.find(t => t.name === "search_by_keywords")!;
      const res = await tool.handler({ ecosystem: "npm", keywords: ["a"], operator: "OR", size: 3 });
      expect(res.isError).toBe(true);
    });
  });
});
