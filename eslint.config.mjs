import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  // Generated and build output, not source.
  {
    ignores: [
      "app/generated/prisma/**",
      ".next/**",
      ".swc/**",
      "node_modules/**",
      "coverage/**",
      "public/**", // next-pwa service worker and workbox bundles
      "next-env.d.ts",
      "videos/**", // written by `pnpm videos`
    ],
  },
  // Tests and tool configs use require() for jest mocks and CommonJS configs.
  {
    files: ["__tests__/**", "jest.config.js", "jest.setup.js", "tailwind.config.mjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];

export default eslintConfig;
