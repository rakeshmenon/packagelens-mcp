import { describe, it, expect, vi, beforeEach } from "vitest";
import * as hex from "../../src/providers/hex.js";
import * as http from "../../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });

describe("providers/hex", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("search", () => {
    it("returns search results with metadata", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([
        {
          name: "phoenix",
          meta: { description: "Web framework", links: { "GitHub": "https://github.com/phoenixframework/phoenix" } },
          releases: [{ version: "1.7.0" }],
          downloads: { week: 50000 },
        },
        {
          name: "ecto",
          meta: { description: "Database wrapper" },
          releases: [{ version: "3.10.0" }],
          downloads: { week: 60000 },
        },
      ]));

      const result = await hex.search("phoenix", 10);
      expect(result.total).toBe(2);
      expect(result.results).toHaveLength(2);
      expect(result.results[0].name).toBe("phoenix");
      expect(result.results[0].description).toBe("Web framework");
      expect(result.results[0].version).toBe("1.7.0");
      expect(result.results[0].score).toBe(50000);
    });

    it("limits results to specified size", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([
        { name: "pkg1", releases: [{ version: "1.0.0" }] },
        { name: "pkg2", releases: [{ version: "1.0.0" }] },
        { name: "pkg3", releases: [{ version: "1.0.0" }] },
      ]));

      const result = await hex.search("test", 2);
      expect(result.results).toHaveLength(2);
    });

    it("handles missing optional fields", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([
        { name: "minimal" },
      ]));

      const result = await hex.search("minimal", 10);
      expect(result.results[0].name).toBe("minimal");
      expect(result.results[0].version).toBe("");
      expect(result.results[0].description).toBeUndefined();
    });

    it("throws on API error", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.search("nonexistent", 10)).rejects.toThrow("Hex search failed");
    });
  });

  describe("readme", () => {
    it("fetches package metadata", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [{ version: "1.7.0" }],
        meta: {
          description: "Productive web framework",
          links: {
            "GitHub": "https://github.com/phoenixframework/phoenix",
            "Homepage": "https://phoenixframework.org",
          },
        },
        docs_html_url: "https://hexdocs.pm/phoenix",
      }));

      const result = await hex.readme("phoenix");
      expect(result.name).toBe("phoenix");
      expect(result.version).toBe("1.7.0");
      expect(result.readme).toBe("Productive web framework");
      expect(result.repository).toBe("https://github.com/phoenixframework/phoenix");
      expect(result.homepage).toBe("https://phoenixframework.org");
    });

    it("uses docs_html_url as fallback homepage", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "pkg",
        meta: {},
        docs_html_url: "https://hexdocs.pm/pkg",
      }));

      const result = await hex.readme("pkg");
      expect(result.homepage).toBe("https://hexdocs.pm/pkg");
    });

    it("throws on API error", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.readme("nonexistent")).rejects.toThrow("Hex package fetch failed");
    });
  });

  describe("versions", () => {
    it("returns all versions sorted newest first", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [
          { version: "1.6.0", inserted_at: "2021-09-01T00:00:00Z" },
          { version: "1.7.0", inserted_at: "2023-01-01T00:00:00Z" },
          { version: "1.5.0", inserted_at: "2020-05-01T00:00:00Z" },
        ],
      }));

      const result = await hex.versions("phoenix");
      expect(result.versions).toHaveLength(3);
      expect(result.versions[0].version).toBe("1.7.0");
      expect(result.versions[1].version).toBe("1.6.0");
      expect(result.versions[2].version).toBe("1.5.0");
    });

    it("applies limit option", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [
          { version: "1.7.0", inserted_at: "2023-01-01T00:00:00Z" },
          { version: "1.6.0", inserted_at: "2021-09-01T00:00:00Z" },
          { version: "1.5.0", inserted_at: "2020-05-01T00:00:00Z" },
        ],
      }));

      const result = await hex.versions("phoenix", { limit: 2 });
      expect(result.versions).toHaveLength(2);
      expect(result.versions[0].version).toBe("1.7.0");
    });

    it("filters by since date", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [
          { version: "1.7.0", inserted_at: "2023-01-01T00:00:00Z" },
          { version: "1.6.0", inserted_at: "2021-09-01T00:00:00Z" },
          { version: "1.5.0", inserted_at: "2020-05-01T00:00:00Z" },
        ],
      }));

      const result = await hex.versions("phoenix", { since: "2022-01-01" });
      expect(result.versions).toHaveLength(1);
      expect(result.versions[0].version).toBe("1.7.0");
    });

    it("throws on API error", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.versions("nonexistent")).rejects.toThrow("Hex versions failed");
    });

    it("handles missing inserted_at dates", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        releases: [
          { version: "1.7.0" }, // missing inserted_at
          { version: "1.6.0", inserted_at: "2021-09-01T00:00:00Z" },
        ],
      }));

      const result = await hex.versions("phoenix");
      expect(result.versions).toHaveLength(2);
      // After sorting, the one with date comes first
      expect(result.versions[0].version).toBe("1.6.0");
      expect(result.versions[1].date).toBe(new Date(0).toISOString());
    });

    it("handles missing releases field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "empty-pkg",
        // releases field is undefined
      }));

      const result = await hex.versions("empty-pkg");
      expect(result.versions).toHaveLength(0);
    });
  });

  describe("dependencies", () => {
    it("fetches dependencies for specific version", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        version: "1.7.0",
        requirements: {
          "plug": { requirement: "~> 1.14", optional: false },
          "phoenix_pubsub": { requirement: "~> 2.1", optional: false },
          "telemetry": { requirement: "~> 1.0", optional: true },
        },
      }));

      const result = await hex.dependencies("phoenix", "1.7.0");
      expect(result.name).toBe("phoenix");
      expect(result.version).toBe("1.7.0");
      expect(result.dependencies).toHaveLength(3);
      expect(result.dependencies[0].name).toBe("plug");
      expect(result.dependencies[0].version).toBe("~> 1.14");
    });

    it("fetches latest version when not specified", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy.mockResolvedValueOnce(okJson({
        releases: [{ version: "1.7.0" }],
      }));
      spy.mockResolvedValueOnce(okJson({
        version: "1.7.0",
        requirements: {
          "plug": { requirement: "~> 1.14" },
        },
      }));

      const result = await hex.dependencies("phoenix");
      expect(result.version).toBe("1.7.0");
      expect(result.dependencies).toHaveLength(1);
    });

    it("handles missing requirements field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        version: "1.0.0",
      }));

      const result = await hex.dependencies("pkg", "1.0.0");
      expect(result.dependencies).toHaveLength(0);
    });

    it("throws when no releases found", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        releases: [],
      }));

      await expect(hex.dependencies("pkg")).rejects.toThrow("No releases found for package");
    });

    it("throws on API error", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.dependencies("nonexistent", "1.0.0")).rejects.toThrow("Hex release fetch failed");
    });

    it("throws when package fetch fails (no version)", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.dependencies("nonexistent")).rejects.toThrow("Hex package fetch failed");
    });

    it("handles missing requirement field in dependencies", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        version: "1.0.0",
        requirements: {
          "dep-without-req": {}, // missing requirement field
          "dep-with-req": { requirement: "~> 1.0" },
        },
      }));

      const result = await hex.dependencies("pkg", "1.0.0");
      expect(result.dependencies).toHaveLength(2);
      const depWithoutReq = result.dependencies.find(d => d.name === "dep-without-req");
      expect(depWithoutReq?.version).toBe("*");
    });
  });

  describe("downloads", () => {
    it("returns weekly download count", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "phoenix",
        downloads: {
          week: 50000,
        },
      }));

      const result = await hex.downloads("phoenix");
      expect(result.downloads).toBe(50000);
      expect(result.package).toBe("phoenix");
    });

    it("returns 0 when downloads not available", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        name: "pkg",
      }));

      const result = await hex.downloads("pkg");
      expect(result.downloads).toBe(0);
    });

    it("throws on API error", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("Not Found", { status: 404 }));
      await expect(hex.downloads("nonexistent")).rejects.toThrow("Hex downloads failed");
    });
  });
});
