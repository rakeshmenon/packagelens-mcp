import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  detectEcosystemFromPackageName,
  detectEcosystemFromContext,
  detectEcosystem,
  getLikelyEcosystems,
  getLikelyEcosystemsWithMeta,
  detectEcosystemsFromCodebase,
} from "../src/ecosystem-detector.js";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("ecosystem-detector", () => {
  describe("detectEcosystemFromPackageName", () => {
    it("detects npm from scoped packages", () => {
      expect(detectEcosystemFromPackageName("@types/node")).toBe("npm");
      expect(detectEcosystemFromPackageName("@angular/core")).toBe("npm");
    });

    it("detects npm from common package names", () => {
      expect(detectEcosystemFromPackageName("react")).toBe("npm");
      expect(detectEcosystemFromPackageName("vue")).toBe("npm");
      expect(detectEcosystemFromPackageName("express")).toBe("npm");
      expect(detectEcosystemFromPackageName("axios")).toBe("npm");
    });

    it("detects pypi from common package names", () => {
      expect(detectEcosystemFromPackageName("django")).toBe("pypi");
      expect(detectEcosystemFromPackageName("flask")).toBe("pypi");
      expect(detectEcosystemFromPackageName("requests")).toBe("pypi");
      expect(detectEcosystemFromPackageName("numpy")).toBe("pypi");
    });

    it("detects rubygems from common package names", () => {
      expect(detectEcosystemFromPackageName("rails")).toBe("rubygems");
      expect(detectEcosystemFromPackageName("sinatra")).toBe("rubygems");
      expect(detectEcosystemFromPackageName("rspec")).toBe("rubygems");
    });

    it("detects crates from common package names", () => {
      expect(detectEcosystemFromPackageName("tokio")).toBe("crates");
      expect(detectEcosystemFromPackageName("serde")).toBe("crates");
      expect(detectEcosystemFromPackageName("actix")).toBe("crates");
    });

    it("detects packagist from vendor/package format", () => {
      expect(detectEcosystemFromPackageName("symfony/console")).toBe("packagist");
      expect(detectEcosystemFromPackageName("laravel/framework")).toBe("packagist");
    });

    it("detects hex from common package names", () => {
      expect(detectEcosystemFromPackageName("phoenix")).toBe("hex");
      expect(detectEcosystemFromPackageName("ecto")).toBe("hex");
    });

    it("returns null for unknown packages", () => {
      expect(detectEcosystemFromPackageName("unknown-package")).toBeNull();
    });
  });

  describe("detectEcosystemFromContext", () => {
    it("detects npm from JavaScript/TypeScript keywords", () => {
      expect(detectEcosystemFromContext("javascript library")).toBe("npm");
      expect(detectEcosystemFromContext("typescript package")).toBe("npm");
      expect(detectEcosystemFromContext("node.js module")).toBe("npm");
      expect(detectEcosystemFromContext("react component")).toBe("npm");
    });

    it("detects npm from short keywords with word boundaries", () => {
      expect(detectEcosystemFromContext("js library")).toBe("npm");
      expect(detectEcosystemFromContext("ts package")).toBe("npm");
      expect(detectEcosystemFromContext("using jsx")).toBe("npm");
      // Should NOT match when not a word boundary
      expect(detectEcosystemFromContext("jobs listing")).not.toBe("npm");
    });

    it("detects pypi from Python keywords", () => {
      expect(detectEcosystemFromContext("python library")).toBe("pypi");
      expect(detectEcosystemFromContext("django package")).toBe("pypi");
      expect(detectEcosystemFromContext("machine learning in python")).toBe("pypi");
    });

    it("detects pypi from short keywords with word boundaries", () => {
      expect(detectEcosystemFromContext("py script")).toBe("pypi");
      expect(detectEcosystemFromContext("ml library")).toBe("pypi");
      expect(detectEcosystemFromContext("ai package")).toBe("pypi");
    });

    it("detects rubygems from Ruby keywords", () => {
      expect(detectEcosystemFromContext("ruby gem")).toBe("rubygems");
      expect(detectEcosystemFromContext("rails plugin")).toBe("rubygems");
    });

    it("detects crates from Rust keywords", () => {
      expect(detectEcosystemFromContext("rust crate")).toBe("crates");
      expect(detectEcosystemFromContext("cargo package")).toBe("crates");
    });

    it("detects packagist from PHP keywords", () => {
      expect(detectEcosystemFromContext("php library")).toBe("packagist");
      expect(detectEcosystemFromContext("composer package")).toBe("packagist");
    });

    it("detects hex from Elixir keywords", () => {
      expect(detectEcosystemFromContext("elixir library")).toBe("hex");
      expect(detectEcosystemFromContext("phoenix plugin")).toBe("hex");
    });

    it("detects hex from short keywords with word boundaries", () => {
      expect(detectEcosystemFromContext("ex module")).toBe("hex");
      // Should NOT match when not a word boundary
      expect(detectEcosystemFromContext("text editor")).not.toBe("hex");
    });

    it("returns null when no context matches", () => {
      expect(detectEcosystemFromContext("random text")).toBeNull();
    });
  });

  describe("detectEcosystem", () => {
    it("prioritizes package name over context", () => {
      const result = detectEcosystem("react", "python library");
      expect(result.ecosystem).toBe("npm");
      expect(result.confidence).toBe("high");
    });

    it("uses context when package name doesn't match", () => {
      const result = detectEcosystem("mypackage", "python library");
      expect(result.ecosystem).toBe("pypi");
      expect(result.confidence).toBe("medium");
    });

    it("returns null with low confidence when nothing matches", () => {
      const result = detectEcosystem("unknown", "random text");
      expect(result.ecosystem).toBeNull();
      expect(result.confidence).toBe("low");
    });

    it("works with only package name", () => {
      const result = detectEcosystem("django");
      expect(result.ecosystem).toBe("pypi");
      expect(result.confidence).toBe("high");
    });

    it("works with only context", () => {
      const result = detectEcosystem(undefined, "rust async library");
      expect(result.ecosystem).toBe("crates");
      expect(result.confidence).toBe("medium");
    });
  });

  describe("getLikelyEcosystems", () => {
    it("returns empty array for generic queries without ecosystem context", () => {
      const ecosystems = getLikelyEcosystems("http client");
      expect(ecosystems).toEqual([]);
    });

    it("returns npm for JavaScript-related queries", () => {
      const ecosystems = getLikelyEcosystems("javascript http client");
      expect(ecosystems).toContain("npm");
    });

    it("returns pypi for Python-related queries", () => {
      const ecosystems = getLikelyEcosystems("python http client");
      expect(ecosystems).toContain("pypi");
    });

    it("returns crates for Rust-related queries", () => {
      const ecosystems = getLikelyEcosystems("rust async runtime");
      expect(ecosystems).toContain("crates");
    });

    it("returns rubygems for Ruby-related queries", () => {
      const ecosystems = getLikelyEcosystems("ruby web framework");
      expect(ecosystems).toContain("rubygems");
    });

    it("returns packagist for PHP-related queries", () => {
      const ecosystems = getLikelyEcosystems("php framework");
      expect(ecosystems).toContain("packagist");
    });

    it("returns hex for Elixir-related queries", () => {
      const ecosystems = getLikelyEcosystems("elixir web framework");
      expect(ecosystems).toContain("hex");
    });

    it("returns multiple ecosystems when multiple keywords match", () => {
      const ecosystems = getLikelyEcosystems("javascript and python libraries");
      expect(ecosystems).toContain("npm");
      expect(ecosystems).toContain("pypi");
    });

    it("returns empty array for queries without specific ecosystem keywords", () => {
      const ecosystems = getLikelyEcosystems("find serialization libraries");
      expect(ecosystems).toEqual([]);
    });

    it("returns empty array for empty queries", () => {
      const ecosystems = getLikelyEcosystems("");
      expect(ecosystems).toEqual([]);
    });
  });

  describe("detectEcosystemsFromCodebase", () => {
    let testDir: string;

    beforeEach(() => {
      // Create a unique temporary directory for each test
      testDir = join(tmpdir(), `packagelens-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      mkdirSync(testDir, { recursive: true });
    });

    afterEach(() => {
      // Clean up test directory
      try {
        rmSync(testDir, { recursive: true, force: true });
      } catch {
        // Ignore errors during cleanup
      }
    });

    it("detects npm from package.json", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("npm");
    });

    it("detects pypi from requirements.txt", () => {
      writeFileSync(join(testDir, "requirements.txt"), "");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("pypi");
    });

    it("detects rubygems from Gemfile", () => {
      writeFileSync(join(testDir, "Gemfile"), "");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("rubygems");
    });

    it("detects crates from Cargo.toml", () => {
      writeFileSync(join(testDir, "Cargo.toml"), "");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("crates");
    });

    it("detects packagist from composer.json", () => {
      writeFileSync(join(testDir, "composer.json"), "{}");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("packagist");
    });

    it("detects hex from mix.exs", () => {
      writeFileSync(join(testDir, "mix.exs"), "");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("hex");
    });

    it("detects multiple ecosystems in monorepo", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      writeFileSync(join(testDir, "requirements.txt"), "");
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toContain("npm");
      expect(ecosystems).toContain("pypi");
    });

    it("returns empty array for directory without package files", () => {
      const ecosystems = detectEcosystemsFromCodebase(testDir);
      expect(ecosystems).toEqual([]);
    });
  });

  describe("getLikelyEcosystems with codebase detection", () => {
    let testDir: string;

    beforeEach(() => {
      testDir = join(tmpdir(), `packagelens-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      mkdirSync(testDir, { recursive: true });
    });

    afterEach(() => {
      try {
        rmSync(testDir, { recursive: true, force: true });
      } catch {
        // Ignore errors during cleanup
      }
    });

    it("uses codebase detection when query has no ecosystem keywords", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      const ecosystems = getLikelyEcosystems("http client", testDir);
      expect(ecosystems).toContain("npm");
    });

    it("prefers query keywords over codebase detection", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      const ecosystems = getLikelyEcosystems("python http client", testDir);
      expect(ecosystems).toContain("pypi");
      expect(ecosystems).not.toContain("npm");
    });

    it("detects from codebase when cwd is provided but query has no keywords", () => {
      writeFileSync(join(testDir, "Cargo.toml"), "");
      const ecosystems = getLikelyEcosystems("find web frameworks", testDir);
      expect(ecosystems).toContain("crates");
    });

    it("returns empty array when cwd is not provided and query has no keywords", () => {
      // Not passing cwd parameter
      const ecosystems = getLikelyEcosystems("http client");
      expect(ecosystems).toEqual([]);
    });
  });

  describe("getLikelyEcosystemsWithMeta", () => {
    let testDir: string;

    beforeEach(() => {
      testDir = join(tmpdir(), `packagelens-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      mkdirSync(testDir, { recursive: true });
    });

    afterEach(() => {
      try {
        rmSync(testDir, { recursive: true, force: true });
      } catch {
        // Ignore errors during cleanup
      }
    });

    it("returns query detection method when keywords are found", () => {
      const result = getLikelyEcosystemsWithMeta("Python http client", testDir);
      expect(result.ecosystems).toContain("pypi");
      expect(result.detectionMethod).toBe("query");
      expect(result.manifestFiles).toBeUndefined();
    });

    it("returns codebase detection method when no keywords but manifest files exist", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      const result = getLikelyEcosystemsWithMeta("http client", testDir);
      expect(result.ecosystems).toContain("npm");
      expect(result.detectionMethod).toBe("codebase");
      expect(result.manifestFiles).toContain("package.json");
    });

    it("returns none detection method when no keywords and no manifest files", () => {
      const result = getLikelyEcosystemsWithMeta("http client", testDir);
      expect(result.ecosystems).toEqual([]);
      expect(result.detectionMethod).toBe("none");
      expect(result.manifestFiles).toBeUndefined();
    });

    it("prefers query keywords over codebase detection", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      const result = getLikelyEcosystemsWithMeta("Rust async runtime", testDir);
      expect(result.ecosystems).toContain("crates");
      expect(result.ecosystems).not.toContain("npm");
      expect(result.detectionMethod).toBe("query");
    });

    it("includes all manifest files when multiple ecosystems detected from codebase", () => {
      writeFileSync(join(testDir, "package.json"), "{}");
      writeFileSync(join(testDir, "requirements.txt"), "");
      const result = getLikelyEcosystemsWithMeta("web frameworks", testDir);
      expect(result.ecosystems).toContain("npm");
      expect(result.ecosystems).toContain("pypi");
      expect(result.detectionMethod).toBe("codebase");
      expect(result.manifestFiles).toContain("package.json");
      expect(result.manifestFiles).toContain("requirements.txt");
    });
  });
});
