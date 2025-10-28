<div align="center">
  <img src="images/packagelens-mcp-logo.svg" alt="PackageLens MCP Logo"
       width="80" height="80">
  <h1>PackageLens MCP</h1>
</div>

<p>
  <a href="https://npmjs.org/package/packagelens-mcp">
    <img src="https://img.shields.io/npm/v/packagelens-mcp.svg"
         alt="npm version">
  </a>
  <a href="https://github.com/rakeshmenon/packagelens-mcp/actions/workflows/ci.yml">
    <img
      src="https://github.com/rakeshmenon/packagelens-mcp/actions/workflows/ci.yml/badge.svg"
      alt="CI">
  </a>
  <img src="https://img.shields.io/npm/dm/packagelens-mcp?logo=npm"
       alt="npm downloads">
  <img
    src="https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white"
    alt="TypeScript">
  <img
    src="https://img.shields.io/badge/Node-%3E%3D18.17-339933?logo=node.js&logoColor=white"
    alt="Node">
  <img src="https://img.shields.io/badge/MCP-Server-6E56CF" alt="MCP">
  <img src="./images/badges/tests.svg" alt="Tests">
  <img src="./images/badges/coverage.svg" alt="Coverage">
  <img
    src="https://img.shields.io/badge/lint-ESLint-4B32C3?logo=eslint&logoColor=white"
    alt="Lint">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="License">
</p>

`packagelens-mcp` lets your coding agent (such as Claude, Cursor, Copilot,
Gemini or Codex) search package registries across multiple ecosystems
(npm, PyPI, RubyGems, Crates.io, Packagist, Hex) and fetch package context
(README, downloads, GitHub info, usage snippets). It acts as a
Model‑Context‑Protocol (MCP) server, giving your AI assistant a
structured way to discover libraries and integrate them quickly.

## [Changelog](https://github.com/rakeshmenon/packagelens-mcp/releases) | [Contributing](./CONTRIBUTING.md) | [Troubleshooting](./docs/advanced.md#troubleshooting) | [Tool reference](./docs/advanced.md#tool-schemas)

## Supported Ecosystems

PackageLens MCP supports 6 package ecosystems with varying feature availability:

| Ecosystem | Search | README | Versions | Dependencies | Downloads |
|-----------|--------|--------|----------|--------------|-----------|
| **npm** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **RubyGems** (Ruby) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Crates.io** (Rust) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Packagist** (PHP) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Hex** (Elixir) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **PyPI** (Python) | ✅ | ✅ | ✅ | ✅ | ❌* |

\* *PyPI does not provide an official downloads API*

## Key features

- Multi-ecosystem support: npm, PyPI, RubyGems, Crates.io, Packagist, Hex
- Structured package search with optional ranking weights
- Direct README fetch (optionally truncated)
- Enriched package info (downloads + GitHub details)
- Version listing and dependency analysis
- Usage snippet extraction from README
- Stdio MCP transport, ready for MCP‑compatible clients

## Disclaimers

`packagelens-mcp` performs network requests to package registries (npm, PyPI,
RubyGems, Crates.io, Packagist, Hex) and GitHub when tools are used. Avoid sharing
secrets in prompts; set `GITHUB_TOKEN` only if you want higher GitHub rate
limits.

## Requirements

- Node.js v18.17 or newer
- npm (or pnpm)

## Getting started

Add the following config to your MCP client:

```json
{
  "mcpServers": {
    "packagelens": {
      "command": "npx",
      "args": ["-y", "packagelens-mcp@latest"]
    }
  }
}
```

> [!NOTE]
> Using `packagelens-mcp@latest` ensures your MCP client always runs the
> latest published version.

### MCP Client configuration

<details>
  <summary>Amp</summary>
  Follow the Amp docs and use the config provided above. You can also
  install via CLI:

```bash
amp mcp add packagelens -- npx packagelens-mcp@latest
```

</details>

<details>
  <summary>Claude Code</summary>
  Use the Claude Code CLI to add the PackageLens MCP server (see the Claude
  Code MCP guide):

```bash
claude mcp add packagelens npx packagelens-mcp@latest
```

</details>

<details>
  <summary>Cline</summary>
  Follow <https://docs.cline.bot/mcp/configuring-mcp-servers> and use the
  config provided above.
</details>

<details>
  <summary>Codex</summary>
  Use the Codex CLI to add the server:

```bash
codex mcp add packagelens -- npx packagelens-mcp@latest
```

</details>

<details>
  <summary>Copilot CLI</summary>

Start Copilot CLI:

```bash
copilot
```

Start the dialog to add a new MCP server by running:

```bash
/mcp add
```

Configure the following fields and press `CTRL+S` to save:

- **Server name:** `packagelens`
- **Server Type:** `Local`
- **Command:** `npx -y packagelens-mcp@latest`

</details>

<details>
  <summary>Copilot / VS Code</summary>
  Use the VS Code CLI:

```bash
code --add-mcp '{"name":"packagelens","command":"npx","args":["-y","packagelens-mcp@latest"]}'
```

</details>

<details>
  <summary>Cursor</summary>

Go to `Cursor Settings` -> `MCP` -> `New MCP Server`. Use the config provided above.

</details>

<details>
  <summary>Gemini CLI</summary>
  Install the PackageLens MCP server using the Gemini CLI.

**Project wide:**

```bash
gemini mcp add packagelens npx packagelens-mcp@latest
```

**Globally:**

```bash
gemini mcp add -s user packagelens npx packagelens-mcp@latest
```

Alternatively, follow the Gemini CLI MCP guide and use the standard
config from above.

</details>

<details>
  <summary>Gemini Code Assist</summary>
  Follow the provider guide to configure MCP servers and use the
  standard config from above.
</details>

<details>
  <summary>JetBrains AI Assistant & Junie</summary>

Go to `Settings | Tools | AI Assistant | Model Context Protocol (MCP)`
-> `Add`. Use the config provided above. Same for Junie under
`Settings | Tools | Junie | MCP Settings` -> `Add`.

</details>

<details>
  <summary>Warp</summary>

Go to `Settings | AI | Manage MCP Servers` -> `+ Add` and use the
config provided above.

</details>

### Your first prompt

Enter one of the following prompts in your MCP client to check if everything works:

**Basic search and info:**

```text
Find 5 React debounce hook libraries, include weekly downloads, and
fetch the README for the top result.
```

**Compare packages:**

```text
Compare react-query, swr, and apollo-client. Show me their weekly
downloads, GitHub stars, and licenses.
```

**Version history:**

```text
Show me all TypeScript versions released in the last 6 months with
their publish dates.
```

**Dependencies:**

```text
What are the dependencies of express? Include dev dependencies.
```

---

## Advanced and Local Usage

Looking for JSON‑RPC examples, tool schemas, the local dev CLI,
troubleshooting, or contributor setup?

- See `docs/advanced.md` for all technical details.
- See `CONTRIBUTING.md` for contributing guidelines.

## Tools

Below are the tools exposed by PackageLens MCP. For full JSON schemas, see
  the [Tool reference](./docs/advanced.md#tool-schemas).

### Cross-Ecosystem Tools

These tools work across all 6 supported ecosystems:

- `search_packages`
  - Search packages in a specific ecosystem.
  - Args: `ecosystem` (`npm` | `pypi` | `rubygems` | `crates` | `packagist` | `hex`),
    `query`, `size`, `from`.
  - Supported ecosystems: **npm, PyPI, RubyGems, Crates.io, Packagist, Hex**

- `get_registry_readme`
  - Get README/description for a package in an ecosystem.
  - Args: `ecosystem`, `name`, `version?`, `truncateAt?`.

- `get_registry_versions`
  - List versions for a package in an ecosystem.
  - Args: `ecosystem`, `name`.

- `get_registry_dependencies`
  - Get dependency info for a package in an ecosystem.
  - Args: `ecosystem`, `name`, `version?`.

- `get_registry_downloads`
  - Get download stats where available.
  - Args: `ecosystem`, `name`, `period?` (`day` | `week` | `month`).
  - **Note**: Not available for PyPI (no official API).

- `get_package_readme` (alias for `get_registry_readme`)
  - Get README/description for a package.
  - Args: `ecosystem`, `name`, `version?`, `truncateAt?`.

- `get_package_versions`
  - List all versions with publish dates.
  - Args: `ecosystem`, `name`, `limit?`, `since?`.
  - Example: "Show me all React versions from the last year".

- `get_package_dependencies`
  - Get dependency tree.
  - Args: `ecosystem`, `name`, `version?`, `depth?` (1-3), `includeDevDependencies?`.

- `get_package_downloads` (alias for `get_registry_downloads`)
  - Get download statistics.
  - Args: `ecosystem`, `name`, `period?`.

- `get_package_info`
  - Enriched package info (metadata + downloads + GitHub).
  - Args: `ecosystem`, `name`, `version?`, `includeReadme?`.

- `get_usage_snippet`
  - Extract usage examples from README.
  - Args: `ecosystem`, `name`, `version?`.

- `compare_packages`
  - Compare multiple packages across ecosystems.
  - Args: `items` (array of `{ecosystem, name}` objects, 1-10 items).
  - Example: Compare axios (npm), requests (pypi), and httparty (rubygems).

- `search_by_keywords`
  - Search packages by keywords with AND/OR operators.
  - Args: `ecosystem`, `keywords[]`, `operator?` (`AND`|`OR`), `size?`.

## Sample usage queries

Below are example queries you can use with your AI assistant:

### Cross-ecosystem search

```text
Search for React testing libraries in npm
```

```text
Find Python packages related to "http client" in PyPI
```

```text
Search for Elixir web frameworks in Hex
```

### Package information

```text
Show me the README for express in npm
```

```text
Get detailed information about the requests package in PyPI including downloads
```

```text
Tell me about the phoenix package in Hex with GitHub stats
```

### Downloads and statistics

```text
How many downloads does tokio (Rust) have in the last week?
```

```text
Show me download statistics for symfony/console (PHP) for the last month
```

### Usage examples

```text
Show me a usage example for axios (npm)
```

```text
Show me usage examples for the httparty gem (Ruby)
```

### Versions and dependencies

```text
List all versions of React (npm) from the last year
```

```text
Show me the version history of rails (RubyGems) since 6 months ago
```

```text
What dependencies does phoenix (Hex) have?
```

```text
Show me the dependency tree for symfony/console (Packagist) with depth 2
```

### Package comparison

```text
Compare axios (npm), requests (PyPI), and httparty (RubyGems)
```

```text
Compare React, Vue, and Angular and help me decide which to use
```

### Keyword search

```text
Find npm packages with keywords "react" AND "hooks" AND "typescript"
```

```text
Search for Rust crates with keywords "async" OR "tokio"
```

### Combined multi-ecosystem queries

```text
Compare the top HTTP client in each ecosystem (npm, PyPI, Ruby, Rust)
```

```text
Search for web frameworks in Hex, then show me dependencies for the top result
```

```text
Find the serde package in crates.io, show me its download stats, version history, and a usage example
```

## License & Contributing

PackageLens MCP is [MIT licensed](./LICENSE). Contributions are welcome!
Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

Found a bug or have a feature request? Open an issue on
[GitHub](https://github.com/rakeshmenon/packagelens-mcp/issues).

---

Made with ❤️ for the vibe coding community. Happy coding!
