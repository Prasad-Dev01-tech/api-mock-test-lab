const { test } = require('node:test');
const assert = require('node:assert/strict');
const worker = require('../src/worker.mjs').default;

class MemoryKV {
  constructor() { this.values = new Map(); }
  async get(key, type) {
    const value = this.values.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.values.set(key, value); }
}

function environment() {
  return { MOCKS: new MemoryKV(), ASSETS: { fetch: async () => new Response('demo app') } };
}

const workspaceA = 'a'.repeat(32);
const workspaceB = 'b'.repeat(32);
const base = (workspace) => 'https://demo.example/w/' + workspace;

test('hosted worker serves isolated mock workspaces and valid JSON endpoints', async () => {
  const env = environment();
  const defaults = await worker.fetch(new Request(base(workspaceA) + '/api/mocks'), env);
  assert.equal(defaults.status, 200);
  assert.equal((await defaults.json()).data.length, 2);

  const create = await worker.fetch(new Request(base(workspaceA) + '/api/mocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', path: '/mock/hello', status: 200, body: { message: 'hello' } })
  }), env);
  assert.equal(create.status, 201);
  const created = (await create.json()).data;

  const endpoint = await worker.fetch(new Request(base(workspaceA) + '/mock/hello'), env);
  assert.equal(endpoint.status, 200);
  assert.equal(endpoint.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(await endpoint.json(), { message: 'hello' });

  const otherWorkspace = await worker.fetch(new Request(base(workspaceB) + '/api/mocks'), env);
  assert.equal((await otherWorkspace.json()).data.some((item) => item.path === '/mock/hello'), false);

  const remove = await worker.fetch(new Request(base(workspaceA) + '/api/mocks/' + created.id, { method: 'DELETE' }), env);
  assert.equal(remove.status, 204);
});

test('hosted worker rejects invalid mock definitions and workspace identifiers', async () => {
  const env = environment();
  const invalidWorkspace = await worker.fetch(new Request('https://demo.example/w/nope/api/mocks'), env);
  assert.equal(invalidWorkspace.status, 400);

  const invalidMock = await worker.fetch(new Request(base(workspaceA) + '/api/mocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'TRACE', path: '/not-mock', status: 900 })
  }), env);
  assert.equal(invalidMock.status, 400);
});
