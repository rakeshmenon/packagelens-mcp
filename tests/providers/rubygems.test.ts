import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ruby from "../../src/providers/rubygems.js";
import * as http from "../../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });

describe("providers/rubygems", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("search", () => {
    it("maps results", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ name: "rails", version: "1.0.0", info: "desc" }]))
      const r = await ruby.search("rails", 5);
      expect(r.total).toBe(1);
      expect(r.results[0].name).toBe("rails");
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(ruby.search("x", 5)).rejects.toThrow("rubygems search failed");
    });
  });

  describe("readme", () => {
    it("fetches gem info", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ name: "rails", version: "1" }));
      const r = await ruby.readme("rails");
      expect(r.name).toBe("rails");
    });

    it("handles missing name field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ version: "1" }));
      const r = await ruby.readme("pkg");
      expect(r.name).toBe("pkg");
    });
  });

  describe("versions", () => {
    it("returns list", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ number: "1.0.0", created_at: "2024-01-01" }]));
      const v = await ruby.versions("rails");
      expect(v.versions[0].version).toBe("1.0.0");
    });

    it("applies since and limit", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([
        { number: "1.0.0", created_at: "2024-01-01" },
        { number: "0.9.0", created_at: "2020-01-01" },
      ]));
      const v = await ruby.versions("rails", { since: "2021-01-01", limit: 1 });
      expect(v.versions).toHaveLength(1);
    });

    it("throws on !ok", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("", { status: 500 }));
      await expect(ruby.versions("x")).rejects.toThrow("rubygems versions failed");
    });

    it("handles missing number field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ created_at: "2024-01-01" }]));
      const r = await ruby.versions("pkg");
      expect(r.versions[0].version).toBe("");
    });

    it("handles missing created_at field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ number: "1.0.0" }]));
      const r = await ruby.versions("pkg");
      expect(r.versions[0].version).toBe("1.0.0");
      expect(typeof r.versions[0].date).toBe("string");
    });

    it("handles invalid since date", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([{ number: "1.0.0", created_at: "2024-01-01" }]));
      const r = await ruby.versions("pkg", { since: "not-a-date" });
      expect(r.versions.length).toBe(1);
    });

    it("handles null/undefined data", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(new Response("null", { status: 200, headers: { "content-type": "application/json" } }));
      const r = await ruby.versions("pkg");
      expect(r.versions).toHaveLength(0);
    });

    it("handles array with null items", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson([null, { number: "1.0.0", created_at: "2024-01-01" }, undefined]));
      const r = await ruby.versions("pkg");
      expect(r.versions).toHaveLength(1);
    });
  });

  describe("dependencies", () => {
    it("returns runtime/dev", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ version: "1", dependencies: { runtime: [{ name: "a", requirements: ">= 0" }], development: [{ name: "b", requirements: "~> 1" }] } }));
      const d = await ruby.dependencies("rails");
      expect(d.dependencies[0].name).toBe("a");
      expect(d.devDependencies![0].name).toBe("b");
    });

    it("handles missing dev deps", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ version: "1", dependencies: { runtime: [] } }));
      const d = await ruby.dependencies("rails");
      expect(d.devDependencies).toEqual([]);
    });

    it("handles missing version field", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ dependencies: { runtime: [] } }));
      const d = await ruby.dependencies("pkg");
      expect(d.version).toBeUndefined();
    });

    it("handles missing dependencies object", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ version: "1" }));
      const d = await ruby.dependencies("pkg");
      expect(d.dependencies).toHaveLength(0);
      expect(d.devDependencies).toHaveLength(0);
    });
  });

  describe("downloads", () => {
    it("returns total", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ downloads: 10 }));
      const d = await ruby.downloads("rails");
      expect(d.downloads).toBe(10);
    });

    it("maps to 0 when fields missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const d = await ruby.downloads("rails");
      expect(d.downloads).toBe(0);
    });
  });
});
