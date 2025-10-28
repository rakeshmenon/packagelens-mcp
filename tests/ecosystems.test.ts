import { describe, it, expect } from "vitest";
import { SupportedEcosystems } from "../src/ecosystems.js";

describe("ecosystems", () => {
  it("includes expected ecosystems", () => {
    expect(SupportedEcosystems).toEqual([
      "npm",
      "pypi",
      "rubygems",
      "crates",
      "packagist",
      "hex",
    ]);
  });
});
