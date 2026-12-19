const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const defaultMocks = [
  {
    id: 'demo-products',
    method: 'GET',
    path: '/mock/products',
    status: 200,
    body: [{ id: 'p-101', name: 'Demo Notebook', price: 8.5, stock: 24 }]
  },
  {
    id: 'demo-orders',
    method: 'POST',
    path: '/mock/orders',
    status: 201,
    body: { id: 'order-demo-1', status: 'created', message: 'Mock order accepted' }
  }
];

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }
  });
}

function error(message, status = 400, details, extraHeaders = {}) {
  return json({ error: { message, ...(details ? { details } : {}) } }, status, extraHeaders);
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}

function validWorkspace(value) {
  return /^[a-f0-9]{32}$/.test(value);
}

function validateMock(input) {
  const details = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { details: ['Mock details must be a JSON object'] };
  }
  const method = typeof input.method === 'string' ? input.method.toUpperCase() : '';
  const routePath = typeof input.path === 'string' ? input.path.trim() : '';
  const status = Number(input.status);
  if (!allowedMethods.has(method)) details.push('Method must be GET, POST, PUT, PATCH, or DELETE');
  if (!/^\/mock\/[A-Za-z0-9/_-]+$/.test(routePath)) {
    details.push('Path must start with /mock/ and use letters, numbers, slashes, underscores, or hyphens');
  }
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    details.push('Status must be an HTTP status number from 100 to 599');
  }
  if (!Object.hasOwn(input, 'body')) details.push('Provide a JSON response body');
  let serializedBody = '';
  try { serializedBody = JSON.stringify(input.body); }
  catch { details.push('Response body must be serializable JSON'); }
  if (typeof serializedBody !== 'string') details.push('Response body must be serializable JSON');
  else if (serializedBody.length > 8_000) details.push('Response body must be smaller than 8 KB');
  return details.length
    ? { details }
    : { mock: { method, path: routePath, status, body: input.body } };
}

async function readMocks(env, workspace) {
  const saved = await env.MOCKS.get('workspace:' + workspace, 'json');
  return Array.isArray(saved) ? saved : defaultMocks;
}

async function readRequestJson(request) {
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 12_000) throw new Error('Request body is too large (maximum 12 KB).');
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error('Request body must be valid JSON.'); }
}

async function handleWorkspace(request, env, workspace, route) {
  const endpoint = '/api/mocks';
  if (route === endpoint && request.method === 'GET') {
    return json({ data: await readMocks(env, workspace) });
  }

  if (route === endpoint && request.method === 'POST') {
    let input;
    try { input = await readRequestJson(request); }
    catch (cause) { return error(cause.message); }
    const { mock, details } = validateMock(input);
    if (details) return error('Please check the mock details', 400, details);
    const mocks = await readMocks(env, workspace);
    if (mocks.length >= 20) return error('This workspace is limited to 20 mock endpoints.', 409);
    if (mocks.some((item) => item.method === mock.method && item.path === mock.path)) {
      return error('A mock with this method and path already exists.', 409);
    }
    const created = { ...mock, id: crypto.randomUUID() };
    await env.MOCKS.put('workspace:' + workspace, JSON.stringify([...mocks, created]));
    return json({ data: created }, 201);
  }

  const deleteMatch = route.match(/^\/api\/mocks\/([^/]+)$/);
  if (deleteMatch && request.method === 'DELETE') {
    const mocks = await readMocks(env, workspace);
    const remaining = mocks.filter((mock) => mock.id !== deleteMatch[1]);
    if (remaining.length === mocks.length) return error('Mock endpoint not found.', 404);
    await env.MOCKS.put('workspace:' + workspace, JSON.stringify(remaining));
    return new Response(null, { status: 204 });
  }

  if (route.startsWith('/mock/')) {
    const mocks = await readMocks(env, workspace);
    const mock = mocks.find((item) => item.method === request.method && item.path === route);
    if (!mock) return error('No ' + request.method + ' mock is set up for ' + route, 404, undefined, corsHeaders());
    return json(mock.body, mock.status, corsHeaders());
  }

  return error('Route not found: ' + request.method + ' ' + route, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/w\/([a-f0-9]{32})(\/.*)$/);
    if (match) {
      const [, workspace, route] = match;
      if (!validWorkspace(workspace)) return error('Invalid workspace ID.', 400);
      if (route.startsWith('/mock/') && request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(request.method)) {
        return error('Method not allowed.', 405);
      }
      try {
        return await handleWorkspace(request, env, workspace, route);
      } catch {
        return error('The mock service is temporarily unavailable.', 503);
      }
    }

    if (url.pathname.startsWith('/w/')) return error('Invalid workspace ID.', 400);
    if (request.method === 'GET') return env.ASSETS.fetch(request);
    return error('Route not found.', 404);
  }
};
