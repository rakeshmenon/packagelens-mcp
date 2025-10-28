import { describe, it, expect, vi, beforeEach } from "vitest";
import * as npmProv from "../../src/providers/npm.js";

describe("providers/npm", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("search", () => {
    it("delegates to searchNpm with weights", async () => {
      const mod = await import("../../src/npm.js");
      vi.spyOn(mod, "searchNpm").mockResolvedValue({ total: 1, results: [{ name: "x", version: "1", links: {}, score: 0 }] });
      const out = await npmProv.search("q", 10, 0, { popularity: 1 });
      expect(out.total).toBe(1);
      expect(mod.searchNpm).toHaveBeenCalledWith("q", 10, 0, { popularity: 1 });
    });
  });

  describe("readme", () => {
    it("delegates to getReadme", async () => {
      const mod = await import("../../src/npm.js");
      vi.spyOn(mod, "getReadme").mockResolvedValue({ name: "x" });
      const out = await npmProv.readme("x");
      expect(out.name).toBe("x");
    });
  });

  describe("versions", () => {
    it("passes through options", async () => {
      const mod = await import("../../src/npm.js");
      vi.spyOn(mod, "getPackageVersions").mockResolvedValue({ name: "x", versions: [] });
      await npmProv.versions("x", { limit: 5, since: "2024-01-01" });
      expect(mod.getPackageVersions).toHaveBeenCalledWith("x", 5, "2024-01-01");
    });
  });

  describe("dependencies", () => {
    it("passes depth/includeDev", async () => {
      const mod = await import("../../src/npm.js");
      vi.spyOn(mod, "getPackageDependencies").mockResolvedValue({ name: "x", version: "1", dependencies: [] });
      await npmProv.dependencies("x", "1", { depth: 2, includeDevDependencies: true });
      expect(mod.getPackageDependencies).toHaveBeenCalledWith("x", "1", 2, true);
    });
  });

  describe("downloads", () => {
    it("delegates to downloadsLast", async () => {
      const dmod = await import("../../src/downloads.js");
      vi.spyOn(dmod, "downloadsLast").mockResolvedValue({ downloads: 1, start: "s", end: "e", package: "x" });
      const out = await npmProv.downloads("x", "week");
      expect(out.downloads).toBe(1);
      expect(dmod.downloadsLast).toHaveBeenCalledWith("week", "x");
    });
  });
});
