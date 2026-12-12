/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      colors: {
        obsidian: "#060913",
        cyber: "#22d3ee",
        neonpink: "#f472b6",
        goldsss: "#facc15",
      },
    },
  },
  plugins: [],
};
