import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#18202f",
        cloud: "#f7f9fc",
        mint: "#0f9f7a",
        coral: "#e85d3f",
      },
      boxShadow: {
        soft: "0 18px 55px rgba(24, 32, 47, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
