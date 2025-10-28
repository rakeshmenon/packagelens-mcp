import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Ecosystem } from "../src/ecosystems.js";
import * as providers from "../src/providers.js";
import * as http from "../src/http.js";
import * as npm from "../src/npm.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });
const okText = (body: string): Response => new Response(body, { headers: { "content-type": "text/plain" }, status: 200 });

describe("providers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("searchPackages", () => {
    it("delegates to npm search", async () => {
      vi.spyOn(npm, "searchNpm").mockResolvedValue({ total: 1, results: [{ name: "x", version: "1.0.0", description: "d", score: 0, links: {} }] });
      const res = await providers.searchPackages("npm", "react", 10, 0);
      expect(res.total).toBe(1);
      expect(res.results[0].ecosystem).toBe("npm");
    });

    it("searches rubygems", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ name: "rails", version: "7.0.0", info: "f", project_uri: "p", homepage_uri: "h", source_code_uri: "s" }]));
      const res = await providers.searchPackages("rubygems", "rails", 5, 0);
      expect(res.total).toBe(1);
      expect(res.results[0].name).toBe("rails");
      expect(res.results[0].ecosystem).toBe("rubygems");
    });

    it("searches crates", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [{ name: "serde", max_version: "1.0.0" }], meta: { total: 1 } }));
      const res = await providers.searchPackages("crates", "serde", 5, 0);
      expect(res.total).toBe(1);
      expect(res.results[0].name).toBe("serde");
    });

    it("crates search computes total from crates length when meta missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [{ name: "a" }, { name: "b" }] }));
      const res = await providers.searchPackages("crates", "x", 5, 0);
      expect(res.total).toBe(2);
    });

    it("searches pypi packages", async () => {
      // Mock Simple API call
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        projects: [
          { name: "requests" },
          { name: "requests-toolbelt" }
        ]
      }));
      const res = await providers.searchPackages("pypi", "requests", 5, 0);
      expect(res.total).toBe(2);
      expect(res.results[0].name).toBe("requests");
      expect(res.results[0].ecosystem).toBe("pypi");
    });

    it("throws for unsupported ecosystem", async () => {
      type Ecosystem = "npm" | "pypi" | "rubygems" | "crates";
      const invalidEco = "unknown-eco" as unknown as Ecosystem;
      await expect(providers.searchPackages(invalidEco, "x", 5, 0)).rejects.toThrow("Unsupported ecosystem");
    });

    it("passes weights to npm search", async () => {
      const spy = vi.spyOn(npm, "searchNpm").mockResolvedValue({ total: 0, results: [] });
      await providers.searchPackages("npm", "x", 10, 0, { quality: 0.2, popularity: 0.7, maintenance: 0.1 });
      expect(spy).toHaveBeenCalledWith("x", 10, 0, { quality: 0.2, popularity: 0.7, maintenance: 0.1 });
    });
  });

  describe("getRegistryReadme", () => {
    it("npm path", async () => {
      vi.spyOn(npm, "getReadme").mockResolvedValue({ name: "x", version: "1.0.0", readme: "# x" });
      const r = await providers.getRegistryReadme("npm", "x");
      expect(r.readme).toBe("# x");
    });

    it("rubygems path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ name: "r", version: "1.0.0", info: "desc", homepage_uri: "h", source_code_uri: "s" }));
      const r = await providers.getRegistryReadme("rubygems", "r");
      expect(r.readme).toBe("desc");
      expect(r.repository).toBe("s");
    });

    it("crates path without version", async () => {
      const mock = vi.spyOn(http, "httpGet");
      mock
        .mockResolvedValueOnce(okJson({ crate: { name: "reqwest", max_version: "0.11.0", homepage: "h", repository: "s" } }))
        .mockResolvedValueOnce(okText("README"));
      const r = await providers.getRegistryReadme("crates", "reqwest");
      expect(r.version).toBe("0.11.0");
      expect(r.readme).toBe("README");
    });

    it("crates path with version and missing readme ok", async () => {
      const mock = vi.spyOn(http, "httpGet");
      mock
        .mockResolvedValueOnce(new Response("", { status: 500 }))
        .mockResolvedValueOnce(okJson({ crate: { homepage: "h", repository: "s" } }));
      const r = await providers.getRegistryReadme("crates", "reqwest", "1.0.0");
      expect(r.version).toBe("1.0.0");
      expect(r.readme).toBeUndefined();
    });

    it("pypi path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "requests", version: "2", description: "desc", home_page: "h", project_urls: { Source: "s" } } }));
      const r = await providers.getRegistryReadme("pypi", "requests");
      expect(r.name).toBe("requests");
      expect(r.readme).toBe("desc");
    });

    it("pypi path handles missing project_urls", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "pkg", version: "1" } }));
      const r = await providers.getRegistryReadme("pypi", "pkg");
      expect(r.repository).toBeUndefined();
    });

    it("throws for unsupported ecosystem", async () => {
      type Ecosystem = "npm" | "pypi" | "rubygems" | "crates";
      const invalidEco = "unknown-eco" as unknown as Ecosystem;
      await expect(providers.getRegistryReadme(invalidEco, "x")).rejects.toThrow("Unsupported ecosystem");
    });
  });

  describe("getRegistryVersions", () => {
    it("npm path", async () => {
      vi.spyOn(npm, "getPackageVersions").mockResolvedValue({ name: "x", versions: [{ version: "1", date: "2024-01-01" }] });
      const r = await providers.getRegistryVersions("npm", "x");
      expect(r.versions).toHaveLength(1);
    });

    it("rubygems path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ number: "1.0.0", created_at: "2024-01-01" }]));
      const r = await providers.getRegistryVersions("rubygems", "rails");
      expect(r.versions[0].version).toBe("1.0.0");
    });

    it("crates path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [{ num: "1.0.0", created_at: "2024-01-01" }] }));
      const r = await providers.getRegistryVersions("crates", "serde");
      expect(r.versions[0].version).toBe("1.0.0");
    });

    it("pypi path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: { "1.0.0": [{ upload_time_iso_8601: "2024-01-01T00:00:00Z" }] } }));
      const r = await providers.getRegistryVersions("pypi", "requests");
      expect(r.versions[0].version).toBe("1.0.0");
    });

    it("throws for unsupported ecosystem", async () => {
      type Ecosystem = "npm" | "pypi" | "rubygems" | "crates";
      const invalidEco = "unknown-eco" as unknown as Ecosystem;
      await expect(providers.getRegistryVersions(invalidEco, "x")).rejects.toThrow("Unsupported ecosystem");
    });
  });

  describe("getRegistryDependencies", () => {
    it("npm path", async () => {
      vi.spyOn(npm, "getPackageDependencies").mockResolvedValue({ name: "x", version: "1", dependencies: [] });
      const r = await providers.getRegistryDependencies("npm", "x");
      expect(r.name).toBe("x");
    });

    it("rubygems path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ version: "1", dependencies: { runtime: [{ name: "a", requirements: ">= 0" }], development: [{ name: "b", requirements: "~> 1" }] } }));
      const r = await providers.getRegistryDependencies("rubygems", "rails");
      expect(r.dependencies[0].name).toBe("a");
      expect(r.devDependencies![0].name).toBe("b");
    });

    it("crates path without version", async () => {
      const mock = vi.spyOn(http, "httpGet");
      mock
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(okJson({ dependencies: [{ crate_id: "serde", req: "^1" }, { crate_id: "dev-dep", req: "^1", kind: "dev" }] }));
      const r = await providers.getRegistryDependencies("crates", "reqwest");
      expect(r.version).toBe("1.0.0");
      expect(r.dependencies[0].name).toBe("serde");
      expect(r.devDependencies![0].name).toBe("dev-dep");
    });

    it("pypi path", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "2", requires_dist: ["requests>=2"] } }));
      const r = await providers.getRegistryDependencies("pypi", "requests");
      expect(r.dependencies[0].name).toBe("requests>=2");
    });

    it("pypi path handles missing requires_dist", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "2" } }));
      const r = await providers.getRegistryDependencies("pypi", "requests");
      expect(r.dependencies).toHaveLength(0);
    });

    it("pypi path parses requires_dist with spaces", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "2", requires_dist: ["packaging (>=20.0)"] } }));
      const r = await providers.getRegistryDependencies("pypi", "requests");
      expect(r.dependencies[0].name).toBe("packaging");
    });

    it("throws for unsupported ecosystem", async () => {
      type Ecosystem = "npm" | "pypi" | "rubygems" | "crates";
      const invalidEco = "unknown-eco" as unknown as Ecosystem;
      await expect(providers.getRegistryDependencies(invalidEco, "x")).rejects.toThrow("Unsupported ecosystem");
    });
  });

  describe("getRegistryDownloads", () => {
    it("npm path delegates to downloadsLast", async () => {
      vi.mock("../src/downloads.js", () => ({ downloadsLast: vi.fn(() => ({ downloads: 123, start: "s", end: "e", package: "x" })) }));
      const r = await providers.getRegistryDownloads("npm", "x", "week");
      expect(r.downloads).toBe(123);
    });

    it("rubygems total downloads", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ downloads: 1000, version_downloads: 500 }));
      const r = await providers.getRegistryDownloads("rubygems", "rails", "week");
      expect(r.downloads).toBe(500);
    });

    it("rubygems downloads default to 0 when missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await providers.getRegistryDownloads("rubygems", "rails", "week");
      expect(r.downloads).toBe(0);
    });

    it("rubygems uses downloads when version_downloads missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ downloads: 321 }));
      const r = await providers.getRegistryDownloads("rubygems", "rails", "week");
      expect(r.downloads).toBe(321);
    });

    it("crates sums period", async () => {
      const series = [
        { date: "2024-01-01", downloads: 10 },
        { date: "2099-12-31", downloads: 20 },
      ];
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ downloads: series }));
      const r = await providers.getRegistryDownloads("crates", "serde", "day");
      expect(r.package).toBe("serde");
      expect(typeof r.downloads).toBe("number");
    });

    it("crates sums month period", async () => {
      const series = [
        { date: "2099-12-01", downloads: 10 },
        { date: "2099-12-31", downloads: 20 },
      ];
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ downloads: series }));
      const r = await providers.getRegistryDownloads("crates", "serde", "month");
      expect(r.package).toBe("serde");
      expect(typeof r.downloads).toBe("number");
    });

    it("crates handles missing downloads series", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await providers.getRegistryDownloads("crates", "serde", "week");
      expect(r.downloads).toBe(0);
    });

    it("pypi throws", async () => {
      await expect(providers.getRegistryDownloads("pypi", "requests", "week")).rejects.toThrow("PyPI downloads are not available");
    });

    it("throws for unsupported ecosystem", async () => {
      type Ecosystem = "npm" | "pypi" | "rubygems" | "crates";
      const invalidEco = "unknown-eco" as unknown as Ecosystem;
      await expect(providers.getRegistryDownloads(invalidEco, "x", "week")).rejects.toThrow("Unsupported ecosystem");
    });
  });

  describe("error branches", () => {
    it("searchPackages rubygems handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.searchPackages("rubygems", "x", 5, 0)).rejects.toThrow("rubygems search failed");
    });

    it("searchPackages crates handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.searchPackages("crates", "x", 5, 0)).rejects.toThrow("crates search failed");
    });

    it("getRegistryReadme rubygems handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 404 }));
      await expect(providers.getRegistryReadme("rubygems", "x")).rejects.toThrow("rubygems gem fetch failed");
    });

    it("getRegistryReadme crates info handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryReadme("crates", "x")).rejects.toThrow("crates crate fetch failed");
    });

    it("getRegistryVersions rubygems handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryVersions("rubygems", "x")).rejects.toThrow("rubygems versions failed");
    });

    it("getRegistryVersions crates handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryVersions("crates", "x")).rejects.toThrow("crates versions failed");
    });

    it("getRegistryVersions pypi handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryVersions("pypi", "x")).rejects.toThrow("pypi versions failed");
    });

    it("getRegistryDependencies rubygems handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryDependencies("rubygems", "x")).rejects.toThrow("rubygems gem failed");
    });

    it("getRegistryDependencies crates handles info !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryDependencies("crates", "x")).rejects.toThrow("crates crate failed");
    });

    it("getRegistryDependencies crates handles deps !ok", async () => {
      const mock = vi.spyOn(http, "httpGet");
      mock
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(new Response("", { status: 500 }));
      await expect(providers.getRegistryDependencies("crates", "x")).rejects.toThrow("crates dependencies failed");
    });

    it("getRegistryDependencies pypi handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryDependencies("pypi", "x")).rejects.toThrow("pypi package failed");
    });

    it("getRegistryDownloads rubygems handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryDownloads("rubygems", "x", "week")).rejects.toThrow("rubygems gem failed");
    });

    it("getRegistryDownloads crates handles !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(providers.getRegistryDownloads("crates", "x", "week")).rejects.toThrow("crates downloads failed");
    });
  });

  describe("additional ecosystem branches", () => {
    it("getRegistryReadme packagist branches", async () => {
      // packagist readme
      vi.spyOn(http, "httpGet").mockResolvedValueOnce(okJson({ package: { name: "v/p", versions: { "1.0.0": { description: "D", homepage: "H", source: { url: "R" } } } } }));
      const p = await providers.getRegistryReadme("packagist", "v/p");
      expect(p.readme).toBe("D");
    });

    it("getRegistryVersions packagist branches", async () => {
      // packagist versions
      vi.spyOn(http, "httpGet").mockResolvedValueOnce(okJson({ package: { name: "v/p", versions: { "1.0.0": { time: "2024-01-01T00:00:00Z" } } } }));
      const pv = await providers.getRegistryVersions("packagist", "v/p");
      expect(pv.versions).toHaveLength(1);
    });
  });

  describe("aggregator downloads routing", () => {
    it("packagist downloads via aggregator", async () => {
      const spy = vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { downloads: { daily: 3, monthly: 30 } } }));
      const r1 = await providers.getRegistryDownloads("packagist", "vendor/pkg", "day");
      expect(r1.downloads).toBe(3);
      spy.mockResolvedValueOnce(okJson({ package: { downloads: { daily: 2, monthly: 30 } } }));
      const r2 = await providers.getRegistryDownloads("packagist", "vendor/pkg", "week");
      expect(r2.downloads).toBe(14);
    });
  });

  describe("aggregator additional branches", () => {
    it("getRegistryDependencies for packagist aggregates provider response", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "v/p", versions: { "1.0.0": { require: { a: "^1" } } } } }));
      const r = await providers.getRegistryDependencies("packagist", "v/p", "1.0.0");
      expect(r.dependencies[0].name).toBe("a");
    });
  });

  describe("new ecosystems search and info", () => {
    it("searchPackages maps packagist results with ecosystem field", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(packagist, "search").mockResolvedValue({ total: 1, results: [{ name: "vendor/pkg", version: "", links: {}, score: 0 }] });
      const res = await providers.searchPackages("packagist", "pkg", 5, 0);
      expect(res.results[0].ecosystem).toBe("packagist");
    });

    it("getRegistryInfo falls back to input name when meta lacks name", async () => {
      const npmProv = await import("../src/providers/npm.js");
      const spR = vi.spyOn(npmProv, "readme").mockResolvedValue({ name: undefined as unknown as string });
      const spD = vi.spyOn(npmProv, "downloads").mockResolvedValue({ downloads: 0, start: "", end: "", package: "input-name" });
      const info = await providers.getRegistryInfo("npm", "input-name", "2.0.0");
      expect(info.name).toBe("input-name");
      expect(info.version).toBe("2.0.0");
      spR.mockRestore(); spD.mockRestore();
    });

    it("getRegistryInfo enriches with downloads and readme (npm path)", async () => {
      const npmProv = await import("../src/providers/npm.js");
      vi.spyOn(npmProv, "readme").mockResolvedValue({ name: "pkg", version: "1.0.0", readme: "# title" });
      vi.spyOn(npmProv, "downloads").mockResolvedValue({ downloads: 123, start: "", end: "", package: "pkg" });
      const info = await providers.getRegistryInfo("npm", "pkg", undefined, true);
      expect(info.name).toBe("pkg");
      expect(info.downloadsLastWeek).toBe(123);
      expect(info.readme).toContain("# title");
    });

    it("comparePackagesGeneric returns error entries on unsupported ecosystem", async () => {
      const out = await providers.comparePackagesGeneric([
        { ecosystem: "npm", name: "ok" },
        { ecosystem: "unknown-eco" as unknown as Ecosystem, name: "bad" },
      ]);
      expect(out).toHaveLength(2);
      expect(out.find(o => o.name === "bad")?.error).toBeDefined();
    });
  });

  describe("comparePackagesGeneric error handling", () => {
    it("adds error entries for all items when unsupported ecosystem used", async () => {
      const out = await providers.comparePackagesGeneric([
        { ecosystem: "unknown-eco" as unknown as Ecosystem, name: "a" },
        { ecosystem: "unknown-eco" as unknown as Ecosystem, name: "b" },
      ]);
      expect(out).toHaveLength(2);
      expect(out.every(o => (o as { error?: string }).error)).toBe(true);
    });

  });


  describe("getRegistryInfo github enrichment", () => {
    it("enriches when repository present", async () => {
      // Mock github module
      const github = await import("../src/github.js");
      vi.spyOn(github, "fetchGithubRepo").mockResolvedValue({ fullName: "user/repo", url: "https://github.com/user/repo", stars: 5, forks: 1, license: "MIT" });

      // Mock npm provider used by dispatcher inside providers.getRegistryReadme
      const npmProv = await import("../src/providers/npm.js");
      vi.spyOn(npmProv, "readme").mockResolvedValue({ name: "pkg", repository: "https://github.com/user/repo" });
      vi.spyOn(npmProv, "downloads").mockResolvedValue({ downloads: 77, start: "", end: "", package: "pkg" });

      const info = await providers.getRegistryInfo("npm", "pkg");
      expect(info.github?.stars).toBe(5);
      expect(info.repository).toBe("https://github.com/user/repo");
      expect(info.downloadsLastWeek).toBe(77);
    });
  });

  describe("hex ecosystem routing", () => {
    it("searchPackages routes to hex provider", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([
        { name: "phoenix", releases: [{ version: "1.7.0" }], meta: { description: "Web framework" } }
      ]));
      const res = await providers.searchPackages("hex", "phoenix", 10, 0);
      expect(res.total).toBe(1);
      expect(res.results[0].ecosystem).toBe("hex");
      expect(res.results[0].name).toBe("phoenix");
    });

    it("getRegistryReadme routes to hex provider", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [{ version: "1.7.0" }],
        meta: { description: "Web framework" }
      }));
      const res = await providers.getRegistryReadme("hex", "phoenix");
      expect(res.name).toBe("phoenix");
      expect(res.readme).toBe("Web framework");
    });

    it("getRegistryVersions routes to hex provider", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [{ version: "1.7.0", inserted_at: "2023-01-01T00:00:00Z" }]
      }));
      const res = await providers.getRegistryVersions("hex", "phoenix");
      expect(res.versions).toHaveLength(1);
      expect(res.versions[0].version).toBe("1.7.0");
    });

    it("getRegistryDependencies routes to hex provider", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        version: "1.7.0",
        requirements: { "plug": { requirement: "~> 1.14" } }
      }));
      const res = await providers.getRegistryDependencies("hex", "phoenix", "1.7.0");
      expect(res.name).toBe("phoenix");
      expect(res.dependencies).toHaveLength(1);
    });

    it("getRegistryDownloads routes to hex provider", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        downloads: { week: 50000 }
      }));
      const res = await providers.getRegistryDownloads("hex", "phoenix", "week");
      expect(res.downloads).toBe(50000);
      expect(res.package).toBe("phoenix");
    });
  });
});
