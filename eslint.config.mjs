import globals from "globals";

export default [
  {
    files: [
      "plugin/**/*.mjs",
      "plugin/**/*.cjs",
      "scripts/**/*.mjs",
      "tests/**/*.cjs",
    ],
    languageOptions: { globals: globals.node },
    rules: {
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "no-unreachable": "error",
    },
  },
];
