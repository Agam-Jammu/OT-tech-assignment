import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchArticle } from '../src/fetch_article.js';

const ARTICLE_URL = 'https://my.opentext.com/support/article/2341059';
const API_URL = 'https://my.opentext.com/api/web/support/article/2341059';

test('fetches article data from the API URL', async (t) => {
    const article = { Id: '2341059', Title: 'Example', Content: '<p>Hello</p>' };
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
        ok: true,
        json: async () => ({ success: true, response: article }),
    }));

    assert.deepEqual(await fetchArticle(ARTICLE_URL), article);
    assert.equal(fetchMock.mock.calls[0].arguments[0], API_URL);
    assert.ok(fetchMock.mock.calls[0].arguments[1].signal instanceof AbortSignal);
});

test('rejects malformed and non-OpenText article URLs before fetching', async (t) => {
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
        throw new Error('fetch should not run');
    });

    for (const url of [
        'not a URL',
        'https://example.com/support/article/2341059',
        'https://my.opentext.com/support/article/not-a-number',
        'https://my.opentext.com.evil.test/support/article/2341059',
    ]) {
        await assert.rejects(fetchArticle(url), TypeError);
    }

    assert.equal(fetchMock.mock.callCount(), 0);
});

test('reports an upstream HTTP error', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 404 }));

    await assert.rejects(fetchArticle(ARTICLE_URL), /HTTP 404/);
});

test('reports an unsuccessful article response', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => ({
        ok: true,
        json: async () => ({ success: false, response: null }),
    }));

    await assert.rejects(fetchArticle(ARTICLE_URL), /did not return article 2341059/);
});
