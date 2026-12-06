import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bright: {
          malachite: "#17c95f",
          emerald: "#15a450",
          forest: "#0e1e14",
          forestMid: "#104023",
          mint: "#e3f1e7",
          mintBorder: "#bae8cb",
          mintChart: "#90e0af",
          surface: "#f7f8fb",
          surfaceAlt: "#f4f5f8",
          border: "#d5d7db",
          ink: "#1e1f23",
          inkMuted: "#5c626e",
          inkSubtle: "#787f88",
          error: "#da3a3a",
          warning: "#ffc42c",
        },
      },
      fontFamily: {
        sans: ["var(--font-figtree)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
