import js from "@eslint/js";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const COMPONENT_FORBIDDEN_IMPORTS = {
  patterns: [
    {
      group: ["dexie", "dexie/*", "dexie-react-hooks"],
      message:
        "Components must not import Dexie directly; move data access into src/hooks/.",
    },
    {
      group: ["@supabase/*"],
      message:
        "Components must not import Supabase directly; move data access into src/hooks/ or src/services/.",
    },
    {
      group: ["**/db", "**/db/*", "../db/**", "../../db/**"],
      message:
        "Components must not import src/db/ directly; use hooks under src/hooks/.",
    },
    {
      group: [
        "**/services",
        "**/services/*",
        "../services/**",
        "../../services/**",
      ],
      message:
        "Components must not import src/services/ directly; invoke services via hooks under src/hooks/.",
    },
    {
      group: [
        "**/repositories",
        "**/repositories/*",
        "../repositories/**",
        "../../repositories/**",
      ],
      message:
        "Components must not import src/repositories/ directly; use hooks/services.",
    },
  ],
};

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.stories.{ts,tsx}"],
    plugins: {
      boundaries,
    },
    settings: {
      "import/resolver": {
        node: {
          extensions: [".ts", ".tsx", ".js", ".jsx"],
        },
      },
      "boundaries/include": ["src/**"],
      "boundaries/elements": [
        {
          type: "atom",
          pattern: "src/components/atoms/**",
          partialMatch: false,
        },
        {
          type: "molecule",
          pattern: "src/components/molecules/**",
          partialMatch: false,
        },
        {
          type: "organism",
          pattern: "src/components/organisms/**",
          partialMatch: false,
        },
        {
          type: "template",
          pattern: "src/components/templates/**",
          partialMatch: false,
        },
        { type: "page", pattern: "src/pages/**", partialMatch: false },
        { type: "hook", pattern: "src/hooks/**", partialMatch: false },
        { type: "context", pattern: "src/contexts/**", partialMatch: false },
        { type: "service", pattern: "src/services/**", partialMatch: false },
        {
          type: "repository",
          pattern: "src/repositories/**",
          partialMatch: false,
        },
        { type: "db", pattern: "src/db/**", partialMatch: false },
        { type: "domain", pattern: "src/domain/**", partialMatch: false },
        { type: "auth", pattern: "src/auth/**", partialMatch: false },
        { type: "lib", pattern: "src/lib/**", partialMatch: false },
        { type: "types", pattern: "src/types/**", partialMatch: false },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",
          policies: [
            {
              from: { element: { type: "atom" } },
              disallow: {
                to: {
                  element: {
                    type: [
                      "molecule",
                      "organism",
                      "template",
                      "page",
                      "hook",
                      "context",
                      "db",
                      "service",
                      "repository",
                    ],
                  },
                },
              },
              message:
                "Atoms are pure leaf components and cannot import molecules+, hooks, contexts, db, or services.",
            },
            {
              from: { element: { type: "molecule" } },
              disallow: {
                to: {
                  element: {
                    type: [
                      "organism",
                      "template",
                      "page",
                      "hook",
                      "db",
                      "service",
                      "repository",
                    ],
                  },
                },
              },
              message:
                "Molecules may compose atoms only and cannot import organisms+, data hooks, db, or services.",
            },
            {
              from: { element: { type: "molecule" } },
              dependency: { kind: "value" },
              disallow: { to: { element: { type: "context" } } },
              message:
                "Molecules cannot use runtime context hooks directly; pass props instead.",
            },
            {
              from: { element: { type: "organism" } },
              disallow: {
                to: {
                  element: {
                    type: ["template", "page", "db", "service", "repository"],
                  },
                },
              },
              message:
                "Organisms cannot import templates, pages, db/, services/, or repositories/ directly; use src/hooks/.",
            },
            {
              from: { element: { type: "template" } },
              disallow: {
                to: {
                  element: { type: ["page", "db", "service", "repository"] },
                },
              },
              message:
                "Templates define layout chrome only and cannot import pages, db/, services/, or repositories/.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.stories.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", COMPONENT_FORBIDDEN_IMPORTS],
    },
  },
  {
    files: ["src/pages/FLNCommandCenter.tsx", "src/pages/ReportCard.tsx"],
    rules: {
      "no-restricted-imports": ["error", COMPONENT_FORBIDDEN_IMPORTS],
    },
  },
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "docs/**",
      "scripts/**",
      "storybook-static/**",
      ".storybook/**",
    ],
  },
);
