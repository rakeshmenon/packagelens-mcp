import { describe, it, expect, vi, beforeEach } from "vitest";
import * as pypi from "../../src/providers/pypi.js";
import * as http from "../../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });

describe("providers/pypi", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pypi.clearPackageListCache();
  });

  describe("search", () => {
    it("searches packages using Simple API", async () => {
      // Mock the Simple API response
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        projects: [
          { name: "requests" },
          { name: "requests-toolbelt" },
          { name: "requests-mock" }
        ]
      }));

      const result = await pypi.search("requests", 5);
      expect(result.total).toBe(3);
      expect(result.results).toHaveLength(3);
      expect(result.results[0].name).toBe("requests");
    });

    it("filters by keyword", async () => {
      // Mock the Simple API response
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        projects: [
          { name: "requests" },
          { name: "requests-toolbelt" },
          { name: "http-client" }
        ]
      }));

      const result = await pypi.search("requests toolbelt", 10);
      expect(result.total).toBe(1);
      expect(result.results[0].name).toBe("requests-toolbelt");
    });

    it("returns empty for no matches", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        projects: [{ name: "foo" }, { name: "bar" }]
      }));

      const result = await pypi.search("nonexistent", 10);
      expect(result.total).toBe(0);
      expect(result.results).toHaveLength(0);
    });

    it("returns empty for empty query", async () => {
      const result = await pypi.search("  ", 10);
      expect(result.total).toBe(0);
      expect(result.results).toHaveLength(0);
    });

    it("throws when Simple API fails", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Server Error", { status: 500 }));
      await expect(pypi.search("test", 10)).rejects.toThrow("PyPI simple API failed");
    });

    it("handles missing projects field in response", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({})); // No projects field
      const result = await pypi.search("test", 10);
      expect(result.total).toBe(0);
      expect(result.results).toHaveLength(0);
    });

    it("handles metadata fetch failure gracefully", async () => {
      const spy = vi.spyOn(http, "httpGet");
      // First call: Simple API success
      spy.mockResolvedValueOnce(okJson({
        projects: [{ name: "test-pkg" }]
      }));
      // Second call: Metadata fetch fails
      spy.mockResolvedValueOnce(new Response("Not Found", { status: 404 }));

      const result = await pypi.search("test", 10);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].name).toBe("test-pkg");
      expect(result.results[0].description).toBeUndefined();
    });

    it("handles missing metadata fields", async () => {
      const spy = vi.spyOn(http, "httpGet");
      // First call: Simple API
      spy.mockResolvedValueOnce(okJson({
        projects: [{ name: "test-pkg" }]
      }));
      // Second call: Metadata with missing fields
      spy.mockResolvedValueOnce(okJson({
        info: {} // Missing summary, home_page, project_urls
      }));

      const result = await pypi.search("test", 10);
      expect(result.results[0].description).toBeUndefined();
      expect(result.results[0].links.repository).toBeUndefined();
      expect(result.results[0].links.homepage).toBeUndefined();
    });

    it("reuses cache when not expired", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy.mockResolvedValueOnce(okJson({
        projects: [{ name: "cached-pkg" }]
      }));
      spy.mockResolvedValueOnce(okJson({
        info: { summary: "test" }
      }));

      // First search - populates cache
      await pypi.search("cached", 10);
      expect(spy).toHaveBeenCalledTimes(2); // Simple API + metadata

      // Second search with same query - should reuse cache
      spy.mockClear();
      spy.mockResolvedValueOnce(okJson({
        info: { summary: "test" }
      }));
      await pypi.search("cached", 10);
      // Should only call metadata, not Simple API
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe("readme", () => {
    it("maps description + repo", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "requests", version: "2", description: "desc", project_urls: { Source: "s" }, home_page: "h" } }));
      const r = await pypi.readme("requests");
      expect(r.name).toBe("requests");
      expect(r.readme).toBe("desc");
    });

    it("handles missing project_urls", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "pkg", version: "1", description: "d" } }));
      const r = await pypi.readme("pkg");
      expect(r.repository).toBeUndefined();
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(pypi.readme("x")).rejects.toThrow("pypi package fetch failed");
    });

    it("with missing description but project_urls present", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "pkg", version: "1", project_urls: { Source: "https://github.com/u/r" } } }));
      const r = await pypi.readme("pkg");
      expect(r.repository).toContain("github.com");
      expect(r.readme).toBeUndefined();
    });

    it("handles missing info object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await pypi.readme("pkg");
      expect(r.name).toBe("pkg");
      expect(r.version).toBeUndefined();
    });

    it("handles no matching project_url key", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { name: "pkg", version: "1", project_urls: { Homepage: "https://example.com" } } }));
      const r = await pypi.readme("pkg");
      expect(r.repository).toBeUndefined();
    });
  });

  describe("versions", () => {
    it("returns releases list", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: { "1.0.0": [{ upload_time_iso_8601: "2024-01-01T00:00:00Z" }] } }));
      const v = await pypi.versions("requests");
      expect(v.versions[0].version).toBe("1.0.0");
    });

    it("applies since and limit", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: {
        "1.0.0": [{ upload_time_iso_8601: "2024-01-01T00:00:00Z" }],
        "0.9.0": [{ upload_time_iso_8601: "2020-01-01T00:00:00Z" }],
      } }));
      const v = await pypi.versions("requests", { since: "2021-01-01", limit: 1 });
      expect(v.versions).toHaveLength(1);
    });

    it("handles invalid since", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: { "1.0.0": [{ upload_time_iso_8601: "2024-01-01T00:00:00Z" }] } }));
      const v = await pypi.versions("requests", { since: "not-a-date" });
      expect(v.versions.length).toBeGreaterThan(0);
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(pypi.versions("x")).rejects.toThrow("pypi versions failed");
    });

    it("handles empty releases", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: {} }));
      const r = await pypi.versions("pkg");
      expect(r.versions).toHaveLength(0);
    });

    it("handles missing releases object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await pypi.versions("pkg");
      expect(r.versions).toHaveLength(0);
    });

    it("handles missing files array in release", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: { "1.0.0": [] } }));
      const r = await pypi.versions("pkg");
      expect(r.versions[0].version).toBe("1.0.0");
      expect(typeof r.versions[0].date).toBe("string");
    });

    it("handles missing upload_time_iso_8601 in file", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ releases: { "1.0.0": [{}] } }));
      const r = await pypi.versions("pkg");
      expect(r.versions[0].version).toBe("1.0.0");
      expect(typeof r.versions[0].date).toBe("string");
    });
  });

  describe("dependencies", () => {
    it("parses requires_dist", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "2", requires_dist: ["packaging (>=20.0)"] } }));
      const d = await pypi.dependencies("requests");
      expect(d.dependencies[0].name).toBe("packaging");
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(pypi.dependencies("x")).rejects.toThrow("pypi package failed");
    });

    it("with empty requires_dist", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "1" } }));
      const r = await pypi.dependencies("pkg");
      expect(r.dependencies).toHaveLength(0);
    });

    it("handles missing info object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await pypi.dependencies("pkg");
      expect(r.dependencies).toHaveLength(0);
      expect(r.version).toBeUndefined();
    });

    it("handles malformed requires_dist entry", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "1", requires_dist: [""] } }));
      const r = await pypi.dependencies("pkg");
      expect(r.dependencies[0].name).toBe("");
    });

    it("handles requires_dist entry with package name only", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ info: { version: "1", requires_dist: ["packaging"] } }));
      const r = await pypi.dependencies("pkg");
      expect(r.dependencies[0].name).toBe("packaging");
      expect(r.dependencies[0].version).toBe("packaging");
    });
  });

  describe("downloads", () => {
    it("throws", () => {
      expect(() => pypi.downloads()).toThrowError();
    });
  });
});
