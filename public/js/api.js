export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(method, url, body, { timeout = 330000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`/api${url}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const build = res.headers.get('X-App-Build');
    if (build && window.APP_BUILD && build !== window.APP_BUILD) window.dispatchEvent(new CustomEvent('newbuild', { detail: build }));
    let data = null;
    try { data = await res.json(); } catch { /* không phải JSON */ }
    if (!res.ok) {
      if (res.status === 401) window.dispatchEvent(new Event('unauthorized'));
      throw new ApiError(data?.error || `Lỗi ${res.status}`, res.status, data?.code);
    }
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e.name === 'AbortError') throw new ApiError('Máy chủ phản hồi quá lâu, hãy thử lại', 0, 'timeout');
    throw new ApiError(navigator.onLine ? 'Không kết nối được máy chủ' : 'Bạn đang ngoại tuyến', 0, 'network');
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: (u, o) => call('GET', u, null, o),
  post: (u, b, o) => call('POST', u, b || {}, o),
  patch: (u, b, o) => call('PATCH', u, b || {}, o),
  del: (u, b, o) => call('DELETE', u, b || {}, o),
};
