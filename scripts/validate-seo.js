const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const buildDirectory = path.join(root, 'build');
const routes = require(path.join(root, 'config', 'public-routes.json'));
const generatedPostsSource = fs.readFileSync(path.join(root, 'src', 'content', 'generatedBlogPosts.js'), 'utf8');
const blogPosts = JSON.parse(generatedPostsSource.match(/const posts = ([\s\S]*?);\n\nexport default posts;/)[1]);
const siteUrl = (process.env.SITE_URL || 'https://www.boxcomafrica.com').replace(/\/$/, '');
const pageSocialImages = {
  '/contact': 'about-contact-v3.png',
  '/a-propos': 'about-fr-v4.png',
  '/en/about': 'about-en-v4.png',
  '/services': 'services-v4.jpg',
  '/en/services': 'services-v4.jpg',
  '/services/relations-medias': 'media-relations-fr-v7.png',
  '/en/services/media-relations': 'media-relations-v4.jpg',
  '/services/evenements-medias': 'media-events-v4.jpg',
  '/en/services/media-events': 'media-events-en-v7.png',
  '/services/veille-mediatique': 'media-monitoring-fr-v8.png',
  '/en/services/media-monitoring': 'media-monitoring-v7.png',
  '/services/rp-sociale': 'social-pr-v4.jpg',
  '/en/services/social-pr': 'social-pr-v4.jpg',
  '/services/creation-contenu-rp': 'pr-content-creation-v4.jpg',
  '/en/services/pr-content-creation': 'pr-content-creation-en-v7.png',
  '/services/relations-influenceurs': 'influencer-relations-v5.jpg',
  '/en/services/influencer-relations': 'influencer-relations-v5.jpg',
  '/services/communication-de-crise': 'crisis-communication-v6.png',
  '/en/services/crisis-communication': 'crisis-communication-v6.png',
  '/etudes-de-cas': 'projects-fr-v8.png',
  '/en/projects': 'projects-v7.png',
};

function pageSocialImageSize(filename) {
  if (filename === 'home-v2.png' || filename === 'about-contact-v3.png' || filename.startsWith('about-')) {
    return { width: 2400, height: 1260 };
  }
  if (filename === 'media-monitoring-v7.png' || filename === 'media-monitoring-fr-v8.png') {
    return { width: 2400, height: 1254 };
  }
  if (filename === 'social-pr-v4.jpg') return { width: 1536, height: 804 };
  if (filename === 'pr-content-creation-v4.jpg' || filename === 'pr-content-creation-en-v7.png') {
    return { width: 2000, height: 1046 };
  }
  return { width: 2200, height: 1150 };
}

function fail(message) {
  throw new Error(`SEO validation failed: ${message}`);
}

function routeFile(route) {
  return route === '/'
    ? path.join(buildDirectory, 'index.html')
    : path.join(buildDirectory, route.replace(/^\//, ''), 'index.html');
}

routes.forEach((route) => {
  const filename = routeFile(route);
  if (!fs.existsSync(filename)) fail(`${route} has no pre-rendered HTML file`);
  if (route !== '/' && !fs.existsSync(path.join(buildDirectory, `${route.replace(/^\//, '')}.html`))) {
    fail(`${route} has no Vercel clean-URL HTML file`);
  }
  const html = fs.readFileSync(filename, 'utf8');
  const expectedLanguage = route === '/en' || route.startsWith('/en/') ? 'en' : 'fr';
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!/<div id="root">.+<\/div><\/body>/s.test(html)) fail(`${route} has an empty application root`);
  if (!/<h1\b/i.test(html)) fail(`${route} has no H1`);
  if (text.length < 300) fail(`${route} exposes too little text without JavaScript`);
  if (!html.includes(`<html lang="${expectedLanguage}">`)) fail(`${route} has the wrong document language`);
  if (!html.includes(`rel="canonical" href="${siteUrl}${route}"`)) fail(`${route} has the wrong canonical URL`);
  if (!html.includes(`hreflang="${expectedLanguage}" href="${siteUrl}${route}"`)) {
    fail(`${route} has no self-referencing ${expectedLanguage} hreflang`);
  }
  if (!html.includes('hreflang="x-default"')) fail(`${route} has no x-default hreflang`);
  if (!html.includes('name="description"')) fail(`${route} has no description`);
  if (!html.includes('property="og:title"') || !html.includes('name="twitter:card"')) fail(`${route} lacks social metadata`);
  if (html.includes('href="#/') || html.includes('undefined/assets/')) fail(`${route} contains an obsolete or invalid URL`);

  if (route === '/blog' || route === '/en/blog' || /^(?:\/en)?\/blog\//.test(route)) {
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/i)?.[1];
    const imageUrl = html.match(/<meta property="og:image:url" content="([^"]+)"/i)?.[1];
    const secureImage = html.match(/<meta property="og:image:secure_url" content="([^"]+)"/i)?.[1];
    const twitterImage = html.match(/<meta name="twitter:image" content="([^"]+)"/i)?.[1];
    const featuredSlug = html.match(/class="blog-featured__image" href="[^"]*\/([^/"]+)"/i)?.[1];
    const routePost = /^(?:\/en)?\/blog\//.test(route)
      ? blogPosts.find((post) => post.slug === route.split('/').pop() && post.language === expectedLanguage)
      : null;
    const socialSlug = routePost?.translationKey || (route === '/blog' || route === '/en/blog'
      ? featuredSlug
      : route.split('/').pop());
    const dedicatedSocialImage = socialSlug
      ? `${siteUrl}/assets/social/blog/${socialSlug}-v3.jpg`
      : null;
    const dedicatedImageFile = socialSlug
      ? path.join(root, 'public', 'assets', 'social', 'blog', `${socialSlug}-v3.jpg`)
      : null;
    const contentImage = route === '/blog' || route === '/en/blog'
      ? html.match(/class="blog-featured__image"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"/i)?.[1]
      : html.match(/class="blog-post-hero__media"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"/i)?.[1];
    const usesDedicatedImage = dedicatedImageFile && fs.existsSync(dedicatedImageFile);
    const expectedSocialImage = usesDedicatedImage
      ? dedicatedSocialImage
      : contentImage ? new URL(contentImage, siteUrl).href : null;
    const expectedImageFile = usesDedicatedImage
      ? dedicatedImageFile
      : contentImage ? path.join(root, 'public', contentImage.replace(/^\//, '')) : null;
    const expectedImageType = expectedSocialImage?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

    if (!ogImage || !twitterImage) fail(`${route} has incomplete social image metadata`);
    if (ogImage.includes('favicon-b.png') || twitterImage.includes('favicon-b.png')) {
      fail(`${route} uses the favicon as its social image`);
    }
    if (!expectedSocialImage || ogImage !== expectedSocialImage || imageUrl !== expectedSocialImage
      || secureImage !== expectedSocialImage || twitterImage !== expectedSocialImage) {
      fail(`${route} social metadata does not use its ${route.endsWith('/blog') ? 'featured' : 'article'} image`);
    }
    if (!expectedImageFile || !fs.existsSync(expectedImageFile)) fail(`${route} social image file is missing`);
    if (!html.includes(`<meta property="og:image:type" content="${expectedImageType}" />`)) {
      fail(`${route} social image has an incorrect type`);
    }
    if (usesDedicatedImage && (!html.includes('<meta property="og:image:width" content="1200" />')
      || !html.includes('<meta property="og:image:height" content="627" />'))) {
      fail(`${route} social image has incorrect or missing dimensions`);
    }
  }

  if (pageSocialImages[route]) {
    const socialImagePath = pageSocialImages[route];
    const { width: expectedWidth, height: expectedHeight } = pageSocialImageSize(socialImagePath);
    const expectedType = socialImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const expectedSocialImage = socialImagePath.startsWith('/')
      ? `${siteUrl}${socialImagePath}`
      : `${siteUrl}/assets/social/pages/${socialImagePath}`;
    const expectedImageFile = socialImagePath.startsWith('/')
      ? path.join(root, 'public', socialImagePath.slice(1))
      : path.join(root, 'public', 'assets', 'social', 'pages', socialImagePath);
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/i)?.[1];
    const imageUrl = html.match(/<meta property="og:image:url" content="([^"]+)"/i)?.[1];
    const secureImage = html.match(/<meta property="og:image:secure_url" content="([^"]+)"/i)?.[1];
    const twitterImage = html.match(/<meta name="twitter:image" content="([^"]+)"/i)?.[1];

    if (ogImage !== expectedSocialImage || imageUrl !== expectedSocialImage
      || secureImage !== expectedSocialImage || twitterImage !== expectedSocialImage) {
      fail(`${route} does not use its dedicated social image`);
    }
    if (!fs.existsSync(expectedImageFile)) fail(`${route} dedicated social image file is missing`);
    if (!html.includes(`<meta property="og:image:type" content="${expectedType}" />`)) {
      fail(`${route} social image has the wrong image type`);
    }
    if (!html.includes(`<meta property="og:image:width" content="${expectedWidth}" />`)
      || !html.includes(`<meta property="og:image:height" content="${expectedHeight}" />`)) {
      fail(`${route} social image has incorrect or missing dimensions`);
    }
  }

  const structuredData = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!structuredData) fail(`${route} has no JSON-LD`);
  JSON.parse(structuredData[1]);

  for (const image of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = image[0];
    if (!/\balt="[^"]*"/.test(tag)) fail(`${route} contains an image without alt text: ${tag}`);
    if (/\balt=""/.test(tag) && !/\baria-hidden="true"/.test(tag)) {
      fail(`${route} contains an unmarked decorative image: ${tag}`);
    }
  }
});

// A translated page must advertise the same social-image dimensions as its
// counterpart. Filename and encoding may differ when one locale needs a fresh
// URL or lossless file to invalidate a stale social-platform cache.
routes.filter((route) => !route.startsWith('/en')).forEach((frenchRoute) => {
  const frenchHtml = fs.readFileSync(routeFile(frenchRoute), 'utf8');
  const englishRoute = frenchHtml.match(
    new RegExp(`<link rel="alternate" hreflang="en" href="${siteUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^"]+)"`, 'i')
  )?.[1];

  if (!englishRoute || !routes.includes(englishRoute)) return;

  const englishHtml = fs.readFileSync(routeFile(englishRoute), 'utf8');
  const socialMetadata = (html) => ({
    width: html.match(/<meta property="og:image:width" content="([^"]+)"/i)?.[1],
    height: html.match(/<meta property="og:image:height" content="([^"]+)"/i)?.[1],
  });

  if (JSON.stringify(socialMetadata(frenchHtml)) !== JSON.stringify(socialMetadata(englishHtml))) {
    fail(`${frenchRoute} and ${englishRoute} do not use identical social image metadata`);
  }
});

const sitemap = fs.readFileSync(path.join(buildDirectory, 'sitemap.xml'), 'utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
if (sitemapUrls.length !== routes.length) fail('sitemap route count does not match the public route inventory');
routes.forEach((route) => {
  if (!sitemapUrls.includes(`${siteUrl}${route}`)) fail(`sitemap is missing ${route}`);
});

const rss = fs.readFileSync(path.join(buildDirectory, 'rss.xml'), 'utf8');
const englishPostCount = blogPosts.filter((post) => post.language === 'en').length;
if ((rss.match(/<item>/g) || []).length !== englishPostCount) fail('RSS item count does not match published English posts');

const llms = fs.readFileSync(path.join(buildDirectory, 'llms.txt'), 'utf8');
routes.forEach((route) => {
  if (!llms.includes(`${siteUrl}${route}`)) fail(`llms.txt is missing ${route}`);
});

const notFound = fs.readFileSync(path.join(buildDirectory, '404.html'), 'utf8');
if (!notFound.includes('name="robots" content="noindex"')) fail('404 page is not marked noindex');

console.log(`SEO validation passed for ${routes.length} pre-rendered routes and ${englishPostCount} RSS posts.`);
