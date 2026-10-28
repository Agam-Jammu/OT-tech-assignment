const ARTICLE_ORIGIN = 'https://my.opentext.com';

export class InvalidArticleUrlError extends TypeError {
    constructor(message) {
        super(message);
        this.name = 'InvalidArticleUrlError';
    }
}

export class ArticleFetchError extends Error {
    constructor(message, status) {
        super(message);
        this.name = 'ArticleFetchError';
        this.status = status;
    }
}

export async function fetchArticle(articleUrl) {
    let url;

    try {
        url = new URL(articleUrl);
    } catch {
        throw new InvalidArticleUrlError('Expected a valid OpenText article URL');
    }

    const match = url.pathname.match(/^\/support\/article\/(\d+)\/?$/);
    if (url.origin !== ARTICLE_ORIGIN || !match) {
        throw new InvalidArticleUrlError('Expected a my.opentext.com/support/article/{id} URL');
    }

    const response = await fetch(
        `${ARTICLE_ORIGIN}/api/web/support/article/${match[1]}`,
        { signal: AbortSignal.timeout(10_000) },
    );

    if (!response.ok) {
        throw new ArticleFetchError(
            `OpenText article request failed: HTTP ${response.status}`,
            response.status,
        );
    }

    const data = await response.json();
    if (!data.success || !data.response) {
        throw new ArticleFetchError(`OpenText did not return article ${match[1]}`);
    }

    return data.response;
}
