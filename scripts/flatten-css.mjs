/**
 * Ratakan @layer pada CSS hasil build.
 *
 * Tailwind v4 membungkus semua style di `@layer theme/base/components/utilities`.
 * Browser lama (Chromium < 99, mis. Samsung Internet/Chrome di HP Android lama)
 * mengabaikan isi @layer sehingga halaman tampil tanpa style.
 *
 * Menghapus pembungkus layer dengan mempertahankan urutan aslinya membuat
 * hasil tampilan sama di browser modern, tapi tetap terbaca di browser lama.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "fs";
import { join } from "path";
import postcss from "postcss";

function collectCss(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) collectCss(path, out);
    else if (entry.endsWith(".css")) out.push(path);
  }
  return out;
}

const files = collectCss(".next/static");
let flattened = 0;
let filesChanged = 0;

for (const file of files) {
  const css = readFileSync(file, "utf-8");
  if (!css.includes("@layer")) continue;
  const root = postcss.parse(css);
  root.walkAtRules("layer", (rule) => {
    flattened++;
    if (!rule.nodes) rule.remove(); // @layer a, b; (hanya urutan)
    else rule.replaceWith(rule.nodes); // @layer x { ... } -> isinya
  });
  writeFileSync(file, root.toString());
  filesChanged++;
}

console.log(`flatten @layer: ${flattened} blok di ${filesChanged} file CSS`);
