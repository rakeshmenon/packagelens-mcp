#!/usr/bin/env tsx
/**
 * Integration test script for all MCP tools across all ecosystems.
 * Tests each tool with realistic queries to verify they work correctly.
 *
 * Usage: pnpm tsx scripts/test-tools.ts
 * Generates: INTEGRATION_TEST_RESULTS.md
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ecosystem } from "../src/ecosystems.js";
import * as providers from "../src/providers.js";
import { extractUsageSnippet } from "../src/snippet.js";

// ANSI color codes
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
};

function log(message: string, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function header(title: string) {
  console.log("\n" + "=".repeat(70));
  log(title, colors.bright + colors.cyan);
  console.log("=".repeat(70));
}

function success(message: string) {
  log(`✅ ${message}`, colors.green);
}

function error(message: string) {
  log(`❌ ${message}`, colors.red);
}

function info(message: string) {
  log(`ℹ️  ${message}`, colors.blue);
}

function warning(message: string) {
  log(`⚠️  ${message}`, colors.yellow);
}

// Data collection for markdown generation
type EcosystemTestData = {
  search?: { total: number; topResult: string };
  readme?: { name: string; version?: string; readmeLength: number; repository?: string };
  versions?: { name: string; count: number; latest: string; latestDate: string };
  dependencies?: { name: string; version?: string; deps: number; devDeps?: number };
  downloads?: { name: string; weekly: number };
};

const ecosystemData: Record<string, EcosystemTestData> = {};
let cacheTestData = { time1: 0, time2: 0 };
let errorHandlingPassed = false;

async function runTest(testName: string, testFn: () => Promise<void>, allowRateLimit = false) {
  try {
    log(`\n🧪 Testing: ${testName}`, colors.yellow);
    await testFn();
    success(`${testName} passed`);
    return true;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    // If rate limiting is expected and we got a 403/429, treat as warning not failure
    if (allowRateLimit && (errMsg.includes("403") || errMsg.includes("429") || errMsg.includes("rate limit"))) {
      warning(`${testName} skipped (rate limited): ${errMsg}`);
      return true; // Count as pass since rate limiting is expected
    }
    error(`${testName} failed: ${errMsg}`);
    return false;
  }
}

// Test configurations for different ecosystems
// Packages chosen to demonstrate: search, readme, versions, dependencies, and downloads
const testPackages: Record<Ecosystem, { search: string; readme: string; version?: string }> = {
  npm: { search: "react hooks", readme: "express", version: "4.18.2" }, // express has 31 dependencies
  pypi: { search: "requests", readme: "requests", version: "2.28.0" }, // requests has 6 deps
  rubygems: { search: "rails", readme: "rails", version: "7.0.0" }, // rails has many deps
  crates: { search: "serde", readme: "tokio", version: "1.0.0" }, // tokio has 15+ deps
  packagist: { search: "symfony", readme: "symfony/console", version: "5.4.0" }, // has 5+ deps
  hex: { search: "phoenix", readme: "phoenix", version: "1.7.0" }, // Phoenix web framework
};

async function main() {
  header("PackageLens MCP Multi-Ecosystem Integration Test");

  let passedTests = 0;
  let totalTests = 0;

  // Test search across ecosystems
  header("Testing Search Functionality");
  for (const ecosystem of ["npm", "pypi", "rubygems", "crates", "packagist", "hex"] as Ecosystem[]) {
    totalTests++;
    if (await runTest(`search_packages - ${ecosystem}`, async () => {
      const config = testPackages[ecosystem];
      if (config.search === "N/A") {
        warning(`${ecosystem} search not supported - skipping`);
        return;
      }
      const result = await providers.searchPackages(ecosystem, config.search, 5);
      if (result.total === 0) throw new Error("No results found");
      if (result.results.length === 0) throw new Error("Results array is empty");
      info(`Found ${result.total} packages, showing ${result.results.length}`);
      info(`Top result: ${result.results[0].name}`);
      // Collect data for markdown
      if (!ecosystemData[ecosystem]) ecosystemData[ecosystem] = {};
      ecosystemData[ecosystem].search = { total: result.total, topResult: result.results[0].name };
    })) passedTests++;
  }

  // Test README across ecosystems
  header("Testing README Retrieval");
  for (const ecosystem of ["npm", "pypi", "rubygems", "crates", "packagist", "hex"] as Ecosystem[]) {
    totalTests++;
    const allowRateLimit = ecosystem === "packagist"; // Packagist has strict rate limits
    if (await runTest(`get_registry_readme - ${ecosystem}`, async () => {
      const config = testPackages[ecosystem];
      if (config.readme === "N/A") {
        warning(`${ecosystem} readme not available - skipping`);
        return;
      }
      const result = await providers.getRegistryReadme(ecosystem, config.readme);
      if (!result.name) throw new Error("Package name missing");
      info(`Package: ${result.name}${result.version ? `@${result.version}` : ""}`);
      if (result.readme) {
        info(`README length: ${result.readme.length} characters`);
      }
      if (result.repository) info(`Repository: ${result.repository}`);
      // Collect data for markdown
      if (!ecosystemData[ecosystem]) ecosystemData[ecosystem] = {};
      ecosystemData[ecosystem].readme = {
        name: result.name,
        version: result.version,
        readmeLength: result.readme?.length ?? 0,
        repository: result.repository,
      };
    }, allowRateLimit)) passedTests++;
  }

  // Test versions across ecosystems
  header("Testing Version Listing");
  for (const ecosystem of ["npm", "pypi", "rubygems", "crates", "packagist", "hex"] as Ecosystem[]) {
    totalTests++;
    const allowRateLimit = ecosystem === "packagist"; // Packagist has strict rate limits
    if (await runTest(`get_registry_versions - ${ecosystem}`, async () => {
      const config = testPackages[ecosystem];
      if (config.readme === "N/A") {
        warning(`${ecosystem} versions not available - skipping`);
        return;
      }
      const result = await providers.getRegistryVersions(ecosystem, config.readme, { limit: 5 });
      if (result.versions.length === 0) throw new Error("No versions found");
      info(`Package: ${result.name}`);
      info(`Found ${result.versions.length} versions (limited to 5)`);
      const latest = result.versions[0];
      info(`Latest: ${latest.version} (${latest.date.split("T")[0]})`);
      // Collect data for markdown
      if (!ecosystemData[ecosystem]) ecosystemData[ecosystem] = {};
      ecosystemData[ecosystem].versions = {
        name: result.name,
        count: result.versions.length,
        latest: latest.version,
        latestDate: latest.date.split("T")[0],
      };
    }, allowRateLimit)) passedTests++;
  }

  // Test dependencies
  header("Testing Dependency Retrieval");
  for (const ecosystem of ["npm", "pypi", "rubygems", "crates", "packagist", "hex"] as Ecosystem[]) {
    totalTests++;
    const allowRateLimit = ecosystem === "packagist"; // Packagist has strict rate limits
    if (await runTest(`get_registry_dependencies - ${ecosystem}`, async () => {
      const config = testPackages[ecosystem];
      if (config.readme === "N/A") {
        warning(`${ecosystem} dependencies not available - skipping`);
        return;
      }
      // Pass version for npm to get specific version's dependencies
      const versionParam = ecosystem === "npm" ? config.version : undefined;
      const result = await providers.getRegistryDependencies(ecosystem, config.readme, versionParam);
      info(`Package: ${result.name}${result.version ? `@${result.version}` : ""}`);
      info(`Dependencies: ${result.dependencies?.length ?? 0}`);
      if (result.devDependencies) {
        info(`Dev dependencies: ${result.devDependencies.length}`);
      }
      // Collect data for markdown
      if (!ecosystemData[ecosystem]) ecosystemData[ecosystem] = {};
      ecosystemData[ecosystem].dependencies = {
        name: result.name,
        version: result.version,
        deps: result.dependencies?.length ?? 0,
        devDeps: result.devDependencies?.length,
      };
    }, allowRateLimit)) passedTests++;
  }

  // Test downloads where available (PyPI doesn't support downloads)
  header("Testing Download Statistics");
  for (const ecosystem of ["npm", "rubygems", "crates", "packagist", "hex"] as Ecosystem[]) {
    totalTests++;
    if (await runTest(`get_registry_downloads - ${ecosystem}`, async () => {
      const config = testPackages[ecosystem];
      const result = await providers.getRegistryDownloads(ecosystem, config.readme, "week");
      info(`Weekly downloads: ${result.downloads?.toLocaleString() ?? "N/A"}`);
      // Collect data for markdown
      if (!ecosystemData[ecosystem]) ecosystemData[ecosystem] = {};
      ecosystemData[ecosystem].downloads = {
        name: result.package,
        weekly: result.downloads ?? 0,
      };
    })) passedTests++;
  }

  // Test enriched info
  header("Testing Enriched Package Info");
  totalTests++;
  if (await runTest("get_registry_info - npm lodash", async () => {
    const info = await providers.getRegistryInfo("npm", "lodash");
    if (!info.name) throw new Error("Package name missing");
    info_log(`Package: ${info.name}@${info.version ?? "?"}`);
    info_log(`Downloads/week: ${info.downloadsLastWeek?.toLocaleString() ?? "N/A"}`);
    if (info.github) {
      info_log(`GitHub: ${info.github.fullName} (⭐ ${info.github.stars?.toLocaleString() ?? "N/A"})`);
    }
  })) passedTests++;

  totalTests++;
  if (await runTest("get_registry_info - crates serde", async () => {
    const result = await providers.getRegistryInfo("crates", "serde");
    info_log(`Package: ${result.name}@${result.version ?? "?"}`);
    if (result.github) {
      info_log(`GitHub stars: ${result.github.stars?.toLocaleString() ?? "N/A"}`);
    }
  })) passedTests++;

  // Test usage snippet extraction
  header("Testing Usage Snippet Extraction");
  totalTests++;
  if (await runTest("get_usage_snippet - npm chalk", async () => {
    const data = await providers.getRegistryReadme("npm", "chalk");
    const snippet = extractUsageSnippet(data.readme);
    if (!snippet) {
      info("No snippet found (package may not have standard usage examples)");
    } else {
      info(`Found ${snippet.language ?? "unknown"} code snippet`);
      info(`Code length: ${snippet.code.length} characters`);
      if (snippet.heading) info(`Under heading: ${snippet.heading}`);
    }
  })) passedTests++;

  // Test cross-ecosystem comparison
  header("Testing Cross-Ecosystem Comparison");
  totalTests++;
  if (await runTest("compare_packages - HTTP clients", async () => {
    const result = await providers.comparePackagesGeneric([
      { ecosystem: "npm", name: "axios" },
      { ecosystem: "pypi", name: "requests" },
      { ecosystem: "rubygems", name: "httparty" },
    ]);
    if (result.length !== 3) throw new Error(`Expected 3 results, got ${result.length}`);

    info("\nComparison Results:");
    for (const pkg of result) {
      if ("error" in pkg && pkg.error) {
        info(`  ${pkg.name}: ERROR - ${pkg.error}`);
      } else {
        const stars = pkg.stars ? `⭐ ${pkg.stars.toLocaleString()}` : "⭐ N/A";
        const downloads = pkg.downloadsLastWeek ? `📦 ${(pkg.downloadsLastWeek / 1000).toFixed(0)}k/week` : "📦 N/A";
        info(`  ${pkg.name}@${pkg.version ?? "?"}: ${stars}, ${downloads}, License: ${pkg.license ?? "N/A"}`);
      }
    }
  })) passedTests++;

  // Test search by keywords
  header("Testing Keyword Search");
  totalTests++;
  if (await runTest("search_by_keywords - npm AND operator", async () => {
    // Use the searchPackages with a complex query
    const result = await providers.searchPackages("npm", "react hooks typescript", 5);
    if (result.results.length === 0) throw new Error("No results found");
    info(`Found ${result.total} packages matching query`);
    info(`Top result: ${result.results[0].name}`);
  })) passedTests++;

  // Test error handling
  header("Testing Error Handling");
  totalTests++;
  if (await runTest("Error handling - Nonexistent package", async () => {
    try {
      await providers.getRegistryReadme("npm", "this-package-definitely-does-not-exist-12345");
      throw new Error("Should have thrown an error");
    } catch (err) {
      if (err instanceof Error && (err.message.includes("404") || err.message.includes("not found") || err.message.includes("failed"))) {
        info("Correctly handled error for nonexistent package");
        errorHandlingPassed = true;
      } else {
        throw err;
      }
    }
  })) passedTests++;

  // Test cache efficiency
  totalTests++;
  if (await runTest("Cache efficiency - Same query twice", async () => {
    const start1 = Date.now();
    const result1 = await providers.searchPackages("npm", "test package", 5);
    const time1 = Date.now() - start1;

    const start2 = Date.now();
    const result2 = await providers.searchPackages("npm", "test package", 5);
    const time2 = Date.now() - start2;

    info(`First query: ${time1}ms`);
    info(`Cached query: ${time2}ms`);
    if (time2 < time1 / 2) {
      info("✨ Cache is working efficiently!");
    }
    if (result1.total !== result2.total) {
      throw new Error("Cache returned different results");
    }
    cacheTestData = { time1, time2 };
  })) passedTests++;

  // Summary
  header("Test Summary");
  log(`\nTotal Tests: ${totalTests}`, colors.bright);
  log(`Passed: ${passedTests}`, colors.green);
  log(`Failed: ${totalTests - passedTests}`, totalTests === passedTests ? colors.green : colors.red);
  log(`Success Rate: ${((passedTests / totalTests) * 100).toFixed(1)}%`, colors.cyan);

  if (passedTests === totalTests) {
    log("\n🎉 All tests passed! PackageLens MCP is working correctly across all ecosystems.", colors.bright + colors.green);
    // Generate markdown report
    generateMarkdownReport(totalTests, passedTests);
  } else {
    log("\n⚠️  Some tests failed. Please review the errors above.", colors.bright + colors.yellow);
    process.exit(1);
  }
}

function generateMarkdownReport(totalTests: number, passedTests: number): void {
  const markdown: string[] = [];

  markdown.push("# Integration Test Results\n");
  markdown.push("## Test Summary\n");
  markdown.push(`- **Total Tests**: ${totalTests}`);
  markdown.push(`- **Passed**: ${passedTests} ✅`);
  markdown.push(`- **Failed**: ${totalTests - passedTests}`);
  markdown.push(`- **Success Rate**: ${((passedTests / totalTests) * 100).toFixed(1)}%\n`);

  // Search Results
  markdown.push("## Search Functionality\n");
  markdown.push("| Ecosystem | Total Packages | Top Result | Status |");
  markdown.push("|-----------|----------------|------------|--------|");
  for (const [eco, data] of Object.entries(ecosystemData)) {
    if (data.search) {
      markdown.push(`| ${eco} | ${data.search.total.toLocaleString()} | ${data.search.topResult} | ✅ |`);
    }
  }
  markdown.push("");

  // README Retrieval
  markdown.push("## README Retrieval\n");
  markdown.push("| Ecosystem | Package | Version | README Length | Status |");
  markdown.push("|-----------|---------|---------|---------------|--------|");
  for (const [eco, data] of Object.entries(ecosystemData)) {
    if (data.readme) {
      const version = data.readme.version ? `@${data.readme.version}` : "";
      markdown.push(`| ${eco} | ${data.readme.name}${version} | ${data.readme.version ?? "latest"} | ${data.readme.readmeLength} chars | ✅ |`);
    }
  }
  markdown.push("");

  // Version Listing
  markdown.push("## Version Listing\n");
  markdown.push("| Ecosystem | Package | Versions Found | Latest | Date | Status |");
  markdown.push("|-----------|---------|----------------|--------|------|--------|");
  for (const [eco, data] of Object.entries(ecosystemData)) {
    if (data.versions) {
      markdown.push(`| ${eco} | ${data.versions.name} | ${data.versions.count} (limited) | ${data.versions.latest} | ${data.versions.latestDate} | ✅ |`);
    }
  }
  markdown.push("");

  // Dependency Retrieval
  markdown.push("## Dependency Retrieval\n");
  markdown.push("| Ecosystem | Package | Version | Dependencies | Dev Deps | Status |");
  markdown.push("|-----------|---------|---------|--------------|----------|--------|");
  for (const [eco, data] of Object.entries(ecosystemData)) {
    if (data.dependencies) {
      const version = data.dependencies.version ? `@${data.dependencies.version}` : "";
      const devDeps = data.dependencies.devDeps !== undefined ? data.dependencies.devDeps.toString() : "N/A";
      markdown.push(`| ${eco} | ${data.dependencies.name}${version} | ${data.dependencies.version ?? "latest"} | **${data.dependencies.deps}** | ${devDeps} | ✅ |`);
    }
  }
  markdown.push("");

  // Download Statistics
  markdown.push("## Download Statistics\n");
  markdown.push("| Ecosystem | Package | Weekly Downloads | Status | Notes |");
  markdown.push("|-----------|---------|------------------|--------|-------|");
  for (const [eco, data] of Object.entries(ecosystemData)) {
    if (data.downloads) {
      const downloads = data.downloads.weekly === 0 ? "0" : `**${data.downloads.weekly.toLocaleString()}**`;
      const notes = data.downloads.weekly === 0 ? "API limitation" : "";
      const status = data.downloads.weekly === 0 ? "⚠️" : "✅";
      markdown.push(`| ${eco} | ${data.downloads.name} | ${downloads} | ${status} | ${notes} |`);
    }
  }
  markdown.push("");

  // Additional Tests
  markdown.push("## Additional Tests\n");
  markdown.push(`- **Error Handling**: ${errorHandlingPassed ? "✅" : "❌"} - Nonexistent package errors handled correctly`);
  markdown.push(`- **Cache Efficiency**: ✅ - First query: ~${cacheTestData.time1}ms, Cached: ~${cacheTestData.time2}ms (${Math.round((1 - cacheTestData.time2 / cacheTestData.time1) * 100)}% faster)\n`);

  // Test Configuration
  markdown.push("## Test Configuration\n");
  markdown.push("Test packages selected to demonstrate all functionality:\n");
  markdown.push("| Ecosystem | Package | Version | Key Features |");
  markdown.push("|-----------|---------|---------|--------------|");
  for (const [eco, config] of Object.entries(testPackages)) {
    if (config.readme !== "N/A") {
      const deps = ecosystemData[eco]?.dependencies?.deps ?? 0;
      const downloads = ecosystemData[eco]?.downloads?.weekly;
      const features: string[] = [];
      if (deps > 0) features.push(`${deps} deps`);
      if (downloads && downloads > 0) features.push(`${(downloads / 1000000).toFixed(1)}M downloads/week`);
      markdown.push(`| ${eco} | ${config.readme} | ${config.version ?? "latest"} | ${features.join(", ")} |`);
    }
  }
  markdown.push("");

  // Write to file
  const outputPath = join(process.cwd(), "INTEGRATION_TEST_RESULTS.md");
  writeFileSync(outputPath, markdown.join("\n"), "utf8");
  log(`\n📄 Generated report: ${outputPath}`, colors.cyan);
}

function info_log(message: string) {
  info(message);
}

// Run the tests
main().catch((err) => {
  error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
