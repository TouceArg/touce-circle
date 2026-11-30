export function normalizeUser(user) {
  if (!user || !/^[a-zA-Z0-9._]{1,30}$/.test(user.username || '')) {
    throw new Error('Instagram devolvió una cuenta que no pudimos interpretar.');
  }
  return { username: user.username, name: String(user.full_name || ''), key: user.username.toLowerCase() };
}

export function compareLists(followers, following) {
  const followerKeys = new Set(followers.map(user => user.key));
  const followingKeys = new Set(following.map(user => user.key));
  return {
    followers,
    following,
    nonMutual: following.filter(user => !followerKeys.has(user.key)),
    mutual: following.filter(user => followerKeys.has(user.key)),
    fans: followers.filter(user => !followingKeys.has(user.key))
  };
}

export function validateCounts(result, expected) {
  if (!expected || !Number.isInteger(expected.followers) || !Number.isInteger(expected.following)) {
    return false;
  }
  if (result.followers.length !== expected.followers || result.following.length !== expected.following) {
    throw new Error('Los totales recibidos no coinciden con tu perfil. No mostramos resultados para evitar confusiones. Podés volver a intentar más tarde.');
  }
  return true;
}

export function toCsv(users) {
  const cell = value => '"' + String(value).replace(/"/g, '""') + '"';
  return '\uFEFFUsuario,Perfil\r\n' + users.map(user => [
    '@' + user.username, 'https://www.instagram.com/' + user.username + '/'
  ].map(cell).join(',')).join('\r\n');
}

export function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const aborted = () => {
      clearTimeout(timer);
      reject(new DOMException('Análisis cancelado', 'AbortError'));
    };
    if (signal?.aborted) return reject(new DOMException('Análisis cancelado', 'AbortError'));
    const timer = setTimeout(() => { signal?.removeEventListener('abort', aborted); resolve(); }, ms);
    signal?.addEventListener('abort', aborted, { once: true });
  });
}

export async function instagramJson(path, { fetcher = fetch, signal, assertSession = () => {} } = {}) {
  assertSession();
  const response = await fetcher(path, {
    method: 'GET', credentials: 'same-origin', redirect: 'error', signal,
    headers: { 'X-IG-App-ID': '936619743392459' }
  });
  if (!response.ok) {
    if (response.status === 429) throw new Error('Instagram limitó las consultas. Detuvimos el análisis; esperá antes de volver a intentarlo.');
    if ([401, 403].includes(response.status)) throw new Error('Instagram no permitió la consulta. Revisá tu sesión antes de volver a intentarlo.');
    throw new Error('Instagram respondió con un error (' + response.status + ').');
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('Instagram devolvió una respuesta inesperada. Revisá si te pide iniciar sesión.'); }
  if (data.status !== 'ok' || data.challenge || data.feedback_message) {
    throw new Error('Instagram no habilitó esta consulta. Revisá tu cuenta y volvé a intentarlo más tarde.');
  }
  assertSession();
  return data;
}

export async function readList(id, type, options = {}) {
  if (!/^\d+$/.test(id) || !['followers', 'following'].includes(type)) throw new Error('Consulta inválida.');
  const { signal, onProgress = () => {}, delay = abortableDelay } = options;
  const users = new Map();
  const cursors = new Set();
  let cursor = '';
  do {
    if (cursors.has(cursor) || cursors.size >= 1000) throw new Error('La lista no pudo completarse. El análisis se detuvo sin generar resultados.');
    cursors.add(cursor);
    await delay(1500, signal);
    const data = await instagramJson('/api/v1/friendships/' + id + '/' + type + '/?count=50&max_id=' + encodeURIComponent(cursor), options);
    if (!Array.isArray(data.users) || data.should_limit_list_of_followers) throw new Error('Instagram entregó una lista incompleta. No se generaron resultados.');
    const previousSize = users.size;
    for (const raw of data.users) {
      const user = normalizeUser(raw);
      users.set(user.key, user);
    }
    onProgress(type, users.size);
    if (data.next_max_id != null && !['string', 'number'].includes(typeof data.next_max_id)) throw new Error('Instagram cambió el formato de sus listas.');
    cursor = String(data.next_max_id ?? '');
    if ((data.has_more || data.more_available) && !cursor) throw new Error('Instagram no entregó todas las páginas de la lista.');
    if (cursor && users.size === previousSize) throw new Error('Instagram dejó de entregar cuentas nuevas. El análisis se detuvo.');
  } while (cursor);
  return [...users.values()].sort((a, b) => a.key.localeCompare(b.key));
}
