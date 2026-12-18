const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

const root = path.resolve(__dirname, '..');
const buildDirectory = path.join(root, 'build');
const configuredRoutes = require(path.join(root, 'config', 'public-routes.json'));
const localizedRoutePairs = require(path.join(root, 'config', 'localized-route-pairs.json'));
const englishToFrenchRoutes = Object.fromEntries(Object.entries(localizedRoutePairs).map(([fr, en]) => [en, fr]));
process.env.PUBLIC_URL = process.env.PUBLIC_URL || '';

require.extensions['.css'] = () => {};
require.extensions['.svg'] = (module, filename) => {
  module.exports = filename;
};

const originalJavaScriptLoader = require.extensions['.js'];
require.extensions['.js'] = (module, filename) => {
  if (filename.includes(`${path.sep}node_modules${path.sep}`)) {
    originalJavaScriptLoader(module, filename);
    return;
  }

  const transformed = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [
      [require.resolve('@babel/preset-env'), { modules: 'commonjs', targets: { node: 'current' } }],
      [require.resolve('@babel/preset-react'), { runtime: 'automatic' }],
    ],
  });
  module._compile(transformed.code, filename);
};

const React = require('react');
const { renderToString } = require('react-dom/server');
const App = require(path.join(root, 'src', 'App.js')).default;
const blogPosts = require(path.join(root, 'src', 'content', 'generatedBlogPosts.js')).default;
const blogRoutes = blogPosts.map((post) => `${post.language === 'fr' ? '' : '/en'}/blog/${post.slug}`);
const routes = [...new Set([...configuredRoutes, ...blogRoutes])];
const routeSet = new Set(routes);
const templateCachePath = path.join(buildDirectory, '.prerender-template.html');
const template = fs.readFileSync(
  fs.existsSync(templateCachePath) ? templateCachePath : path.join(buildDirectory, 'index.html'),
  'utf8'
);
const siteUrl = (process.env.SITE_URL || 'https://www.boxcomafrica.com').replace(/\/$/, '');

if (!template.includes('<div id="root"></div>')) {
  throw new Error('Cannot pre-render: build/index.html does not contain an empty React root.');
}
fs.writeFileSync(templateCachePath, template);

function decodeHtml(value) {
  return value
    .replace(/<!--.*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Fit text into a meta description without cutting mid-sentence: keep the
// longest run of whole sentences that fits, otherwise end on a whole word
// with an ellipsis.
function fitDescription(text, maxLength = 160) {
  // decodeHtml turns inline tags into spaces ("qu' <span>agence</span> au Maroc ,")
  const clean = text
    .replace(/\s+([,.])/g, '$1')
    .replace(/(['’])\s+(?=\p{L})/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLength) return clean;

  let sentenceEnd = 0;
  for (const match of clean.matchAll(/[.!?…](?=\s|$)/g)) {
    if (match.index + 1 > maxLength) break;
    sentenceEnd = match.index + 1;
  }
  if (sentenceEnd >= 70) return clean.slice(0, sentenceEnd);

  const cut = clean.slice(0, maxLength - 1).replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '');
  return `${cut}…`;
}

const defaultSocialImage = {
  url: `${siteUrl}/assets/social/pages/home-v2.png`,
  alt: 'BOXCOM Africa, PR agency in Morocco for Africa',
  width: 2400,
  height: 1260,
  type: 'image/png',
};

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

// Blog previews use dedicated, high-quality 1.91:1 JPEGs so social platforms
// do not have to crop or heavily recompress the article artwork themselves.
// Other pages use their header photo, then the 1200x630 brand image.
function socialImageFor(markup, post) {
  if (post?.image) {
    const dedicatedPreview = `/assets/social/blog/${post.translationKey || post.slug}-v3.jpg`;
    const hasDedicatedPreview = fs.existsSync(path.join(root, 'public', dedicatedPreview));
    const imagePath = hasDedicatedPreview ? dedicatedPreview : post.image;
    return {
      url: `${siteUrl}${imagePath}`,
      alt: post.imageAlt || post.title,
      ...(hasDedicatedPreview && { width: 1200, height: 627 }),
      type: imagePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
    };
  }
  const header = [...markup.matchAll(/<img\b[^>]*>/gi)]
    .map((match) => match[0])
    .find((tag) => /\bsrc="\/assets\/[^"?]*header[^"]*"/i.test(tag));
  if (header) {
    const src = header.match(/\bsrc="([^"?]*)/)[1];
    const alt = header.match(/\balt="([^"]*)"/)?.[1];
    return { url: new URL(src, siteUrl).href, alt: alt ? decodeHtml(alt) : defaultSocialImage.alt };
  }
  return defaultSocialImage;
}

function escapeAttribute(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(value) {
  return escapeAttribute(String(value)).replace(/'/g, '&apos;');
}

function routeMetadata(route, markup) {
  const headingMatch = markup.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const heading = headingMatch ? decodeHtml(headingMatch[1]) : 'BOXCOM Africa';
  const contentAfterHeading = headingMatch ? markup.slice(headingMatch.index + headingMatch[0].length) : markup;
  const paragraphs = [...contentAfterHeading.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => decodeHtml(match[1]))
    .filter(Boolean);
  const fallbackDescription = 'BOXCOM Africa is a Casablanca-based PR agency serving brands across Morocco and Africa.';
  const extractedDescription = paragraphs.find((paragraph) => paragraph.length >= 80) || paragraphs[0] || fallbackDescription;
  const language = route === '/en' || route.startsWith('/en/') ? 'en' : 'fr';
  const post = /^(?:\/en)?\/blog\//.test(route)
    ? blogPosts.find((item) => item.slug === route.split('/').pop() && item.language === language)
    : null;
  const featuredBlogPost = route === '/blog' || route === '/en/blog'
    ? blogPosts.find((item) => item.language === language)
    : null;
  const description = fitDescription(post?.excerpt || extractedDescription || fallbackDescription);
  const isHome = route === '/' || route === '/en';
  const pageSocialImage = pageSocialImages[route];
  const pageSocialSize = pageSocialImage ? pageSocialImageSize(pageSocialImage) : null;

  const explicitMetadata = {
    '/services/communication-de-crise': {
      title: 'Communication de crise au Maroc | BOXCOM Africa',
      description: 'BOXCOM Africa, agence RP au Maroc, surveille, évalue et répond aux crises médiatiques 24h/24, avec des relations presse construites avant la crise.',
    },
    '/en/services/crisis-communication': {
      title: 'Crisis Communication in Morocco | BOXCOM Africa',
      description: 'BOXCOM Africa, a PR agency in Morocco, monitors, assesses and responds to media crises 24/7, with press relations built before the crisis.',
    },
    // Listing pages: the first paragraph belongs to the first post / project card.
    '/blog': {
      description: 'Le blog de BOXCOM Africa : relations presse, relations médias et communication sur les marchés africains, vus depuis Casablanca.',
    },
    '/en/blog': {
      description: 'The BOXCOM Africa blog: press relations, media relations and communication insights on African markets, from our PR team in Casablanca.',
    },
    '/en/projects': {
      description: 'Selected PR projects by BOXCOM Africa in Morocco and Africa, for brands including Samsung, inDrive, DeFacto, GWM, NTT DATA and Modanisa.',
    },
  }[route];

  return {
    title: explicitMetadata?.title || (isHome
      ? (route === '/' ? 'Agence de relations presse au Maroc | BOXCOM Africa' : 'PR Agency in Morocco for Africa | BOXCOM Africa')
      : `${heading} | BOXCOM Africa`),
    description: explicitMetadata?.description || description,
    language,
    type: route.startsWith('/en/blog/') || route.startsWith('/blog/') ? 'article' : 'website',
    image: pageSocialImage
      ? {
        url: pageSocialImage.startsWith('/')
          ? `${siteUrl}${pageSocialImage}`
          : `${siteUrl}/assets/social/pages/${pageSocialImage}`,
        alt: heading,
        width: pageSocialSize.width,
        height: pageSocialSize.height,
        type: pageSocialImage.endsWith('.png') ? 'image/png' : 'image/jpeg',
      }
      : socialImageFor(markup, post || featuredBlogPost),
  };
}

function extractFaqItems(markup) {
  const items = [];
  const pattern = /<button[^>]*class="[^"]*(?:faq-item__button|internal-faq__button)[^"]*"[^>]*>([\s\S]*?)<\/button><\/h3><div[^>]*class="[^"]*(?:faq-item__panel|internal-faq__answer)[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let match = pattern.exec(markup);

  while (match) {
    const questionMatch = match[1].match(/<span[^>]*>([\s\S]*?)<\/span>/i);
    const question = decodeHtml(questionMatch ? questionMatch[1] : match[1]);
    const answer = decodeHtml(match[2]);
    if (question && answer) items.push({ question, answer });
    match = pattern.exec(markup);
  }

  return items;
}

function structuredData(route, metadata, markup) {
  const url = `${siteUrl}${route}`;
  const organizationId = `${siteUrl}/#organization`;
  const graph = [{
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: metadata.title,
    description: metadata.description,
    inLanguage: metadata.language,
    isPartOf: { '@id': `${siteUrl}/#website` },
    about: { '@id': organizationId },
  }];

  if (route === '/' || route === '/en') {
    graph.push(
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: 'BOXCOM Africa',
        url: siteUrl,
        logo: `${siteUrl}/favicon-b.png`,
        email: 'contact@box-com.com',
        telephone: '+212522219933',
        address: {
          '@type': 'PostalAddress',
          streetAddress: '3 Rue El Jihani, Quartier Racine',
          addressLocality: 'Casablanca',
          postalCode: '20250',
          addressCountry: 'MA',
        },
        sameAs: ['https://www.linkedin.com/company/boxcom-africa'],
        // The footer's LinkedIn / Facebook / Instagram profiles belong to the parent agency.
        parentOrganization: {
          '@type': 'Organization',
          '@id': 'https://www.box-com.com/#organization',
          name: 'Boxcom',
          url: 'https://www.box-com.com/',
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        url: siteUrl,
        name: 'BOXCOM Africa',
        publisher: { '@id': organizationId },
        inLanguage: ['en', 'fr'],
      }
    );
  }

  if (/^(?:\/en)?\/services\//.test(route)) {
    graph.push({
      '@type': 'Service',
      name: metadata.title.replace(/ \| BOXCOM Africa$/, ''),
      description: metadata.description,
      url,
      provider: { '@id': organizationId },
      areaServed: ['Morocco', 'Africa'],
    });
  }

  if (route.startsWith('/en/blog/') || route.startsWith('/blog/')) {
    const slug = route.split('/').pop();
    const post = blogPosts.find((item) => item.slug === slug && item.language === metadata.language);
    graph.push({
      '@type': 'Article',
      headline: metadata.title.replace(/ \| BOXCOM Africa$/, ''),
      description: metadata.description,
      inLanguage: metadata.language,
      mainEntityOfPage: { '@id': `${url}#webpage` },
      author: { '@type': 'Organization', '@id': organizationId, name: post?.author || 'BOXCOM Africa' },
      publisher: { '@id': organizationId },
      ...(post?.sortDate && { datePublished: post.sortDate, dateModified: post.sortDate }),
      image: { '@type': 'ImageObject', url: metadata.image.url, caption: metadata.image.alt },
    });
  }

  const pathParts = route.split('/').filter(Boolean);
  if (pathParts.length) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'BOXCOM Africa', item: `${siteUrl}/` },
        ...pathParts.map((part, index) => ({
          '@type': 'ListItem',
          position: index + 2,
          name: index === pathParts.length - 1
            ? metadata.title.replace(/ \| BOXCOM Africa$/, '')
            : part.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
          item: `${siteUrl}/${pathParts.slice(0, index + 1).join('/')}`,
        })),
      ],
    });
  }

  const faqItems = extractFaqItems(markup);
  if (faqItems.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    });
  }

  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

function applyMetadata(html, route, markup, metadata) {
  const canonicalUrl = `${siteUrl}${route}`;
  const title = escapeAttribute(metadata.title);
  const description = escapeAttribute(metadata.description);
  const socialImage = escapeAttribute(metadata.image.url);
  const socialImageAlt = escapeAttribute(metadata.image.alt);
  const socialImageType = metadata.image.type
    ? `<meta property="og:image:type" content="${escapeAttribute(metadata.image.type)}" />`
    : '';
  const socialImageSize = metadata.image.width
    ? [
      `<meta property="og:image:width" content="${metadata.image.width}" />`,
      `<meta property="og:image:height" content="${metadata.image.height}" />`,
    ]
    : [];
  const routeLanguage = route === '/en' || route.startsWith('/en/') ? 'en' : 'fr';
  const routeBlogPost = /^(?:\/en)?\/blog\//.test(route)
    ? blogPosts.find((post) => post.language === routeLanguage && post.slug === route.split('/').pop())
    : null;
  const pairedEnglishPost = routeBlogPost
    ? blogPosts.find((post) => post.language === 'en' && post.translationKey === routeBlogPost.translationKey)
    : null;
  const pairedFrenchPost = routeBlogPost
    ? blogPosts.find((post) => post.language === 'fr' && post.translationKey === routeBlogPost.translationKey)
    : null;
  const englishRoute = pairedEnglishPost
    ? `/en/blog/${pairedEnglishPost.slug}`
    : localizedRoutePairs[route]
    ? localizedRoutePairs[route]
    : route === '/en' || route.startsWith('/en/')
    ? route
    : route === '/' ? '/en' : `/en${route}`;
  const frenchRoute = pairedFrenchPost
    ? `/blog/${pairedFrenchPost.slug}`
    : englishToFrenchRoutes[route]
    ? englishToFrenchRoutes[route]
    : route === '/en'
    ? '/'
    : route.startsWith('/en/') ? route.slice(3) : route;
  const hasLanguagePair = routeSet.has(englishRoute) && routeSet.has(frenchRoute);
  const languageAlternates = hasLanguagePair ? [
    `<link rel="alternate" hreflang="en" href="${siteUrl}${englishRoute}" />`,
    `<link rel="alternate" hreflang="fr" href="${siteUrl}${frenchRoute}" />`,
    `<link rel="alternate" hreflang="x-default" href="${siteUrl}${frenchRoute}" />`,
  ] : [
    `<link rel="alternate" hreflang="${metadata.language}" href="${canonicalUrl}" />`,
    `<link rel="alternate" hreflang="x-default" href="${canonicalUrl}" />`,
  ];
  const tags = [
    `<link rel="canonical" href="${canonicalUrl}" />`,
    `<link rel="alternate" type="application/rss+xml" title="BOXCOM Africa Insights" href="${siteUrl}/rss.xml" />`,
    ...languageAlternates,
    '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1" />',
    `<meta property="og:type" content="${metadata.type}" />`,
    '<meta property="og:site_name" content="BOXCOM Africa" />',
    `<meta property="og:locale" content="${metadata.language === 'fr' ? 'fr_FR' : 'en_US'}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    `<meta property="og:image" content="${socialImage}" />`,
    `<meta property="og:image:url" content="${socialImage}" />`,
    `<meta property="og:image:secure_url" content="${socialImage}" />`,
    socialImageType,
    ...socialImageSize,
    `<meta property="og:image:alt" content="${socialImageAlt}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${socialImage}" />`,
    `<meta name="twitter:image:alt" content="${socialImageAlt}" />`,
    `<script type="application/ld+json">${structuredData(route, metadata, markup)}</script>`,
  ].join('');

  return html
    .replace(/<html lang="[^"]*">/, `<html lang="${metadata.language}">`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${description}"/>`)
    .replace('</head>', `${tags}</head>`);
}

const renderedRoutes = [];
routes.forEach((route) => {
  globalThis.__BOXCOM_PRERENDER_ROUTE__ = route;
  const markup = renderToString(React.createElement(App));
  const metadata = routeMetadata(route, markup);
  const renderedHtml = template.replace('<div id="root"></div>', `<div id="root">${markup}</div>`);
  const html = applyMetadata(renderedHtml, route, markup, metadata);
  const outputDirectory = route === '/'
    ? buildDirectory
    : path.join(buildDirectory, route.replace(/^\//, ''));

  fs.mkdirSync(outputDirectory, { recursive: true });
  fs.writeFileSync(path.join(outputDirectory, 'index.html'), html);
  if (route !== '/') {
    fs.writeFileSync(path.join(buildDirectory, `${route.replace(/^\//, '')}.html`), html);
  }
  renderedRoutes.push({ route, ...metadata });
});

delete globalThis.__BOXCOM_PRERENDER_ROUTE__;

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...routes.map((route) => `  <url><loc>${siteUrl}${route}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
fs.writeFileSync(path.join(buildDirectory, 'sitemap.xml'), sitemap);

const rss = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
  '<channel>',
  '  <title>BOXCOM Africa Insights</title>',
  `  <link>${siteUrl}/en/blog</link>`,
  '  <description>PR, media relations and African market insights from BOXCOM Africa.</description>',
  '  <language>en</language>',
  `  <atom:link href="${siteUrl}/rss.xml" rel="self" type="application/rss+xml" />`,
  ...blogPosts.filter((post) => post.language === 'en').flatMap((post) => {
    const url = `${siteUrl}/en/blog/${post.slug}`;
    return [
      '  <item>',
      `    <title>${escapeXml(post.title)}</title>`,
      `    <link>${url}</link>`,
      `    <guid isPermaLink="true">${url}</guid>`,
      `    <pubDate>${new Date(`${post.sortDate}T12:00:00Z`).toUTCString()}</pubDate>`,
      `    <description>${escapeXml(post.excerpt)}</description>`,
      ...(post.category ? [`    <category>${escapeXml(post.category)}</category>`] : []),
      '  </item>',
    ];
  }),
  '</channel>',
  '</rss>',
  '',
].join('\n');
fs.writeFileSync(path.join(buildDirectory, 'rss.xml'), rss);

const llms = [
  '# BOXCOM Africa',
  '',
  '> BOXCOM Africa is a Casablanca-based public relations agency serving brands in Morocco and across African markets.',
  '',
  `Canonical website: ${siteUrl}/`,
  `Sitemap: ${siteUrl}/sitemap.xml`,
  `Blog feed: ${siteUrl}/rss.xml`,
  '',
  '## French pages',
  '',
  ...renderedRoutes
    .filter(({ route }) => route !== '/en' && !route.startsWith('/en/'))
    .map(({ route, title, description }) => `- [${title.replace(/ \| BOXCOM Africa$/, '')}](${siteUrl}${route}): ${description}`),
  '',
  '## English pages',
  '',
  ...renderedRoutes
    .filter(({ route }) => route === '/en' || route.startsWith('/en/'))
    .map(({ route, title, description }) => `- [${title.replace(/ \| BOXCOM Africa$/, '')}](${siteUrl}${route}): ${description}`),
  '',
].join('\n');
fs.writeFileSync(path.join(buildDirectory, 'llms.txt'), llms);

console.log(`Pre-rendered ${routes.length} routes and generated sitemap.xml, rss.xml, and llms.txt.`);
