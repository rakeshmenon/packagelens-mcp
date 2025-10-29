/**
 * Ecosystem detection utilities for smart package queries
 */

import type { Ecosystem } from "./ecosystems.js";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Package name patterns that indicate specific ecosystems
 */
const ECOSYSTEM_PATTERNS: Record<Ecosystem, RegExp[]> = {
  npm: [
    /@[\w-]+\/[\w-]+/, // scoped packages like @types/node
    /^(react|vue|angular|svelte|next|express|axios|lodash|typescript|webpack|vite)-?/i,
  ],
  pypi: [
    /^(django|flask|fastapi|requests|numpy|pandas|tensorflow|pytorch|scikit-learn|matplotlib)-?/i,
    /^(pytest|sphinx|pillow|sqlalchemy|celery|redis)-?/i,
  ],
  rubygems: [
    /^(rails|sinatra|devise|rspec|puma|sidekiq|grape|rake)-?/i,
    /^(bundler|capistrano|nokogiri|activerecord)-?/i,
  ],
  crates: [
    /^(tokio|actix|rocket|serde|hyper|warp|diesel|async-std)-?/i,
    /^(clap|rayon|reqwest|axum|yew)-?/i,
  ],
  packagist: [
    /^[\w-]+\/[\w-]+$/, // vendor/package format
    /^(laravel|symfony|guzzle|phpunit|doctrine|monolog)-?/i,
  ],
  hex: [
    /^(phoenix|ecto|plug|cowboy|poison|jason|absinthe)-?/i,
    /^(telemetry|ex_unit|mix|broadway)-?/i,
  ],
};

/**
 * Keywords associated with each ecosystem
 * Longer keywords can be matched with simple .includes()
 */
const ECOSYSTEM_KEYWORDS: Record<Ecosystem, string[]> = {
  npm: ["javascript", "typescript", "node.js", "nodejs", "react", "vue", "angular", "frontend", "npm"],
  pypi: ["python", "django", "flask", "fastapi", "pip", "pypi", "data science", "machine learning"],
  rubygems: ["ruby", "rubygems", "sinatra", "rack", "rails"],
  crates: ["rust", "cargo", "rustlang"],
  packagist: ["php", "composer", "laravel", "symfony", "packagist"],
  hex: ["elixir", "erlang", "phoenix"],
};

/**
 * Short keywords that need word boundary matching to avoid false positives
 * e.g., "ex" shouldn't match "text", "js" shouldn't match "jobs"
 */
const SHORT_KEYWORDS: Record<Ecosystem, string[]> = {
  npm: ["js", "ts", "jsx", "tsx"],
  pypi: ["py", "ml", "ai"],
  rubygems: ["rb", "gem"],
  crates: ["rs"],
  packagist: [],
  hex: ["ex"],
};

/**
 * Language extensions that map to ecosystems
 */
const LANGUAGE_EXTENSIONS: Record<string, Ecosystem> = {
  js: "npm",
  ts: "npm",
  jsx: "npm",
  tsx: "npm",
  javascript: "npm",
  typescript: "npm",
  py: "pypi",
  python: "pypi",
  rb: "rubygems",
  ruby: "rubygems",
  rs: "crates",
  rust: "crates",
  php: "packagist",
  ex: "hex",
  exs: "hex",
  elixir: "hex",
};

/**
 * Package manifest files that indicate specific ecosystems
 * Ordered by priority (most specific first)
 */
const ECOSYSTEM_MANIFEST_FILES: Record<Ecosystem, string[]> = {
  npm: ["package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml"],
  pypi: ["requirements.txt", "pyproject.toml", "setup.py", "Pipfile", "poetry.lock"],
  rubygems: ["Gemfile", "Gemfile.lock", ".gemspec"],
  crates: ["Cargo.toml", "Cargo.lock"],
  packagist: ["composer.json", "composer.lock"],
  hex: ["mix.exs", "mix.lock"],
};

/**
 * Detect ecosystem from package name
 */
export function detectEcosystemFromPackageName(packageName: string): Ecosystem | null {
  for (const [ecosystem, patterns] of Object.entries(ECOSYSTEM_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(packageName)) {
        return ecosystem as Ecosystem;
      }
    }
  }
  return null;
}

/**
 * Detect ecosystem from query context (keywords)
 */
export function detectEcosystemFromContext(query: string): Ecosystem | null {
  const lowerQuery = query.toLowerCase();

  // Check for explicit language/ecosystem mentions with word boundaries
  for (const [lang, ecosystem] of Object.entries(LANGUAGE_EXTENSIONS)) {
    // Use word boundaries to avoid false matches (e.g., "ex" in "text")
    const regex = new RegExp(`\\b${lang}\\b`, "i");
    if (regex.test(lowerQuery)) {
      return ecosystem;
    }
  }

  // Check for ecosystem-specific keywords
  let bestMatch: { ecosystem: Ecosystem; score: number } | null = null;

  for (const [ecosystem, keywords] of Object.entries(ECOSYSTEM_KEYWORDS)) {
    let score = 0;

    // Check long keywords with simple includes
    for (const keyword of keywords) {
      if (lowerQuery.includes(keyword)) {
        score++;
      }
    }

    // Check short keywords with word boundaries
    const shortKeywords = SHORT_KEYWORDS[ecosystem as Ecosystem];
    for (const keyword of shortKeywords) {
      const regex = new RegExp(`\\b${keyword}\\b`, "i");
      if (regex.test(lowerQuery)) {
        score++;
      }
    }

    if (score > 0 && (!bestMatch || score > bestMatch.score)) {
      bestMatch = { ecosystem: ecosystem as Ecosystem, score };
    }
  }

  return bestMatch?.ecosystem ?? null;
}

/**
 * Detect ecosystem with confidence score
 */
export function detectEcosystem(
  packageName?: string,
  context?: string
): { ecosystem: Ecosystem | null; confidence: "high" | "medium" | "low" } {
  // Try package name first (high confidence)
  if (packageName) {
    const eco = detectEcosystemFromPackageName(packageName);
    if (eco) {
      return { ecosystem: eco, confidence: "high" };
    }
  }

  // Try context (medium confidence)
  if (context) {
    const eco = detectEcosystemFromContext(context);
    if (eco) {
      return { ecosystem: eco, confidence: "medium" };
    }
  }

  // No detection (low confidence - default to npm as most common)
  return { ecosystem: null, confidence: "low" };
}

/**
 * Detect ecosystems from current working directory by looking for package manifest files
 * Returns array of detected ecosystems sorted by confidence
 */
export function detectEcosystemsFromCodebase(cwd: string = process.cwd()): Ecosystem[] {
  const detected: Ecosystem[] = [];

  for (const [ecosystem, manifestFiles] of Object.entries(ECOSYSTEM_MANIFEST_FILES)) {
    for (const file of manifestFiles) {
      const filePath = join(cwd, file);
      if (existsSync(filePath)) {
        detected.push(ecosystem as Ecosystem);
        break; // Found one file for this ecosystem, no need to check others
      }
    }
  }

  return detected;
}

/**
 * Detection result with metadata about how ecosystems were detected
 */
export type EcosystemDetectionResult = {
  ecosystems: Ecosystem[];
  detectionMethod: "query" | "codebase" | "none";
  manifestFiles?: string[];
};

/**
 * Get all likely ecosystems for a query (for multi-ecosystem search)
 * Returns ecosystems ordered by relevance/popularity with detection metadata
 *
 * Detection strategy:
 * 1. Check query for explicit ecosystem keywords
 * 2. If no keywords found, check codebase for package manifest files
 * 3. If still unclear, return empty array (caller should ask user)
 */
export function getLikelyEcosystems(query: string, cwd?: string): Ecosystem[] {
  const result = getLikelyEcosystemsWithMeta(query, cwd);
  return result.ecosystems;
}

/**
 * Get all likely ecosystems with detection metadata
 * Useful for returning context hints to the LLM
 */
export function getLikelyEcosystemsWithMeta(query: string, cwd?: string): EcosystemDetectionResult {
  const lowerQuery = query.toLowerCase();
  const likely: Ecosystem[] = [];

  // Step 1: Check each ecosystem for keyword matches in the query
  for (const [ecosystem, keywords] of Object.entries(ECOSYSTEM_KEYWORDS)) {
    let found = false;

    // Check long keywords with simple includes
    for (const keyword of keywords) {
      if (lowerQuery.includes(keyword)) {
        likely.push(ecosystem as Ecosystem);
        found = true;
        break;
      }
    }

    // Check short keywords with word boundaries if not found yet
    if (!found) {
      const shortKeywords = SHORT_KEYWORDS[ecosystem as Ecosystem];
      for (const keyword of shortKeywords) {
        const regex = new RegExp(`\\b${keyword}\\b`, "i");
        if (regex.test(lowerQuery)) {
          likely.push(ecosystem as Ecosystem);
          break;
        }
      }
    }
  }

  // If found via query, return with "query" method
  if (likely.length > 0) {
    return {
      ecosystems: likely,
      detectionMethod: "query",
    };
  }

  // Step 2: If no keywords found in query, try to detect from codebase
  if (cwd !== undefined) {
    const manifestFiles: string[] = [];
    const codebaseEcosystems: Ecosystem[] = [];

    for (const [ecosystem, files] of Object.entries(ECOSYSTEM_MANIFEST_FILES)) {
      for (const file of files) {
        const filePath = join(cwd, file);
        if (existsSync(filePath)) {
          codebaseEcosystems.push(ecosystem as Ecosystem);
          manifestFiles.push(file);
          break; // Found one file for this ecosystem
        }
      }
    }

    if (codebaseEcosystems.length > 0) {
      return {
        ecosystems: codebaseEcosystems,
        detectionMethod: "codebase",
        manifestFiles,
      };
    }
  }

  // Step 3: No ecosystem detected
  return {
    ecosystems: [],
    detectionMethod: "none",
  };
}
