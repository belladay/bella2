// Copies the renderer's HTML, CSS and bundled font files next to the compiled JS.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const src = path.join(root, "src", "renderer");
const out = path.join(root, "dist", "renderer");
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) {
  if (f.endsWith(".html") || f.endsWith(".css")) {
    fs.copyFileSync(path.join(src, f), path.join(out, f));
  }
}

// Fonts are bundled locally so the app works offline and the page's
// Content-Security-Policy can stay strict. To change the font, swap the
// package below and the @font-face rules at the top of styles.css.
const fontDir = path.join(root, "node_modules", "@fontsource", "gentium-book-plus", "files");
const fontOut = path.join(out, "fonts");
fs.mkdirSync(fontOut, { recursive: true });
for (const f of fs.readdirSync(fontDir)) {
  if (/^gentium-book-plus-latin-(400|700)-(normal|italic)\.woff2$/.test(f)) {
    fs.copyFileSync(path.join(fontDir, f), path.join(fontOut, f));
  }
}
