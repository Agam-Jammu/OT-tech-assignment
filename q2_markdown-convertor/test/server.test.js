import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../src/server.js';

const ARTICLE_URL = 'https://my.opentext.com/support/article/2341059';
const CONVERT_URL = `/convert?url=${encodeURIComponent(ARTICLE_URL)}`;

function createApp(t) {
    const app = buildServer();
    t.after(() => app.close());
    return app;
}

function assertJsonError(response, status, message) {
    assert.equal(response.statusCode, status);
    assert.match(response.headers['content-type'], /^application\/json\b/);
    assert.deepEqual(response.json(), { error: message });
}

test('GET /convert returns converted Markdown', async (t) => {
    const app = createApp(t);
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
        ok: true,
        json: async () => ({
            success: true,
            response: {
                Id: '2341059',
                Title: 'Example article',
                Content: '<h2>Summary</h2><p>Hello <strong>world</strong>.</p>',
            },
        }),
    }));

    const response = await app.inject({ method: 'GET', url: CONVERT_URL });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['content-type'], 'text/markdown; charset=utf-8');
    assert.equal(response.body, [
        '# Example article',
        `Source: ${ARTICLE_URL}`,
        '## Summary',
        'Hello **world**.',
    ].join('\n\n') + '\n');
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(
        fetchMock.mock.calls[0].arguments[0],
        'https://my.opentext.com/api/web/support/article/2341059',
    );
});

for (const [name, url] of [
    ['missing URL', '/convert'],
    ['empty URL', '/convert?url='],
    ['repeated URL', `${CONVERT_URL}&url=${encodeURIComponent(ARTICLE_URL)}`],
]) {
    test(`GET /convert rejects ${name} without fetching`, async (t) => {
        const app = createApp(t);
        const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
            throw new Error('fetch should not run');
        });

        const response = await app.inject({ method: 'GET', url });

        assertJsonError(response, 400, 'A url query parameter is required');
        assert.equal(fetchMock.mock.callCount(), 0);
    });
}

for (const url of ['not a URL', 'https://example.com/support/article/2341059']) {
    test(`GET /convert rejects invalid input: ${url}`, async (t) => {
        const app = createApp(t);
        const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
            throw new Error('fetch should not run');
        });

        const response = await app.inject({
            method: 'GET',
            url: `/convert?url=${encodeURIComponent(url)}`,
        });

        assert.equal(response.statusCode, 400);
        assert.match(response.headers['content-type'], /^application\/json\b/);
        assert.match(response.json().error, /^Expected a /);
        assert.deepEqual(Object.keys(response.json()), ['error']);
        assert.equal(fetchMock.mock.callCount(), 0);
    });
}

test('GET /convert maps an upstream 404 to article not found', async (t) => {
    const app = createApp(t);
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 404 }));

    const response = await app.inject({ method: 'GET', url: CONVERT_URL });

    assertJsonError(response, 404, 'Article not found');
});

for (const [name, fetchResponse] of [
    ['upstream HTTP 500', async () => ({ ok: false, status: 500 })],
    ['network failure', async () => { throw new Error('private upstream details'); }],
    ['timeout', async () => { throw new DOMException('private timeout details', 'TimeoutError'); }],
    ['invalid JSON', async () => ({
        ok: true,
        json: async () => { throw new SyntaxError('private JSON details'); },
    })],
    ['unsuccessful article response', async () => ({
        ok: true,
        json: async () => ({ success: false, response: null }),
    })],
]) {
    test(`GET /convert returns a generic 502 for ${name}`, async (t) => {
        const app = createApp(t);
        t.mock.method(globalThis, 'fetch', fetchResponse);

        const response = await app.inject({ method: 'GET', url: CONVERT_URL });

        assertJsonError(response, 502, 'OpenText article unavailable');
    });
}
