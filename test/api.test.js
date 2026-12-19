const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server;
let baseUrl;
let temporaryDirectory;

before(async () => {
  temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'api-mock-lab-'));
  process.env.MOCKS_FILE = path.join(temporaryDirectory, 'mocks.json');
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
  delete process.env.MOCKS_FILE;
});

test('create and call a mock, validate input, and delete it', async () => {
  const createdResponse = await fetch(`${baseUrl}/api/mocks`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', path: '/mock/greeting', status: 200, body: { message: 'hello' } })
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).data;

  const response = await fetch(`${baseUrl}/mock/greeting`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'hello' });

  const invalid = await fetch(`${baseUrl}/api/mocks`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'TRACE', path: '/outside', status: 999 })
  });
  assert.equal(invalid.status, 400);

  assert.equal((await fetch(`${baseUrl}/api/mocks/${created.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await fetch(`${baseUrl}/mock/greeting`)).status, 404);
});
