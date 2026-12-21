// Cloudflare Worker: 直接托管 PetCustomPrint 多语言静态站
// 路由规则:
//   /                  -> index.html (en)
//   /zh/ /zh/about.html 等 -> zh/<page>
//   /assets/*          -> assets/*
//   /robots.txt, /sitemap.xml -> 直接返回
//   /xxx（无扩展名）   -> 自动补 .html（如 /products -> products.html）
//   /zh            -> 302 到 /zh/

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);

    // 只允许 GET/HEAD
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    // 根路径
    if (pathname === '/' || pathname === '') {
      return serveAsset(env, 'index.html', url);
    }

    // 语言目录 /zh -> 302 /zh/
    const m = pathname.match(/^\/(zh|es|de|fr)$/);
    if (m) return Response.redirect(url.origin + '/' + m[1] + '/', 302);

    // /zh/ -> zh/index.html
    if (/^\/(zh|es|de|fr)\/$/.test(pathname)) {
      pathname = pathname + 'index.html';
    }

    // 去掉开头的 /
    let key = pathname.replace(/^\/+/, '');

    // 没有扩展名 → 尝试 .html（如 /about -> about.html）；语言目录内同理
    if (!/\.[a-zA-Z0-9]+$/.test(key)) {
      key = key.replace(/\/$/, '') + '.html';
    }

    return serveAsset(env, key, url);
  }
};

async function serveAsset(env, key, url) {
  // 从 Worker 的静态资源绑定取文件（wrangler.toml 里配置 assets）
  const req = new Request(url.origin + '/' + key, { method: 'GET' });
  let resp = null;
  try {
    if (env.ASSETS) {
      resp = await env.ASSETS.fetch(req);
    }
  } catch (e) {
    // 忽略，走下面的 fetch 回退
  }
  if (!resp || resp.status === 404) {
    // 回退：直接 fetch 同域名（若有 404 处理则不是必需）
    resp = await fetch(req);
  }
  // 补上缓存头
  const headers = new Headers(resp.headers);
  const ct = headers.get('content-type') || guessType(key);
  headers.set('content-type', ct);
  if (key.endsWith('.css')) headers.set('cache-control', 'public, max-age=86400');
  else if (key.endsWith('.html')) headers.set('cache-control', 'public, max-age=3600');
  return new Response(resp.body, { status: resp.status, headers });
}

function guessType(key) {
  if (key.endsWith('.html')) return 'text/html; charset=utf-8';
  if (key.endsWith('.css')) return 'text/css; charset=utf-8';
  if (key.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (key.endsWith('.xml')) return 'application/xml; charset=utf-8';
  if (key.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (key.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}
