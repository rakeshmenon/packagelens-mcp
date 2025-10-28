import { describe, it, expect, vi, beforeEach } from "vitest";
import * as packagist from "../../src/providers/packagist.js";
import * as http from "../../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });

describe("providers/packagist", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("search", () => {
    it("maps results", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ total: 1, results: [{ name: "vendor/pkg", description: "d", repository: "r", homepage: "h" }] }));
      const r = await packagist.search("q", 5);
      expect(r.total).toBe(1);
      expect(r.results[0].name).toBe("vendor/pkg");
    });

    it("computes total when missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ results: [{ name: "vendor/pkg" }] }));
      const s = await packagist.search("q", 5);
      expect(s.total).toBe(1);
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(packagist.search("q", 5)).rejects.toThrow("packagist search failed");
    });

    it("handles missing results array", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await packagist.search("q", 5);
      expect(r.results).toHaveLength(0);
    });
  });

  describe("readme", () => {
    it("picks latest version metadata", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "vendor/pkg", description: "pkg desc", repository: "repo", versions: { "1.0.0": { description: "d", homepage: "h", source: { url: "r" } }, "0.9.0": { description: "old" } } } }));
      const r = await packagist.readme("vendor/pkg");
      expect(r.version).toBe("1.0.0");
      expect(r.readme).toBe("d");
      expect(r.repository).toBe("r");
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(packagist.readme("vendor/pkg")).rejects.toThrow("packagist package failed");
    });

    it("handles no versions (latest undefined)", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "v/p", versions: {} } }));
      const r = await packagist.readme("v/p");
      expect(r.version).toBeUndefined();
    });

    it("handles missing packages object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      await expect(packagist.readme("v/p")).rejects.toThrow("Package not found");
    });

    it("handles package name not in packages", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "other/pkg", versions: { "1.0.0": {} } } }));
      const r = await packagist.readme("other/pkg");
      expect(r.name).toBe("other/pkg");
    });

    it("handles empty versions object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "v/p", versions: {} } }));
      const r = await packagist.readme("v/p");
      expect(r.version).toBeUndefined();
      expect(r.readme).toBeUndefined();
      expect(r.homepage).toBeUndefined();
    });

    it("handles when sorted array is empty due to no entries", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "v/p", versions: {} } }));
      const r = await packagist.readme("v/p");
      const allFieldsUndefined = r.version === undefined && r.readme === undefined && r.homepage === undefined;
      expect(allFieldsUndefined).toBe(true);
    });

    it("handles missing versions field (undefined)", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "v/p", description: "test" } }));
      const r = await packagist.readme("v/p");
      expect(r.version).toBeUndefined();
      expect(r.readme).toBe("test");
    });
  });

  describe("versions", () => {
    it("parses time and filters", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "vendor/pkg", versions: { "1.0.0": { time: "2024-01-01T00:00:00Z" }, "0.9.0": { time: "2020-01-01T00:00:00Z" } } } }));
      const r = await packagist.versions("vendor/pkg", { since: "2021-01-01", limit: 1 });
      expect(r.versions).toHaveLength(1);
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(packagist.versions("vendor/pkg")).rejects.toThrow("packagist versions failed");
    });

    it("handles invalid since and applies limit", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy.mockResolvedValueOnce(okJson({ package: { versions: { "1.0.0": { time: undefined } } } }));
      const r = await packagist.versions("vendor/pkg", { since: "not-a-date" });
      expect(r.versions.length).toBeGreaterThan(0);
      spy.mockResolvedValueOnce(okJson({ package: { versions: { "1.0.0": { time: "2024-01-01T00:00:00Z" }, "0.9.0": { time: "2020-01-01T00:00:00Z" } } } }));
      const v = await packagist.versions("vendor/pkg", { limit: 1 });
      expect(v.versions).toHaveLength(1);
    });

    it("handles empty packages map", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { } } }));
      const r = await packagist.versions("v/p");
      expect(Array.isArray(r.versions)).toBe(true);
    });

    it("handles missing packages object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await packagist.versions("v/p");
      expect(r.versions).toHaveLength(0);
    });

    it("handles package not in packages map", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { "1.0.0": {} } } }));
      const r = await packagist.versions("other/pkg");
      expect(r.versions).toHaveLength(1);
    });
  });

  describe("dependencies", () => {
    it("maps require and dev", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { "1.0.0": { require: { a: "^1" }, "require-dev": { b: "^2" } } } } }));
      const r = await packagist.dependencies("vendor/pkg", "1.0.0");
      expect(r.dependencies[0].name).toBe("a");
      expect(r.devDependencies![0].name).toBe("b");
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(packagist.dependencies("vendor/pkg")).rejects.toThrow("packagist package failed");
    });

    it("respects provided version and handles missing require-dev", async () => {
      const body = { package: { versions: { "1.0.0": { require: { a: "^1" } }, "0.9.0": { require: { b: "^2" }, "require-dev": { c: "^3" } } } } };
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson(body));
      const r = await packagist.dependencies("vendor/pkg", "1.0.0");
      expect(r.version).toBe("1.0.0");
      expect(r.devDependencies).toEqual([]);
    });

    it("falls back to latest when requested version missing", async () => {
      const body = { package: { versions: { "2.0.0": { require: { x: "^1" } }, "1.0.0": { require: { y: "^2" } } } } };
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson(body));
      const r = await packagist.dependencies("vendor/pkg", "0.0.1");
      expect(r.version).toBe("2.0.0");
      expect(r.dependencies[0].name).toBe("x");
    });

    it("handles missing packages object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await packagist.dependencies("v/p");
      expect(r.dependencies).toHaveLength(0);
      expect(r.version).toBeUndefined();
    });

    it("handles package not in packages map", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { "1.0.0": {} } } }));
      const r = await packagist.dependencies("other/pkg");
      expect(r.version).toBe("1.0.0");
    });

    it("handles no matching version", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: {} } }));
      const r = await packagist.dependencies("v/p");
      expect(r.dependencies).toHaveLength(0);
    });

    it("with version parameter that does not exist in versions", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { "1.0.0": { require: { a: "^1" } } } } }));
      const r = await packagist.dependencies("v/p", "2.0.0");
      expect(r.version).toBe("1.0.0");
      expect(r.dependencies[0].name).toBe("a");
    });

    it("with version parameter that exists in versions", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: { "2.0.0": { require: { b: "^2" } }, "1.0.0": { require: { a: "^1" } } } } }));
      const r = await packagist.dependencies("v/p", "2.0.0");
      expect(r.version).toBe("2.0.0");
      expect(r.dependencies[0].name).toBe("b");
    });

    it("with version parameter null and versions empty", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { versions: {} } }));
      const r = await packagist.dependencies("v/p", undefined);
      expect(r.version).toBeUndefined();
      expect(r.dependencies).toEqual([]);
    });
  });

  describe("downloads", () => {
    it("maps daily/monthly", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy.mockResolvedValueOnce(okJson({ package: { downloads: { total: 10, monthly: 3, daily: 1 } } }));
      const d1 = await packagist.downloads("vendor/pkg", "day");
      expect(d1.downloads).toBe(1);
      spy.mockResolvedValueOnce(okJson({ package: { downloads: { total: 10, monthly: 3, daily: 1 } } }));
      const d2 = await packagist.downloads("vendor/pkg", "month");
      expect(d2.downloads).toBe(3);
    });

    it("week multiplies daily", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { downloads: { daily: 2 } } }));
      const d = await packagist.downloads("vendor/pkg", "week");
      expect(d.downloads).toBe(14);
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(packagist.downloads("vendor/pkg", "week")).rejects.toThrow("packagist stats failed");
    });

    it("falls back to 0 when downloads missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: {} }));
      const r = await packagist.downloads("v/p", "week");
      expect(r.downloads).toBe(0);
    });

    it("handles missing package object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await packagist.downloads("v/p", "day");
      expect(r.downloads).toBe(0);
    });

    it("handles missing daily field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { downloads: { monthly: 100 } } }));
      const r = await packagist.downloads("v/p", "day");
      expect(r.downloads).toBe(0);
    });

    it("handles missing monthly field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { downloads: { daily: 5 } } }));
      const r = await packagist.downloads("v/p", "month");
      expect(r.downloads).toBe(0);
    });
  });
});
