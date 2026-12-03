/* 星际侵略 PWA Service Worker
 * - 安装时抓取 index.html，并把其中引用的打包资源（js/css）一起缓存，
 *   首次加载后即可离线启动，不依赖构建期生成的文件清单
 * - 导航请求网络优先，离线时回退到缓存的 index.html
 * - 同源静态资源缓存优先
 * - 使用 registration.scope 拼绝对地址，兼容 GitHub Pages 子路径部署
 */
const CACHE = 'star-invasion-v2'
const scope = self.registration.scope
const INDEX_URL = new URL('index.html', scope).href
const PRECACHE = [
  scope,
  INDEX_URL,
  new URL('manifest.webmanifest', scope).href,
  new URL('favicon.svg', scope).href,
  new URL('favicon.ico', scope).href,
  new URL('apple-touch-icon.png', scope).href,
  new URL('icons/icon-192.png', scope).href,
  new URL('icons/icon-512.png', scope).href,
  new URL('icons/maskable-512.png', scope).href,
]

async function precache() {
  const cache = await caches.open(CACHE)
  const response = await fetch(INDEX_URL, { cache: 'reload' })
  const html = await response.clone().text()
  const urls = new Set(PRECACHE)

  const pattern = /(?:src|href)="([^"]+)"/g
  let match
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1]
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) continue
    try {
      const url = new URL(raw, INDEX_URL)
      if (url.origin === self.location.origin) urls.add(url.href)
    } catch {
      /* 跳过非法 URL */
    }
  }

  await cache.addAll([...urls])
  await cache.put(INDEX_URL, response)
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('star-invasion-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(INDEX_URL, copy))
          return response
        })
        .catch(() => caches.match(INDEX_URL).then((hit) => hit || caches.match(scope))),
    )
    return
  }

  event.respondWith(
    // 用 URL 字符串匹配，绕开 Vary（打包资源带 crossorigin 时会带上 Origin）
    caches.match(new URL(request.url).href).then((hit) => {
      if (hit) return hit
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
    }),
  )
})
