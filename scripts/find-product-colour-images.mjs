import fs from "node:fs";
import path from "node:path";

const articlesDir = "content/articles";
const apiKey = process.env.SERPAPI_API_KEY;
if (!apiKey) {
  console.error("Missing SERPAPI_API_KEY GitHub Actions secret.");
  process.exit(1);
}

const standardColors = [
  { name: "Blau", hex: "#2563EB" }, { name: "Rot", hex: "#DC2626" },
  { name: "Schwarz", hex: "#18181B" }, { name: "Orange", hex: "#EA580C" },
  { name: "Grün", hex: "#16A34A" }, { name: "Weiß", hex: "#FFFFFF" }
];

const officialDomains = {
  Nike: "nike.com", adidas: "adidas.de", Puma: "eu.puma.com",
  Craft: "craft-sportswear.com", Joma: "joma-sport.com", Jako: "jako.com",
  Erima: "erima.de", Derbystar: "derbystar.de", Uhlsport: "uhlsport.com"
};

function scalar(frontmatter, key) {
  const match = frontmatter.match(new RegExp("^" + key + ":\\s*(.*)$", "m"));
  if (!match) return "";
  let value = match[1].trim();
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) value = value.slice(1, -1);
  return value;
}
function jsonField(frontmatter, key, fallback) {
  const raw = scalar(frontmatter, key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
function quoteYamlJson(value) {
  return "'" + JSON.stringify(value).replace(/'/g, "''") + "'";
}
async function searchImage(query, domain) {
  // Prefer the manufacturer, then allow reputable retailers and other product-photo sources.
  const searches = [query + " site:" + domain, query + " product photo"];
  for (const searchQuery of searches) {
    const params = new URLSearchParams({
      engine: "google_images",
      q: searchQuery,
      api_key: apiKey,
      safe: "active"
    });
    const response = await fetch("https://serpapi.com/search.json?" + params);
    if (!response.ok) throw new Error("SerpApi returned HTTP " + response.status);
    const data = await response.json();
    const candidates = Array.isArray(data.images_results) ? data.images_results : [];
    const best = candidates
      .filter(x => x.original && (
        !Number(x.original_width) || !Number(x.original_height) ||
        (Number(x.original_width) >= 350 && Number(x.original_height) >= 350)
      ))
      .sort((a, b) => (Number(b.original_width || 0) * Number(b.original_height || 0)) - (Number(a.original_width || 0) * Number(a.original_height || 0)))[0]?.original;
    if (best) return best;
  }
  return "";
}

const files = fs.readdirSync(articlesDir).filter(name => name.endsWith(".md"));
let changed = 0;
for (const name of files) {
  const file = path.join(articlesDir, name);
  let content = fs.readFileSync(file, "utf8");
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) continue;

  const frontmatter = fm[1];
  const title = scalar(frontmatter, "title") || name.replace(/\.md$/, "");
  const brand = scalar(frontmatter, "brand");
  const domain = officialDomains[brand];
  if (!domain) {
    console.log("Skipping " + title + ": no verified official manufacturer domain for brand " + (brand || "(missing)") + ".");
    continue;
  }

  const colors = jsonField(frontmatter, "colorsJson", standardColors);
  if (!Array.isArray(colors) || !colors.length) continue;
  const images = jsonField(frontmatter, "colorImagesJson", {});
  let fileChanged = false;

  for (const color of colors) {
    if (!color?.name) continue;
    const key = String(color.name).toLowerCase();
    const current = images[key];
    // Replace known thumbnail links; retain already supplied full-size images.
    if (current && !/\/xs\//i.test(current)) continue;

    const url = await searchImage(brand + " " + title + " " + color.name + " official product photo", domain);
    if (url) {
      images[key] = url;
      fileChanged = true;
      console.log("Found high-resolution " + color.name + " image for " + title + ".");
    } else {
      console.log("No suitable product image found for " + title + " / " + color.name + ".");
    }
  }

  if (!fileChanged) continue;
  let updated = content;
  const serialized = "colorImagesJson: " + quoteYamlJson(images);
  if (/^colorImagesJson:\s*.*$/m.test(frontmatter)) {
    updated = content.replace(/^colorImagesJson:\s*.*$/m, serialized);
  } else {
    updated = content.replace(fm[0], fm[0].replace(fm[1], fm[1] + "\n" + serialized));
  }
  fs.writeFileSync(file, updated);
  changed++;
}
console.log("Updated " + changed + " product article(s).");
