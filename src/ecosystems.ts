export type Ecosystem =
  | "npm"
  | "pypi"
  | "rubygems"
  | "crates"
  | "packagist"
  | "hex";

export const SupportedEcosystems: Ecosystem[] = [
  "npm",
  "pypi",
  "rubygems",
  "crates",
  "packagist",
  "hex",
];
