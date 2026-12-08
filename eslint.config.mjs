import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: [".next/**", "node_modules/**", ".agents/**", ".claude/**", ".superpowers/**"] },
  {
    files: ["src/core/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["next", "next/*", "react", "@modelcontextprotocol/*",
        "drizzle-orm", "drizzle-orm/*", "@/app/*", "@/components/*", "@/mcp/*"] }],
    },
  },
  {
    files: ["src/components/views/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["@/app/*"], message: "A view imports no action." },
        { group: ["@/core", "@/core/*", "@/db/*", "@/lib/*"], allowTypeImports: true, message: "A view has no data access." },
      ] }],
    },
  },
];

export default config;
