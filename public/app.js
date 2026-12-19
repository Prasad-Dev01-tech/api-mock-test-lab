const endpointList = document.querySelector('#endpoint-list');
const responseBody = document.querySelector('#response-body');
const responseStatus = document.querySelector('#response-status');
const formError = document.querySelector('#form-error');
const localServer = ['localhost', '127.0.0.1'].includes(window.location.hostname);
let workspaceId = '';
if (!localServer) {
  try {
    workspaceId = localStorage.getItem('api-mock-workspace');
    if (!/^[a-f0-9]{32}$/.test(workspaceId || '')) {
      workspaceId = crypto.randomUUID().replaceAll('-', '');
      localStorage.setItem('api-mock-workspace', workspaceId);
    }
  } catch {
    workspaceId = crypto.randomUUID().replaceAll('-', '');
  }
}
const workspacePrefix = localServer ? '' : '/w/' + workspaceId;
const serviceUrl = (route) => workspacePrefix + route;
if (!localServer) {
  document.querySelector('#run-label').lastChild.textContent = ' Hosted demo · private workspace';
  document.querySelector('#environment-note').textContent = 'HOSTED · SHAREABLE API URLS';
  document.querySelector('#storage-hint').textContent = 'Each browser gets a separate workspace. Share an endpoint URL to let another app call it; do not put private data in mock responses.';
}

async function api(url, options = {}) {
  const response = await fetch(serviceUrl(url), { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (response.status === 204) return null;
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.details?.join(', ') || body.error?.message || 'Request failed');
  return body;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

async function loadMocks() {
  try {
    const result = await api('/api/mocks');
    document.querySelector('#endpoint-count').textContent = result.data.length;
    if (!result.data.length) {
      endpointList.innerHTML = '<div class="empty">No endpoints yet. Create your first mock on the left.</div>';
      return;
    }
    endpointList.innerHTML = result.data.map((item) => `<article class="endpoint-card"><span class="method ${item.method}">${escapeHtml(item.method)}</span><span class="endpoint-path">${escapeHtml(item.path)}</span><span class="status-code">${item.status}</span><div class="card-actions"><button class="small-button test" data-id="${item.id}">Test</button><button class="small-button copy" data-id="${item.id}">Copy URL</button><button class="small-button delete" data-id="${item.id}">Delete</button></div></article>`).join('');
    endpointList.querySelectorAll('.test').forEach((button) => button.addEventListener('click', () => testMock(button.dataset.id, result.data)));
    endpointList.querySelectorAll('.copy').forEach((button) => button.addEventListener('click', async () => {
      const mock = result.data.find((item) => item.id === button.dataset.id);
      if (!mock) return;
      try {
        await navigator.clipboard.writeText(new URL(serviceUrl(mock.path), window.location.href).href);
        button.textContent = 'Copied';
        window.setTimeout(() => { button.textContent = 'Copy URL'; }, 1200);
      } catch {
        formError.textContent = 'Could not copy automatically. Open the endpoint URL from your browser address bar.';
      }
    }));
    endpointList.querySelectorAll('.delete').forEach((button) => button.addEventListener('click', () => deleteMock(button.dataset.id)));
  } catch (error) {
    endpointList.innerHTML = `<div class="empty">Could not load endpoints: ${escapeHtml(error.message)}</div>`;
  }
}

async function testMock(id, mocks) {
  const mock = mocks.find((item) => item.id === id);
  if (!mock) return;
  responseStatus.className = 'response-status';
  responseStatus.textContent = 'SENDING…';
  responseBody.textContent = `${mock.method} ${mock.path}`;
  try {
    const options = { method: mock.method, headers: { 'Content-Type': 'application/json' } };
    if (!['GET', 'HEAD'].includes(mock.method)) options.body = JSON.stringify({ sample: true });
    const response = await fetch(serviceUrl(mock.path), options);
    const body = await response.json();
    responseStatus.className = `response-status ${response.ok ? 'success' : 'fail'}`;
    responseStatus.textContent = `${response.status} ${response.statusText.toUpperCase()}`;
    responseBody.textContent = JSON.stringify(body, null, 2);
  } catch (error) {
    responseStatus.className = 'response-status fail';
    responseStatus.textContent = 'FAILED';
    responseBody.textContent = error.message;
  }
}

async function deleteMock(id) {
  if (!window.confirm('Delete this mock endpoint?')) return;
  try { await api(`/api/mocks/${id}`, { method: 'DELETE' }); await loadMocks(); }
  catch (error) { formError.textContent = error.message; }
}

document.querySelector('#mock-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.textContent = '';
  let body;
  try { body = JSON.parse(document.querySelector('#body').value); }
  catch { formError.textContent = 'Response must be valid JSON.'; return; }

  const payload = {
    method: document.querySelector('#method').value,
    path: document.querySelector('#path').value.trim(),
    status: Number(document.querySelector('#status').value),
    body
  };
  try {
    await api('/api/mocks', { method: 'POST', body: JSON.stringify(payload) });
    await loadMocks();
    document.querySelector('#path').value = '/mock/new-endpoint';
    responseStatus.className = 'response-status success';
    responseStatus.textContent = 'SAVED';
    responseBody.textContent = 'Endpoint saved. Press Test in its row to check the response.';
  } catch (error) { formError.textContent = error.message; }
});

document.querySelector('#refresh').addEventListener('click', loadMocks);
loadMocks();
