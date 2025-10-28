import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { run } from "../src/cli.js";
import * as providers from "../src/providers.js";

let origArgv: string[];
let exitSpy: MockInstance;
let logSpy: MockInstance;
let errSpy: MockInstance;

beforeEach(() => {
  origArgv = process.argv.slice();
  exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined as never) as typeof process.exit);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => { /* noop */ });
  errSpy = vi.spyOn(console, "error").mockImplementation(() => { /* noop */ });
});

afterEach(() => {
  process.argv = origArgv;
  vi.restoreAllMocks();
});

describe("cli", () => {
  it("shows help when no command", async () => {
    await run(["node", "cli"]);
    expect(logSpy).toHaveBeenCalled();
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("PackageLens MCP demo CLI");
    expect(out).toContain("Commands:");
  });

  it("shows help with --help flag", async () => {
    await run(["node", "cli", "--help"]);
    expect(logSpy).toHaveBeenCalled();
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("PackageLens MCP demo CLI");
  });

  it("search requires ecosystem and query", async () => {
    await run(["node", "cli", "search"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
  });

  it("search prints results JSON with ecosystem", async () => {
    vi.spyOn(providers, "searchPackages").mockResolvedValue({
      total: 1,
      results: [{ ecosystem: "npm", name: "react", version: "18.0.0", description: "test", links: {}, score: 1 }],
    });
    await run(["node", "cli", "search", "npm", "react"]);
    expect(logSpy).toHaveBeenCalled();
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"ecosystem\": \"npm\"");
    expect(out).toContain("\"total\": 1");
  });

  it("readme requires ecosystem and package name", async () => {
    await run(["node", "cli", "readme"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("readme prints formatted output", async () => {
    vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({
      name: "requests",
      version: "2.28.0",
      readme: "# Requests\nHTTP library",
      repository: "https://github.com/psf/requests",
      homepage: "https://requests.readthedocs.io",
    });
    await run(["node", "cli", "readme", "pypi", "requests"]);
    const lines = logSpy.mock.calls.map((c: unknown[]) => String(c[0]));
    const text = lines.join("\n");
    expect(text).toContain("# requests@2.28.0 (pypi)");
    expect(text).toContain("Repository:");
    expect(text).toContain("# Requests");
  });

  it("info requires ecosystem and package name", async () => {
    await run(["node", "cli", "info"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("info prints enriched JSON", async () => {
    vi.spyOn(providers, "getRegistryInfo").mockResolvedValue({
      ecosystem: "crates",
      name: "serde",
      version: "1.0.0",
      repository: "https://github.com/serde-rs/serde",
      downloadsLastWeek: 10000,
      github: { url: "https://github.com/serde-rs/serde", fullName: "serde-rs/serde", stars: 5000, forks: 500, license: "MIT" },
    });
    await run(["node", "cli", "info", "crates", "serde"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"downloadsLastWeek\"");
    expect(out).toContain("\"github\"");
  });

  it("downloads requires ecosystem and package name", async () => {
    await run(["node", "cli", "downloads"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("downloads prints JSON with ecosystem", async () => {
    vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({
      downloads: 1000,
      package: "rails",
    });
    await run(["node", "cli", "downloads", "rubygems", "rails", "week"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"ecosystem\": \"rubygems\"");
    expect(out).toContain("\"downloads\": 1000");
  });

  it("snippet requires ecosystem and package name", async () => {
    await run(["node", "cli", "snippet"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("snippet extracts usage from README", async () => {
    vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({
      name: "axios",
      version: "1.0.0",
      readme: "# Usage\n```js\naxios.get('/user')\n```",
    });
    await run(["node", "cli", "snippet", "npm", "axios"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"ecosystem\": \"npm\"");
    expect(out).toContain("snippet");
  });

  it("versions requires ecosystem and package name", async () => {
    await run(["node", "cli", "versions"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("versions lists package versions", async () => {
    vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({
      name: "typescript",
      versions: [
        { version: "5.0.0", date: "2023-03-01T00:00:00Z" },
        { version: "4.9.0", date: "2022-11-01T00:00:00Z" },
      ],
    });
    await run(["node", "cli", "versions", "npm", "typescript", "2"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"ecosystem\": \"npm\"");
    expect(out).toContain("\"versions\"");
  });

  it("dependencies requires ecosystem and package name", async () => {
    await run(["node", "cli", "dependencies"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("dependencies lists package deps", async () => {
    vi.spyOn(providers, "getRegistryDependencies").mockResolvedValue({
      name: "express",
      version: "4.18.0",
      dependencies: [{ name: "body-parser", version: "^1.20.0" }],
    });
    await run(["node", "cli", "dependencies", "npm", "express"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("\"ecosystem\": \"npm\"");
    expect(out).toContain("\"dependencies\"");
  });

  it("compare requires at least one package", async () => {
    await run(["node", "cli", "compare"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("compare compares packages across ecosystems", async () => {
    vi.spyOn(providers, "comparePackagesGeneric").mockResolvedValue([
      { ecosystem: "npm", name: "axios", version: "1.0.0", stars: 100 },
      { ecosystem: "pypi", name: "requests", version: "2.28.0", stars: 200 },
    ]);
    await run(["node", "cli", "compare", "npm", "axios", "pypi", "requests"]);
    const out = (logSpy.mock.calls[0]?.[0] as string) || "";
    expect(out).toContain("axios");
    expect(out).toContain("requests");
  });

  it("handles invalid ecosystem gracefully", async () => {
    await run(["node", "cli", "search", "invalid", "query"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
  });

  it("handles unknown command gracefully", async () => {
    await run(["node", "cli", "unknown"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
    const err = (errSpy.mock.calls[0]?.[0] as string) || "";
    expect(err).toContain("Unknown command");
  });

  it("handles errors thrown by providers", async () => {
    vi.spyOn(providers, "searchPackages").mockRejectedValue(new Error("API error"));
    await run(["node", "cli", "search", "npm", "test"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
    const err = (errSpy.mock.calls[0]?.[0] as string) || "";
    expect(err).toContain("API error");
  });

  it("compare validates ecosystems", async () => {
    await run(["node", "cli", "compare", "invalid-eco", "pkg"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
    const err = (errSpy.mock.calls[0]?.[0] as string) || "";
    expect(err).toContain("Invalid ecosystem");
  });

  it("compare handles odd number of arguments", async () => {
    vi.spyOn(providers, "comparePackagesGeneric").mockResolvedValue([
      { ecosystem: "npm", name: "axios", version: "1.0.0" },
    ]);
    await run(["node", "cli", "compare", "npm", "axios", "pypi"]);
    // Should only process complete pairs (npm, axios) and ignore dangling "pypi"
    expect(logSpy).toHaveBeenCalled();
  });
  it("search uses default query when none provided", async () => {
    vi.spyOn(providers, "searchPackages").mockResolvedValue({ total: 0, results: [] });
    await run(["node", "cli", "search", "npm"]);
    expect(providers.searchPackages).toHaveBeenCalledWith("npm", "http client", 10);
  });

  it("downloads defaults to week period", async () => {
    vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 100, package: "test" });
    await run(["node", "cli", "downloads", "npm", "test"]);
    expect(providers.getRegistryDownloads).toHaveBeenCalledWith("npm", "test", "week");
  });

  it("versions defaults to 20 limit", async () => {
    vi.spyOn(providers, "getRegistryVersions").mockResolvedValue({ name: "test", versions: [] });
    await run(["node", "cli", "versions", "npm", "test"]);
    expect(providers.getRegistryVersions).toHaveBeenCalledWith("npm", "test", { limit: 20 });
  });

  it("handles non-Error exception types", async () => {
    vi.spyOn(providers, "searchPackages").mockRejectedValue("string error");
    await run(["node", "cli", "search", "npm", "test"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalled();
    const err = (errSpy.mock.calls[0]?.[0] as string) || "";
    expect(err).toBe("string error");
  });
  it("readme shows name without version when version is undefined", async () => {
    vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({
      name: "pkg",
      readme: "content",
    });
    await run(["node", "cli", "readme", "npm", "pkg"]);
    const lines = logSpy.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(lines.join("\n")).toContain("# pkg (npm)");
  });

  it("readme shows README not available when undefined", async () => {
    vi.spyOn(providers, "getRegistryReadme").mockResolvedValue({
      name: "pkg",
    });
    await run(["node", "cli", "readme", "npm", "pkg"]);
    const lines = logSpy.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(lines.join("\n")).toContain("README not available");
  });

  it("downloads handles invalid period gracefully", async () => {
    vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 100, package: "test" });
    await run(["node", "cli", "downloads", "npm", "test", "invalid"]);
    // Should default to week when period is invalid
    expect(providers.getRegistryDownloads).toHaveBeenCalledWith("npm", "test", "week");
  });

  it("downloads uses day period when specified", async () => {
    vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 50, package: "test" });
    await run(["node", "cli", "downloads", "npm", "test", "day"]);
    expect(providers.getRegistryDownloads).toHaveBeenCalledWith("npm", "test", "day");
  });

  it("downloads uses month period when specified", async () => {
    vi.spyOn(providers, "getRegistryDownloads").mockResolvedValue({ downloads: 3000, package: "test" });
    await run(["node", "cli", "downloads", "npm", "test", "month"]);
    expect(providers.getRegistryDownloads).toHaveBeenCalledWith("npm", "test", "month");
  });
});
