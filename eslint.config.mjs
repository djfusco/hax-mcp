import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";

// Team convention: prefer `globalThis` over bare `window`.
const noWindowGlobal = {
  selector: "Identifier[name='window']",
  message: "Use `globalThis` instead of `window` for global-scope references.",
};

// Security: shell-string exec() with interpolated values is a command
// injection risk. Pass arguments as an array (spawnSync(cmd, [args])).
const noInterpolatedExec = {
  selector:
    "CallExpression[callee.name='exec'] > TemplateLiteral[expressions.length>0]",
  message:
    "Do not interpolate values into exec() shell strings; pass arguments as an array.",
};

// Security: the /make/ page shows what arrives in a link as text only, and
// the preview draws page bodies only as DOMPurify's sanitized nodes.
const noInnerHtml = {
  selector:
    "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]",
  message:
    "Set textContent or build elements; never write HTML from a link into the page.",
};

export default [
  {
    ignores: [
      "node_modules/",
      ".haxcms-nodejs/",
      ".vercel/",
      "data/",
      "public/preview/vendor/",
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "no-restricted-syntax": ["error", noWindowGlobal, noInterpolatedExec],
      "no-unused-vars": ["error", { caughtErrors: "none" }],
    },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      "no-restricted-syntax": [
        "error",
        noWindowGlobal,
        noInterpolatedExec,
        noInnerHtml,
      ],
    },
  },
  eslintConfigPrettier,
];
