import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[object.name='process'][property.name='env']",
          message:
            "Direct process.env access is forbidden outside src/config/. Use loadConfig() from @/config.",
        },
        {
          selector: "TSAsExpression[typeAnnotation.type='TSNeverKeyword']",
          message: "Unsafe `as never` assertion is forbidden.",
        },
      ],
    },
  },
  {
    files: ["src/config/**/*.ts", "tests/**/*.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "design/**"],
  },
);
