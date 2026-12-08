import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Only src/db/ imports Drizzle.
const drizzleOutsideDb = {
  group: ["drizzle-orm", "drizzle-orm/*"],
  message: "Only src/db/ imports Drizzle.",
};

const coreMessage =
  "src/core/ does not import the web framework, the MCP SDK, Drizzle, or src/app/, src/components/, src/mcp/.";

// The boundary of the core. In a flat config, a later block replaces the options
// of the same rule for its files, so this list repeats the Drizzle restriction.
const coreBoundary = [
  drizzleOutsideDb,
  {
    group: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*", "@modelcontextprotocol/*"],
    message: coreMessage,
  },
  {
    group: ["@/app/*", "@/components/*", "@/mcp/*"],
    message: coreMessage,
  },
  {
    // A relative path that reaches src/app/, src/components/, or src/mcp/, for example "../mcp/server".
    regex: "^\\.{1,2}/(?:.*/)?(?:app|components|mcp)(?:/|$)",
    message: coreMessage,
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Skills, the workspace of the agents, and the generated migrations:
    ".agents/**",
    ".claude/**",
    ".superpowers/**",
    "src/db/migrations/**",
  ]),
  {
    ignores: ["src/db/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [drizzleOutsideDb] }],
    },
  },
  {
    files: ["src/core/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: coreBoundary }],
    },
  },
  {
    files: ["src/components/views/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        drizzleOutsideDb,
        { group: ["@/app/*"], message: "A view imports no action." },
        { group: ["@/core", "@/core/*", "@/db/*", "@/lib/*"], allowTypeImports: true, message: "A view has no data access." },
      ] }],
    },
  },
]);

export default eslintConfig;
