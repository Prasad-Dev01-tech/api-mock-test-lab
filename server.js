const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PORT = Number(process.env.PORT) || 3001;
const PUBLIC_DIR = path.join(__dirname, 'public');
const dataFile = () => process.env.MOCKS_FILE || path.join(__dirname, 'data', 'mocks.json');
const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

async function readMocks() {
  try {
    const parsed = JSON.parse(await fs.readFile(dataFile(), 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function writeMocks(mocks) {
  const file = dataFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(mocks, null, 2)}\n`, 'utf8');
  await fs.rename(temp, file);
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function sendError(response, status, message, details) {
  sendJson(response, status, { error: { message, ...(details ? { details } : {}) } });
}

async function readBody(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 20_000) throw Object.assign(new Error('Request body is too large'), { status: 413 });
  }
  try { return raw ? JSON.parse(raw) : {}; }
  catch { throw Object.assign(new Error('Request body must be valid JSON'), { status: 400 }); }
}

function validateMock(input) {
  const details = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { details: ['Mock details must be a JSON object'] };
  const method = typeof input.method === 'string' ? input.method.toUpperCase() : '';
  const routePath = typeof input.path === 'string' ? input.path.trim() : '';
  const status = Number(input.status);
  if (!allowedMethods.has(method)) details.push('Method must be GET, POST, PUT, PATCH, or DELETE');
  if (!/^\/mock\/[A-Za-z0-9/_-]+$/.test(routePath)) details.push('Path must start with /mock/ and use letters, numbers, slashes, underscores, or hyphens');
  if (!Number.isInteger(status) || status < 100 || status > 599) details.push('Status must be an HTTP status number from 100 to 599');
  if (!Object.hasOwn(input, 'body')) details.push('Provide a JSON response body');
  return details.length ? { details } : { mock: { method, path: routePath, status, body: input.body } };
}

async function serveStatic(response, pathname) {
  let relative;
  try { relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1)); }
  catch { sendError(response, 400, 'Invalid page path'); return; }
  const file = path.resolve(PUBLIC_DIR, relative);
  if (!file.startsWith(`${PUBLIC_DIR}${path.sep}`) && file !== path.join(PUBLIC_DIR, 'index.html')) {
    sendError(response, 403, 'Access denied');
    return;
  }
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
  try {
    const contents = await fs.readFile(file);
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    response.end(contents);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') sendError(response, 404, 'Page not found');
    else throw error;
  }
}

async function handle(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname === '/api/mocks' && request.method === 'GET') return sendJson(response, 200, { data: await readMocks() });

  if (pathname === '/api/mocks' && request.method === 'POST') {
    const { mock, details } = validateMock(await readBody(request));
    if (details) return sendError(response, 400, 'Please check the mock details', details);
    const mocks = await readMocks();
    if (mocks.some((item) => item.method === mock.method && item.path === mock.path)) return sendError(response, 409, 'A mock with this method and path already exists');
    const created = { ...mock, id: randomUUID() };
    await writeMocks([...mocks, created]);
    return sendJson(response, 201, { data: created });
  }

  const deleteMatch = pathname.match(/^\/api\/mocks\/([^/]+)$/);
  if (deleteMatch && request.method === 'DELETE') {
    const mocks = await readMocks();
    const remaining = mocks.filter((mock) => mock.id !== deleteMatch[1]);
    if (remaining.length === mocks.length) return sendError(response, 404, 'Mock endpoint not found');
    await writeMocks(remaining);
    response.writeHead(204);
    return response.end();
  }

  if (pathname.startsWith('/mock/')) {
    const mock = (await readMocks()).find((item) => item.method === request.method && item.path === pathname);
    if (!mock) return sendError(response, 404, `No ${request.method} mock is set up for ${pathname}`);
    return sendJson(response, mock.status, mock.body);
  }

  if (pathname.startsWith('/api/')) return sendError(response, 404, `Route not found: ${request.method} ${pathname}`);
  if (request.method === 'GET') return serveStatic(response, pathname);
  sendError(response, 405, 'Method not allowed');
}

function createServer() {
  return http.createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error(error);
      sendError(response, error.status || 500, error.status ? error.message : 'Something went wrong');
    });
  });
}

if (require.main === module) createServer().listen(PORT, () => console.log(`API Mock Lab ready at http://localhost:${PORT}`));

module.exports = { createServer };
