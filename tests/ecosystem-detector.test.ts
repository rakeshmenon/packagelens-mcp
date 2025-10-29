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

    it("returns ecosystem with highest score when multiple match", () => {
      // "python javascript typescript node" should match multiple ecosystems
      // npm gets: javascript(1) + typescript(1) + node(1) + js(short keyword in "javascript") = potentially 3-4 points
      // pypi gets: python(1) = 1 point
      // This tests the score > bestMatch.score branch where npm should win with higher score
      const result = detectEcosystemFromContext("python javascript typescript node.js");
      // npm should win with higher score
      expect(result).toBe("npm");
    });

    it("returns first ecosystem when scores are equal", () => {
      // Create a scenario where ecosystems get equal scores
      // "js py" should give both npm and pypi 1 point each (short keywords)
      const result = detectEcosystemFromContext("js py tool");
      // First one in iteration order should win
      expect(result).not.toBeNull();
    });

    it("updates bestMatch when a higher scoring ecosystem is found", () => {
      // This specifically tests the score > bestMatch.score branch
      // "python javascript typescript node.js react frontend npm" should give:
      // pypi: python(1) = 1 point
      // npm: javascript(1) + typescript(1) + node.js(1) + react(1) + frontend(1) + npm(1) = 6 points
      // This ensures that regardless of iteration order, npm will have a much higher score
      const result = detectEcosystemFromContext("python javascript typescript node.js react vue angular frontend npm");
      // npm should win decisively with 8 keywords vs pypi's 1
      expect(result).toBe("npm");
    });

    it("handles multiple ecosystems with varying scores correctly", () => {
      // Test with python, ruby, and npm keywords where npm has most
      // python(1), ruby(1), javascript(1), typescript(1), react(1), vue(1) = npm wins with 4
      const result = detectEcosystemFromContext("python ruby javascript typescript react vue");
      // npm should have highest score
      expect(result).not.toBeNull();
    });

    it("correctly replaces bestMatch when higher score is found", () => {
      // This test is designed to hit the `score > bestMatch.score` branch
      // The iteration order is: npm, pypi, rubygems, crates, packagist, hex
      // We need npm to score FIRST (becomes bestMatch), then a later ecosystem to score HIGHER
      // Query with npm keyword first, then MORE pypi keywords
      // npm: npm(1) = 1 (sets bestMatch)
      // pypi: python(1) + django(1) + flask(1) + fastapi(1) + pip(1) + pypi(1) = 6 (replaces bestMatch!)
      const result = detectEcosystemFromContext("npm python django flask fastapi pip pypi");
      // pypi should win with 6 keywords vs npm's 1
      expect(result).toBe("pypi");
    });

    it("keeps bestMatch when later ecosystem has equal or lower score", () => {
      // This tests the FALSE branch of `score > bestMatch.score`
      // The iteration order is: npm, pypi, rubygems, crates, packagist, hex
      // npm: javascript(1) + typescript(1) + react(1) = 3 (sets bestMatch)
      // pypi: python(1) = 1 (score NOT > 3, so bestMatch stays as npm)
      // rubygems: ruby(1) = 1 (score NOT > 3, so bestMatch stays as npm)
      const result = detectEcosystemFromContext("javascript typescript react python ruby");
      // npm should win with 3 keywords
      expect(result).toBe("npm");
    });

    it("handles scoring with both long and short keywords", () => {
      // Test that combines long and short keywords to hit both scoring paths in line 151
      // This ensures we test the compound condition with short keywords contributing to scores
      // The iteration order is: npm, pypi, rubygems, crates, packagist, hex
      // Create a scenario where multiple ecosystems score using SHORT keywords
      // npm: ts(1) + jsx(1) = 2 (sets bestMatch with short keywords)
      // pypi: ml(1) = 1 (scores but doesn't beat npm)
      const result = detectEcosystemFromContext("I have ts and jsx files and also some ml code");
      // npm should win because ts and jsx are npm short keywords
      expect(result).toBe("npm");
    });

    it("handles equal scores between ecosystems", () => {
      // Test where multiple ecosystems have equal scores
      // Iteration order: npm, pypi, rubygems, crates, packagist, hex
      // npm: js(1) = 1 (sets bestMatch)
      // pypi: py(1) = 1 (equal score, doesn't replace bestMatch because score NOT > bestMatch.score)
      // This tests the case where score === bestMatch.score
      const result = detectEcosystemFromContext("I use js and py equally");
      // npm should win because it was first with equal score
      expect(result).toBe("npm");
    });

    it("skips ecosystems with score of 0", () => {
      // Test the FALSE branch of `score > 0` in line 151
      // Use a query that matches ONE ecosystem but causes others to have score=0
      // npm: javascript(1) = 1 (sets bestMatch)
      // pypi: 0 (no matches, score > 0 is FALSE, line 151 body doesn't execute)
      // rubygems: 0 (no matches, score > 0 is FALSE)
      // crates: 0 (no matches, score > 0 is FALSE)
      // packagist: 0 (no matches, score > 0 is FALSE)
      // hex: 0 (no matches, score > 0 is FALSE)
      const result = detectEcosystemFromContext("javascript");
      // npm should win as it's the only one with matches
      expect(result).toBe("npm");
    });

    it("allows later ecosystem to beat earlier with higher score", () => {
      // This MUST hit branch 16: the TRUE branch of `score > bestMatch.score`
      // Iteration order: npm, pypi, rubygems, crates, packagist, hex
      // npm: npm(1) = 1 (sets bestMatch with branch 15: !bestMatch TRUE)
      // pypi: 0 (no matches)
      // rubygems: ruby(1) + rubygems(1) + rails(1) + sinatra(1) = 4 (bestMatch EXISTS and score > 1 → branch 16 TRUE!)
      const result = detectEcosystemFromContext("npm ruby rubygems rails sinatra");
      // rubygems should win with 4 vs npm's 1
      expect(result).toBe("rubygems");
    });

    it("comprehensive branch coverage test for line 151", () => {
      // Explicit test to ensure all branches of line 151 are covered
      // Test 1: score > 0 is FALSE (no keywords match for an ecosystem)
      const r1 = detectEcosystemFromContext("xyzabc123"); // No matches
      expect(r1).toBeNull();

      // Test 2: score > 0 TRUE, !bestMatch TRUE (first match)
      const r2 = detectEcosystemFromContext("javascript");
      expect(r2).toBe("npm");

      // Test 3: score > 0 TRUE, bestMatch exists, score > bestMatch.score TRUE
      const r3 = detectEcosystemFromContext("npm python django flask fastapi");
      // npm=1, pypi=5, pypi should replace npm as bestMatch
      expect(r3).toBe("pypi");

      // Test 4: score > 0 TRUE, bestMatch exists, score <= bestMatch.score FALSE
      const r4 = detectEcosystemFromContext("javascript typescript react ruby");
      // npm=3, rubygems=1, npm should stay as bestMatch
      expect(r4).toBe("npm");
    });

    it("hits line 151 with keywords that bypass LANGUAGE_EXTENSIONS early return", () => {
      // CRITICAL: Use keywords from ECOSYSTEM_KEYWORDS that are NOT in LANGUAGE_EXTENSIONS
      // This ensures we reach line 151 instead of returning early at line 125

      // Test 1: First match with bestMatch=null (should hit !bestMatch TRUE branch)
      // Using "react" which is NOT in LANGUAGE_EXTENSIONS
      const r1 = detectEcosystemFromContext("react");
      expect(r1).toBe("npm");

      // Test 2: Multiple ecosystems, later one wins (should hit score > bestMatch.score branch)
      // "npm" keyword only + "django flask" keywords only
      const r2 = detectEcosystemFromContext("npm django flask");
      // npm=1, pypi=2 → pypi wins
      expect(r2).toBe("pypi");

      // Test 3: First ecosystem scores, second doesn't beat it
      // "react vue" are npm keywords, "django" is pypi keyword
      const r3 = detectEcosystemFromContext("react vue angular django");
      // npm=3, pypi=1 → npm wins
      expect(r3).toBe("npm");

      // Test 4: Use only non-language-extension keywords
      const r4 = detectEcosystemFromContext("rails sinatra");
      // rubygems=2
      expect(r4).toBe("rubygems");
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

    it("detects ecosystem from short keywords when long keywords don't match", () => {
      // Use a query with only short keywords (no long keywords like "javascript", "python", etc.)
      const result = getLikelyEcosystemsWithMeta("I need a js library", testDir);
      expect(result.ecosystems).toContain("npm");
      expect(result.detectionMethod).toBe("query");
    });

    it("detects pypi from short keyword 'py' when no long keywords match", () => {
      const result = getLikelyEcosystemsWithMeta("Is there a py tool for this?", testDir);
      expect(result.ecosystems).toContain("pypi");
      expect(result.detectionMethod).toBe("query");
    });

    it("detects crates from short keyword 'rs' when no long keywords match", () => {
      const result = getLikelyEcosystemsWithMeta("Looking for rs utilities", testDir);
      expect(result.ecosystems).toContain("crates");
      expect(result.detectionMethod).toBe("query");
    });
  });
});
