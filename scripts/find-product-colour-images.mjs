import fs from "node:fs";
import path from "node:path";

const articlesDir = "content/articles";
const standardColors = [
  { name: "Blau", hex: "#2563EB" }, { name: "Rot", hex: "#DC2626" },
  { name: "Schwarz", hex: "#18181B" }, { name: "Orange", hex: "#EA580C" },
  { name: "Grün", hex: "#16A34A" }, { name: "Weiß", hex: "#FFFFFF" }
];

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
function decodeHtml(value) {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
function absoluteUrl(value, base) {
  try {
    const url = new URL(decodeHtml(value), base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}
function extractMetaImages(html, pageUrl) {
  const found = [];
  const meta = /<meta\b[^>]*(?:property|name)=["'](?:og:image|og:image:url|twitter:image|twitter:image:src)["'][^>]*content=["']([^"']+)["'][^>]*>/gi;
  const reverseMeta = /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|og:image:url|twitter:image|twitter:image:src)["'][^>]*>/gi;
  for (const re of [meta, reverseMeta]) {
    let match;
    while ((match = re.exec(html))) found.push(absoluteUrl(match[1], pageUrl));
  }
  const ld = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ld.exec(html))) {
    try {
      const collect = value => {
        if (!value) return;
        if (typeof value === "string") found.push(absoluteUrl(value, pageUrl));
        else if (Array.isArray(value)) value.forEach(collect);
        else if (typeof value === "object") {
          if (value.url) collect(value.url);
          if (value.contentUrl) collect(value.contentUrl);
          if (value.image) collect(value.image);
          if (value["@graph"]) collect(value["@graph"]);
        }
      };
      collect(JSON.parse(match[1]));
    } catch { /* Ignore malformed structured data. */ }
  }
  return [...new Set(found.filter(url => url && !/sprite|logo|icon|avatar|placeholder/i.test(url)))];
}
async function searchRetailerProductPage(query) {
  const searchUrl = "https://html.duckduckgo.com/html/?" + new URLSearchParams({ q: query });
  const searchResponse = await fetch(searchUrl, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; THSportweltProductImageBot/1.0)" },
    signal: AbortSignal.timeout(15000)
  });
  if (!searchResponse.ok) throw new Error("DuckDuckGo search returned HTTP " + searchResponse.status);
  const searchHtml = await searchResponse.text();
  const links = [];
  const resultLink = /<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["']/gi;
  let match;
  while ((match = resultLink.exec(searchHtml)) && links.length < 10) {
    let link = decodeHtml(match[1]);
    try {
      const parsed = new URL(link, "https://duckduckgo.com");
      const redirect = parsed.searchParams.get("uddg");
      if (redirect) link = redirect;
    } catch { continue; }
    try {
      const parsedLink = new URL(link);
      if ((parsedLink.protocol === "https:" || parsedLink.protocol === "http:") &&
          !/duckduckgo\.com|google\.com|bing\.com/i.test(parsedLink.hostname) &&
          !links.includes(link)) links.push(link);
    } catch { /* Ignore malformed result URLs. */ }
  }

  for (const pageUrl of links.slice(0, 8)) {
    try {
      const pageResponse = await fetch(pageUrl, {
        headers: { "user-agent": "Mozilla/5.0 (compatible; THSportweltProductImageBot/1.0)" },
        signal: AbortSignal.timeout(12000),
        redirect: "follow"
      });
      if (!pageResponse.ok) continue;
      const html = (await pageResponse.text()).slice(0, 2_000_000);
      const images = extractMetaImages(html, pageResponse.url || pageUrl);
      if (images.length) return images[0];
    } catch (error) {
      console.log("Could not inspect retailer page " + pageUrl + ": " + error.message);
    }
  }
  return "";
}

const files = fs.readdirSync(articlesDir).filter(name => name.endsWith(".md"));
let changed = 0;
for (const name of files) {
  const file = path.join(articlesDir, name);
  const content = fs.readFileSync(file, "utf8");
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) continue;

  const frontmatter = fm[1];
  const title = scalar(frontmatter, "title") || name.replace(/\.md$/, "");
  const brand = scalar(frontmatter, "brand");
  const colors = jsonField(frontmatter, "colorsJson", standardColors);
  if (!Array.isArray(colors) || !colors.length) continue;
  const images = jsonField(frontmatter, "colorImagesJson", {});
  let fileChanged = false;

  for (const color of colors) {
    if (!color?.name) continue;
    const key = String(color.name).toLowerCase();
    const current = images[key];
    if (current && !/\/xs\//i.test(current)) continue;

    const query = [brand, title, color.name, "sports shirt product photo shop"].filter(Boolean).join(" ");
    try {
      const url = await searchRetailerProductPage(query);
      if (url) {
        images[key] = url;
        fileChanged = true;
        console.log("Found retailer product image for " + title + " / " + color.name + ".");
      } else {
        console.log("No matching retailer image found for " + title + " / " + color.name + ".");
      }
    } catch (error) {
      console.log("Search failed for " + title + " / " + color.name + ": " + error.message);
    }
  }

  if (!fileChanged) continue;
  const serialized = "colorImagesJson: " + quoteYamlJson(images);
  let updated = content;
  if (/^colorImagesJson:\s*.*$/m.test(frontmatter)) {
    updated = content.replace(/^colorImagesJson:\s*.*$/m, serialized);
  } else {
    updated = content.replace(fm[0], fm[0].replace(fm[1], fm[1] + "\n" + serialized));
  }
  fs.writeFileSync(file, updated);
  changed++;
}
console.log("Updated " + changed + " product article(s).");
