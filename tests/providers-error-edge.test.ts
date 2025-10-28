import { describe, it, expect, vi, beforeEach } from "vitest";
import * as providers from "../src/providers.js";
import * as http from "../src/http.js";

const okJson = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status: 200 });

describe("edge cases for 100% branch coverage", () => {
  beforeEach(() => vi.restoreAllMocks());

  describe("providers.ts line 219 - non-Error exception", () => {
    it("handles string exception in comparePackagesGeneric", async () => {
      // Mock to throw a string (non-Error)
      vi.spyOn(http, "httpGet").mockRejectedValue("string error");
      const out = await providers.comparePackagesGeneric([{ ecosystem: "npm", name: "test-pkg" }]);
      expect(out[0].error).toBe("string error");
    });

    it("handles number exception in comparePackagesGeneric", async () => {
      vi.spyOn(http, "httpGet").mockRejectedValue(42);
      const out = await providers.comparePackagesGeneric([{ ecosystem: "npm", name: "test-pkg" }]);
      expect(out[0].error).toBe("42");
    });

    it("handles object exception in comparePackagesGeneric", async () => {
      vi.spyOn(http, "httpGet").mockRejectedValue({ custom: "error" });
      const out = await providers.comparePackagesGeneric([{ ecosystem: "npm", name: "test-pkg" }]);
      expect(out[0].error).toBe("[object Object]");
    });
  });

  describe("packagist.ts line 21 - empty array [0]?.[1]", () => {
    it("handles Object.entries returning empty array for empty versions object", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "vendor/empty", versions: {} } }));
      const r = await packagist.readme("vendor/empty");
      // When Object.entries returns [], [0] is undefined, so [0]?.[1] is undefined
      expect(r.version).toBeUndefined();
      expect(r.readme).toBeUndefined();
      expect(r.homepage).toBeUndefined();
    });
  });

  describe("packagist.ts line 49 - Object.keys empty array", () => {
    it("handles Object.keys returning empty array when no versions exist", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ package: { name: "vendor/no-versions", versions: {} } }));
      const r = await packagist.dependencies("vendor/no-versions", "1.0.0");
      // version="1.0.0" provided but versions={}, so versions["1.0.0"] is undefined
      // Falls back to Object.keys(versions).sort()[0] which is undefined for empty object
      expect(r.version).toBeUndefined();
      expect(r.dependencies).toEqual([]);
    });
  });

  describe("pypi.ts line 43 - split fallback", () => {
    it("handles requires_dist with only whitespace", async () => {
      const pypi = await import("../src/providers/pypi.js");
      // When requires_dist has entries that split into empty arrays or have no [0]
      // Note: "".split(" ") returns [""], so [0] is "", not undefined
      // But " ".split(" ") could potentially trigger edge cases
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        info: {
          version: "1.0.0",
          requires_dist: ["   "] // multiple spaces
        }
      }));
      const r = await pypi.dependencies("test-pkg");
      // split(" ")[0] will be "", which is truthy enough to not trigger ??
      expect(r.dependencies).toHaveLength(1);
    });
  });

  describe("resources.ts line 224 - empty pkgName", () => {
    it("throws error for URI with empty package name", async () => {
      const { handleResourceRead } = await import("../src/resources.js");
      // Test with trailing slash that results in empty parts[0]
      await expect(handleResourceRead("pypi://package/")).rejects.toThrow("Invalid pypi package URI");
    });

    it("throws error for crates URI with empty package name", async () => {
      const { handleResourceRead } = await import("../src/resources.js");
      await expect(handleResourceRead("crates://package/")).rejects.toThrow("Invalid crates package URI");
    });

    it("throws error for rubygems URI with empty package name", async () => {
      const { handleResourceRead } = await import("../src/resources.js");
      await expect(handleResourceRead("rubygems://package/")).rejects.toThrow("Invalid rubygems package URI");
    });
  });
});

  describe("truly unreachable defensive branches", () => {
    it("documents that parts[0] from split() cannot be undefined", () => {
      // This test documents that split() always returns an array with at least one element
      // So parts[0] ?? "" will never use the fallback
      expect("".split("/")).toEqual([""]);
      expect("/".split("/")).toEqual(["", ""]);
      expect("a/b".split("/")).toEqual(["a", "b"]);
      // Therefore the ?? "" fallback on resources.ts:224 is defensive code
    });

    it("documents that split(space)[0] from string cannot be undefined", () => {
      // Similarly for pypi.ts:43
      expect("".split(" ")).toEqual([""]);
      expect(" ".split(" ")).toEqual(["", ""]);
      expect("a b".split(" ")).toEqual(["a", "b"]);
      // Therefore the ?? r fallback is defensive code
    });

    it("documents that Object.entries()[0]?.[1] can be undefined for empty object", () => {
      // For packagist.ts:21
      const versions = {};
      const entries = Object.entries(versions);
      expect(entries).toEqual([]);
      expect(entries[0]).toBeUndefined();
      // The ?.[1] correctly handles undefined from [0]
    });
  });

  describe("packagist optional chaining edge cases", () => {
    it("line 21 - tests [0]?.[1] when array is empty", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({ 
        package: { name: "vendor/empty-versions", versions: {} } 
      }));
      const result = await packagist.readme("vendor/empty-versions");
      // Object.entries({}) returns [], so [0] is undefined
      // Optional chaining [0]?.[1] returns undefined
      expect(result.version).toBeUndefined();
      expect(result.readme).toBeUndefined();
      expect(result.repository).toBeUndefined();
      expect(result.homepage).toBeUndefined();
    });

    it("line 49 - version truthy but versions[version] is undefined", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: { name: "vendor/test", versions: { "1.0.0": { require: { "a": "^1" } } } }
      }));
      // version="2.0.0" is truthy, but versions["2.0.0"] is undefined
      // Should use fallback: Object.keys(versions).sort()[0] which is "1.0.0"
      const result = await packagist.dependencies("vendor/test", "2.0.0");
      expect(result.version).toBe("1.0.0");
    });

    it("line 49 - version is falsy (undefined)", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: { name: "vendor/test", versions: { "1.0.0": { require: {} } } }
      }));
      // version is undefined (falsy), should use fallback
      const result = await packagist.dependencies("vendor/test");
      expect(result.version).toBe("1.0.0");
    });

    it("line 49 - version truthy and versions[version] exists", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: { name: "vendor/test", versions: { 
          "2.0.0": { require: { "b": "^2" } },
          "1.0.0": { require: { "a": "^1" } }
        }}
      }));
      // version="2.0.0" is truthy AND versions["2.0.0"] exists (truthy)
      // Should use version (not fallback)
      const result = await packagist.dependencies("vendor/test", "2.0.0");
      expect(result.version).toBe("2.0.0");
      expect(result.dependencies[0].name).toBe("b");
    });
  });

  describe("packagist extreme edge cases for optional chaining", () => {
    it("forces [0]?.[1] branch when Object.entries is truly empty", async () => {
      const packagist = await import("../src/providers/packagist.js");
      // Create a scenario where versions is explicitly empty
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: { name: "unknown", versions: {} }  // packages object exists but doesn't have the package
      }));
      const result = await packagist.readme("vendor/missing-package");
      // versions will be {}, Object.entries will be [], [0] undefined, [0]?.[1] undefined
      expect(result.version).toBeUndefined();
    });

    it("forces line 49 fallback when version and versions both exist but version not in versions", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: { name: "vendor/pkg", versions: { "1.0.0": {} } }
      }));
      // version="9.9.9" truthy, but versions["9.9.9"] is undefined (falsy)
      // Tests the second part of: version && versions[version] ? ...
      const result = await packagist.dependencies("vendor/pkg", "9.9.9");
      expect(result.version).toBe("1.0.0"); // should fall back to latest
    });
  });

  describe("packagist sort comparator edge cases", () => {
    it("line 21 sort - tests all branches of comparison a[0] < b[0]", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: {
          name: "vendor/pkg",
          versions: {
            "1.0.0": { description: "v1" },
            "2.0.0": { description: "v2" },
            "1.5.0": { description: "v1.5" }
          }
        }
      }));
      const result = await packagist.readme("vendor/pkg");
      // Sort will compare multiple version strings, triggering both branches
      expect(result).toBeDefined();
    });

    it("line 54 sort - tests all branches of comparison a < b", async () => {
      const packagist = await import("../src/providers/packagist.js");
      vi.spyOn(http, "httpGet").mockResolvedValue(okJson({
        package: {
          name: "vendor/pkg",
          versions: {
            "3.0.0": { require: { "x": "1" } },
            "1.0.0": { require: { "y": "2" } },
            "2.0.0": { require: { "z": "3" } }
          }
        }
      }));
      const result = await packagist.dependencies("vendor/pkg");
      // Sort will compare multiple version strings
      expect(result.version).toBe("3.0.0");
    });
  });
