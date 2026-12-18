const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const buildDirectory = path.join(root, 'build');
const vercelConfig = require(path.join(root, 'vercel.json'));

if (!fs.existsSync(buildDirectory)) {
  throw new Error('Internal-link validation requires a production build. Run npm run build first.');
}

const walk = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const absolutePath = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(absolutePath) : [absolutePath];
});

const htmlFiles = walk(buildDirectory).filter((filename) => filename.endsWith('.html'));
const routeHtml = new Map();

htmlFiles.forEach((filename) => {
  const html = fs.readFileSync(filename, 'utf8');
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
  if (!canonical) return;
  routeHtml.set(new URL(canonical).pathname, html);
});

const redirects = vercelConfig.redirects || [];
const redirectFor = (pathname) => redirects.find(({ source }) => {
  if (!source.includes(':')) return source === pathname;
  const pattern = source
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:path\\\*/g, '.*')
    .replace(/:[^/]+/g, '[^/]+');
  return new RegExp(`^${pattern}$`).test(pathname);
});

const buildTargetExists = (pathname) => {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const relativePath = decodedPath.replace(/^\/+/, '');
  return routeHtml.has(pathname)
    || fs.existsSync(path.join(buildDirectory, relativePath))
    || fs.existsSync(path.join(buildDirectory, `${relativePath}.html`))
    || fs.existsSync(path.join(buildDirectory, relativePath, 'index.html'));
};

const references = [];
const languageLeaks = [];
routeHtml.forEach((html, sourceRoute) => {
  const attributes = [...html.matchAll(/\b(?:href|src)="([^"]+)"/gi)];
  attributes.forEach((match) => {
    const value = match[1].replace(/&amp;/g, '&');
    if (!value || value.startsWith('#') || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(value)) return;
    const resolved = new URL(value, `https://www.boxcomafrica.com${sourceRoute}`);
    if (resolved.origin !== 'https://www.boxcomafrica.com') return;
    references.push({ sourceRoute, value, pathname: resolved.pathname, hash: resolved.hash });
  });

  const sourceIsEnglish = sourceRoute === '/en' || sourceRoute.startsWith('/en/');
  [...html.matchAll(/<a\b([^>]*)\bhref="([^"]+)"[^>]*>/gi)].forEach((match) => {
    const attributes = match[1];
    const value = match[2].replace(/&amp;/g, '&');
    if (!value.startsWith('/')) return;
    const destination = new URL(value, 'https://www.boxcomafrica.com').pathname;
    const isLanguageSwitch = /\bclass="[^"]*language-switch/.test(attributes) || /\bhreflang="(?:en|fr)"/i.test(attributes);
    const destinationIsEnglish = destination === '/en' || destination.startsWith('/en/');
    const destinationIsFrenchPage = routeHtml.has(destination) && !destinationIsEnglish;
    if (!isLanguageSwitch && ((!sourceIsEnglish && destinationIsEnglish) || (sourceIsEnglish && destinationIsFrenchPage))) {
      languageLeaks.push({ sourceRoute, value });
    }
  });
});

const broken = [];
const redirected = [];

references.forEach((reference) => {
  const redirect = redirectFor(reference.pathname);
  if (redirect) {
    redirected.push({ ...reference, destination: redirect.destination });
    return;
  }
  if (!buildTargetExists(reference.pathname)) {
    broken.push(reference);
    return;
  }
  if (reference.hash && routeHtml.has(reference.pathname)) {
    const id = decodeURIComponent(reference.hash.slice(1));
    const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`\\bid="${escapedId}"`, 'i').test(routeHtml.get(reference.pathname))) {
      broken.push({ ...reference, reason: `missing fragment ${reference.hash}` });
    }
  }
});

const unique = (items) => [...new Map(items.map((item) => [`${item.sourceRoute}\n${item.value}`, item])).values()];
const uniqueBroken = unique(broken);
const uniqueRedirected = unique(redirected);
const uniqueLanguageLeaks = unique(languageLeaks);

if (uniqueRedirected.length) {
  console.warn(`Internal-link validation found ${uniqueRedirected.length} link${uniqueRedirected.length === 1 ? '' : 's'} that rely on redirects:`);
  uniqueRedirected.forEach(({ sourceRoute, value, destination }) => console.warn(`  ${sourceRoute} -> ${value} -> ${destination}`));
}

if (uniqueLanguageLeaks.length) {
  console.error(`Internal-link validation found ${uniqueLanguageLeaks.length} cross-language link${uniqueLanguageLeaks.length === 1 ? '' : 's'} outside language switches:`);
  uniqueLanguageLeaks.forEach(({ sourceRoute, value }) => console.error(`  ${sourceRoute} -> ${value}`));
}

if (uniqueBroken.length || uniqueLanguageLeaks.length) {
  if (!uniqueBroken.length) process.exitCode = 1;
}

if (uniqueBroken.length) {
  console.error(`Internal-link validation found ${uniqueBroken.length} broken link${uniqueBroken.length === 1 ? '' : 's'}:`);
  uniqueBroken.forEach(({ sourceRoute, value, reason }) => console.error(`  ${sourceRoute} -> ${value}${reason ? ` (${reason})` : ''}`));
  process.exitCode = 1;
} else if (!uniqueLanguageLeaks.length) {
  console.log(`Internal-link validation passed: ${references.length} rendered references across ${routeHtml.size} routes, with no broken links.`);
}
