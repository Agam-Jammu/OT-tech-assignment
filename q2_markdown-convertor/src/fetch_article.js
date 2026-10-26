const ARTICLE_ORIGIN = 'https://my.opentext.com';

export async function fetchArticle(articleUrl) {
    let url;

    try {
        url = new URL(articleUrl);
    } catch {
        throw new TypeError('Expected a valid OpenText article URL');
    }

    const match = url.pathname.match(/^\/support\/article\/(\d+)\/?$/);
    if (url.origin !== ARTICLE_ORIGIN || !match) {
        throw new TypeError('Expected a my.opentext.com/support/article/{id} URL');
    }

    const response = await fetch(
        `${ARTICLE_ORIGIN}/api/web/support/article/${match[1]}`,
        { signal: AbortSignal.timeout(10_000) },
    );

    if (!response.ok) {
        throw new Error(`OpenText article request failed: HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!data.success || !data.response) {
        throw new Error(`OpenText did not return article ${match[1]}`);
    }

    return data.response;
}
