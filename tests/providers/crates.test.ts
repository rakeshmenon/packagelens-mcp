import { describe, it, expect, vi, beforeEach } from "vitest";
import * as crates from "../../src/providers/crates.js";
import * as http from "../../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });
const okText = (body: string): Response => new Response(body, { headers: { "content-type": "text/plain" }, status: 200 });

describe("providers/crates", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("search", () => {
    it("returns mapped packages", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [{ name: "serde", max_version: "1.0.0" }], meta: { total: 1 } }));
      const r = await crates.search("serde", 5);
      expect(r.total).toBe(1);
      expect(r.results[0].name).toBe("serde");
    });

    it("computes total from crates length when meta missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [{ name: "a" }, { name: "b" }] }));
      const r = await crates.search("x", 5);
      expect(r.total).toBe(2);
    });

    it("handles empty crates array", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [] }));
      const r = await crates.search("x", 5);
      expect(r.results).toHaveLength(0);
      expect(r.total).toBe(0);
    });

    it("handles missing max_version in crate", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ crates: [{ name: "a", description: "test" }] }));
      const r = await crates.search("x", 5);
      expect(r.results[0].version).toBe("");
    });

    it("handles missing crates array with fallback", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ meta: { total: 0 } }));
      const r = await crates.search("x", 5);
      expect(r.results).toHaveLength(0);
      expect(r.total).toBe(0);
    });
  });

  describe("readme", () => {
    it("without version fetches latest and readme", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { name: "reqwest", max_version: "0.11.0", homepage: "h", repository: "s" } }))
        .mockResolvedValueOnce(okText("README"));
      const r = await crates.readme("reqwest");
      expect(r.version).toBe("0.11.0");
      expect(r.readme).toBe("README");
    });

    it("with version and missing readme is undefined", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(new Response("", { status: 500 })) // readme !ok
        .mockResolvedValueOnce(okJson({ crate: { homepage: "h", repository: "r" } })); // info
      const r = await crates.readme("serde", "1.0.0");
      expect(r.version).toBe("1.0.0");
      expect(r.readme).toBeUndefined();
    });

    it("with version and readme present", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(new Response("README CONTENT", { status: 200 }))
        .mockResolvedValueOnce(okJson({ crate: { homepage: "h", repository: "r" } }));
      const r = await crates.readme("serde", "1.0.0");
      expect(r.readme).toBe("README CONTENT");
    });

    it("without version and missing crate info", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({}))
        .mockResolvedValueOnce(new Response("", { status: 404 }));
      const r = await crates.readme("pkg");
      expect(r.name).toBe("pkg");
      expect(r.version).toBeUndefined();
      expect(r.readme).toBeUndefined();
    });

    it("without version and missing max_version", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { name: "pkg" } }))
        .mockResolvedValueOnce(new Response("", { status: 404 }));
      const r = await crates.readme("pkg");
      expect(r.version).toBeUndefined();
      expect(r.readme).toBeUndefined();
    });
  });

  describe("versions", () => {
    it("returns list", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [{ num: "1.0.0", created_at: "2024-01-01" }] }));
      const v = await crates.versions("serde");
      expect(v.versions[0].version).toBe("1.0.0");
    });

    it("applies since and limit filters", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [
        { num: "1.0.0", created_at: "2024-01-01" },
        { num: "0.9.0", created_at: "2020-01-01" },
      ] }));
      const v = await crates.versions("serde", { since: "2021-01-01", limit: 1 });
      expect(v.versions).toHaveLength(1);
    });

    it("handles empty versions list", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [] }));
      const r = await crates.versions("serde");
      expect(r.versions).toHaveLength(0);
    });

    it("default date when created_at missing", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [{ num: "1.0.0" }] }));
      const r = await crates.versions("serde");
      expect(r.versions[0].version).toBe("1.0.0");
      expect(typeof r.versions[0].date).toBe("string");
    });

    it("handles missing versions array", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({}));
      const r = await crates.versions("serde");
      expect(r.versions).toHaveLength(0);
    });

    it("handles missing num field in version", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ versions: [{ created_at: "2024-01-01" }] }));
      const r = await crates.versions("serde");
      expect(r.versions[0].version).toBe("");
    });
  });

  describe("dependencies", () => {
    it("returns runtime/dev", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(okJson({ dependencies: [{ crate_id: "serde", req: "^1" }, { crate_id: "dev-dep", req: "^1", kind: "dev" }] }));
      const d = await crates.dependencies("reqwest");
      expect(d.version).toBe("1.0.0");
      expect(d.devDependencies![0].name).toBe("dev-dep");
    });

    it("runtime-only and dev-only mapping", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(okJson({ dependencies: [{ crate_id: "serde", req: "^1" }] }));
      const r1 = await crates.dependencies("dep-runtime");
      expect(r1.dependencies).toHaveLength(1);
      spy.mockReset();
      spy
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(okJson({ dependencies: [{ crate_id: "dev", req: "^1", kind: "dev" }] }));
      const r2 = await crates.dependencies("dep-dev");
      expect(r2.devDependencies).toHaveLength(1);
    });

    it("throws on !ok response", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(new Response("", { status: 500 }));
      await expect(crates.dependencies("serde")).rejects.toThrow("crates dependencies failed");
    });

    it("handles missing max_version when no version provided", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: {} }))
        .mockResolvedValueOnce(okJson({ dependencies: [] }));
      const r = await crates.dependencies("pkg");
      expect(r.version).toBeUndefined();
    });

    it("handles missing dependencies array", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy
        .mockResolvedValueOnce(okJson({ crate: { max_version: "1.0.0" } }))
        .mockResolvedValueOnce(okJson({}));
      const r = await crates.dependencies("pkg");
      expect(r.dependencies).toHaveLength(0);
      expect(r.devDependencies).toHaveLength(0);
    });
  });

  describe("downloads", () => {
    it("sums series", async () => {
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ meta: { extra_downloads: [{ date: "2099-12-31", downloads: 2 }] } }));
      const d = await crates.downloads("serde", "day");
      expect(typeof d.downloads).toBe("number");
    });

    it("handles week and month", async () => {
      const spy = vi.spyOn(http, "httpGet");
      spy.mockResolvedValueOnce(okJson({ meta: { extra_downloads: [
        { date: "2099-12-01", downloads: 1 },
        { date: "2099-12-31", downloads: 2 },
      ] } }));
      await crates.downloads("serde", "week");
      spy.mockResolvedValueOnce(okJson({ meta: { extra_downloads: [
        { date: "2099-12-01", downloads: 1 },
        { date: "2099-12-31", downloads: 2 },
      ] } }));
      const m = await crates.downloads("serde", "month");
      expect(m.downloads).toBeGreaterThanOrEqual(0);
    });
  });
});
