import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}"],
  theme: { extend: { colors: { primary: { DEFAULT: "#0f766e", dark: "#115e59" }, accent: "#d97706" } } },
} satisfies Config;
