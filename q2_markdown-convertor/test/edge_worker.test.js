import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/edge_worker.js';

function setup(t) {
    const entries = new Map();
    const pending = [];
    const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
    t.after(() => {
        if (original) {
            Object.defineProperty(globalThis, 'caches', original);
        } else {
            delete globalThis.caches;
        }
    });
    globalThis.caches = { default: {
        match: async (key) => entries.get(key.url)?.clone(),
        put: async (key, response) => { entries.set(key.url, response); },
    } };
    const call = (url, method = 'GET') => worker.fetch(new Request(url, { method }), {}, {
        waitUntil: (promise) => pending.push(promise),
    });
    const convert = (id) => 'https://example.workers.dev/convert?url='
        + encodeURIComponent(`https://my.opentext.com/support/article/${id}`);
    return { entries, pending, call, convert };
}

test('edge caches Markdown, separates articles, and normalizes equivalent URLs', async (t) => {
    const { call, convert, pending, entries } = setup(t);
    const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(options.redirect, 'manual');
        assert.equal(new URL(url).hostname,
            'ot-markdown-api.blackglacier-b1ad8522.canadaeast.azurecontainerapps.io');
        const id = new URL(new URL(url).searchParams.get('url')).pathname.split('/').at(-1);
        return new Response(`# Article ${id}`, { headers: { 'Content-Type': 'text/markdown' } });
    });
    const first = await call(convert('123'));
    assert.equal(first.headers.get('X-Cache'), 'MISS');
    assert.match(first.headers.get('Cache-Control'), /s-maxage=3600/);
    await Promise.all(pending);
    const hit = await call(convert('123') + '%2F%3Ftracking%3Dyes&ignored=true');
    assert.equal(hit.headers.get('X-Cache'), 'HIT');
    assert.equal(await hit.text(), '# Article 123');
    const other = await call(convert('456'));
    assert.equal(await other.text(), '# Article 456');
    await Promise.all(pending);
    assert.equal(entries.size, 2);
    assert.equal(upstream.mock.callCount(), 2);
});

test('edge rejects invalid routes, methods, and URLs without fetching', async (t) => {
    const { call, convert } = setup(t);
    const upstream = t.mock.method(globalThis, 'fetch', async () => {
        throw new Error('Should not fetch');
    });
    for (const [url, method, status] of [
        ['https://example.workers.dev/', 'GET', 404],
        [convert('123'), 'POST', 405],
        ['https://example.workers.dev/convert', 'GET', 400],
        ['https://example.workers.dev/convert?url=https://evil.example/', 'GET', 400],
        [convert('123') + '&url=duplicate', 'GET', 400],
    ]) {
        const response = await call(url, method);
        assert.equal(response.status, status);
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
    }
    assert.equal(upstream.mock.callCount(), 0);
});

test('edge never caches upstream errors or non-Markdown responses', async (t) => {
    const { call, convert, entries, pending } = setup(t);
    for (const [status, contentType] of [[404, 'application/json'], [502, 'text/plain'],
        [200, 'text/html']]) {
        t.mock.method(globalThis, 'fetch', async () => new Response('Upstream body', {
            status, headers: { 'Content-Type': contentType },
        }));
        const response = await call(convert('123'));
        assert.equal(response.status, status);
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
        assert.equal(response.headers.get('X-Cache'), 'BYPASS');
    }
    assert.equal(entries.size, 0);
    assert.equal(pending.length, 0);
});

test('edge reports network failures without exposing details', async (t) => {
    const { call, convert } = setup(t);
    t.mock.method(globalThis, 'fetch', async () => { throw new Error('Private details'); });
    const response = await call(convert('123'));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Conversion service unavailable' });
});

test('edge rejects upstream redirects without caching or forwarding their location', async (t) => {
    const { call, convert, entries } = setup(t);
    t.mock.method(globalThis, 'fetch', async () => new Response(null, {
        status: 302, headers: { Location: 'https://example.com/' },
    }));
    const response = await call(convert('123'));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Location'), null);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(entries.size, 0);
});
