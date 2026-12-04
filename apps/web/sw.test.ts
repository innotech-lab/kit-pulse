import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function worker() {
  const listeners: Record<string, (event: any) => void> = {};
  const stored = new Map<string, Response>();
  let offline = false;
  let calls = 0;
  let html = 'version réseau';
  const cache = {
    match: async (key: string | Request) => stored.get(typeof key === 'string' ? key : key.url),
    put: async (key: string | Request, value: Response) => { stored.set(typeof key === 'string' ? key : key.url, value); },
  };
  const self = { location: { origin: 'https://pulse.test' }, addEventListener: (name: string, cb: (event: any) => void) => { listeners[name] = cb; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const fetch = async (request: string | Request) => {
    calls++;
    if (offline) throw new Error('offline');
    return new Response(typeof request === 'string' || request.mode === 'navigate' ? html : 'fichier', { headers: { 'content-type': typeof request === 'string' || request.mode === 'navigate' ? 'text/html' : 'application/javascript' } });
  };
  runInNewContext(readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8'), { self, caches, fetch, URL, Response });
  return { listeners, stored, setOffline: (value: boolean) => { offline = value; }, setHtml: (value: string) => { html = value; }, calls: () => calls };
}

test('le service worker ne prend jamais en charge les requêtes API', () => {
  const w = worker();
  for (const path of ['/api', '/api/tasks/me', '/api/presence/web-punch']) {
    let intercepted = false;
    w.listeners.fetch!({ request: { url: `https://pulse.test${path}`, method: 'GET', mode: 'navigate' }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false, path);
  }
});

test('les navigations privilégient le réseau et reviennent au HTML mémorisé hors ligne', async () => {
  const w = worker();
  const request = { url: 'https://pulse.test/', method: 'GET', mode: 'navigate' };
  async function navigate() { let result: Promise<Response> | undefined; w.listeners.fetch!({ request, respondWith: (p: Promise<Response>) => { result = p; } }); return result!; }
  assert.equal(await (await navigate()).text(), 'version réseau');
  w.setHtml('nouvelle version');
  assert.equal(await (await navigate()).text(), 'nouvelle version');
  w.setOffline(true);
  assert.equal(await (await navigate()).text(), 'nouvelle version');
});

test('les ressources hachées sont servies depuis le cache après leur premier chargement', async () => {
  const w = worker();
  const request = { url: 'https://pulse.test/assets/index-abc123.js', method: 'GET', mode: 'cors' };
  async function load() { let result: Promise<Response> | undefined; w.listeners.fetch!({ request, respondWith: (p: Promise<Response>) => { result = p; } }); return result!; }
  assert.equal(await (await load()).text(), 'fichier');
  w.setOffline(true);
  assert.equal(await (await load()).text(), 'fichier');
  assert.equal(w.calls(), 1);
});
