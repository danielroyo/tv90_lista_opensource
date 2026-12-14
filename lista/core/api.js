export async function apiJson(url, method = 'GET', bodyObj) {
  const opts = { method, cache: 'no-store', headers: {} };
  if (bodyObj !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(bodyObj);
  }
  const r = await fetch(url, opts);
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  if (!r.ok || (j && j.ok === false)) {
    throw new Error((j && (j.erro || j.error)) || `Erro HTTP ${r.status}`);
  }
  return j;
}

export const apiGet = (url) => apiJson(url, 'GET');
export const apiPost = (url, body) => apiJson(url, 'POST', body);
export const apiPatch = (url, body) => apiJson(url, 'PATCH', body);
export const apiDelete = (url, body) => apiJson(url, 'DELETE', body);
