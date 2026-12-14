import js from "@eslint/js";
import tseslint from "typescript-eslint";

const noNever = {
  selector: "TSAsExpression[typeAnnotation.type='TSNeverKeyword']",
  message: "Unsafe `as never` assertion is forbidden.",
};

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts", "scripts/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-restricted-syntax": [
        "error",
        noNever,
        {
          selector:
            "MemberExpression[object.name='process'][property.name='env']",
          message:
            "Direct process.env access is forbidden outside src/config/. Use loadConfig() from @/config.",
        },
      ],
    },
  },
  {
    files: ["src/config/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", noNever],
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "design/**"],
  },
);
