const v = (name) => `var(--rw-${name})`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        crimson: v("crimson"),
        ink: v("black"),
        surface: v("surface"),
        page: v("bg"),
        line: v("border"),
        body: v("text"),
        muted: v("muted"),
        ok: v("ok"),
        okbg: v("ok-bg"),
        warn: v("warn"),
        warnbg: v("warn-bg"),
        crit: v("crit"),
        critbg: v("crit-bg"),
        info: v("info"),
        infobg: v("info-bg"),
      },
    },
  },
  plugins: [],
};
