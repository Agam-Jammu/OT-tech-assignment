const ORIGIN = 'https://ot-markdown-api.blackglacier-b1ad8522.canadaeast.azurecontainerapps.io';

function errorResponse(status, message) {
    return Response.json({ error: message }, {
        status,
        headers: { 'Cache-Control': 'no-store', 'X-Cache': 'BYPASS' },
    });
}

export default {
    async fetch(request, _env, ctx) {
        const url = new URL(request.url);
        if (url.pathname !== '/convert') {
            return errorResponse(404, 'Use GET /convert?url=<OpenText article URL>');
        }
        if (request.method !== 'GET') {
            const response = errorResponse(405, 'Only GET is supported');
            response.headers.set('Allow', 'GET');
            return response;
        }

        const inputs = url.searchParams.getAll('url');
        let article;
        try {
            article = new URL(inputs[0]);
        } catch {
            return errorResponse(400, 'A valid OpenText article URL is required');
        }
        const match = article.pathname.match(/^\/support\/article\/(\d+)\/?$/);
        if (inputs.length !== 1 || article.origin !== 'https://my.opentext.com' || !match) {
            return errorResponse(400, 'A single OpenText article URL is required');
        }

        // Equivalent article URLs share one cache entry; unrelated parameters are ignored.
        const query = new URLSearchParams({
            url: `https://my.opentext.com/support/article/${match[1]}`,
        });

        const key = new Request(`${url.origin}/convert?${query}`);
        const cache = caches.default;
        const cached = await cache.match(key);
        if (cached) {
            const response = new Response(cached.body, cached);
            response.headers.set('X-Cache', 'HIT');
            return response;
        }

        let upstream;
        try {
            upstream = await fetch(`${ORIGIN}/convert?${query}`, {
                redirect: 'manual',
                signal: AbortSignal.timeout(60_000),
            });
        } catch {
            return errorResponse(502, 'Conversion service unavailable');
        }
        if (upstream.status >= 300 && upstream.status < 400) {
            return errorResponse(502, 'Conversion service unavailable');
        }

        const response = new Response(upstream.body, {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('Content-Type') || 'text/plain',
                'Cache-Control': 'no-store',
                'X-Cache': 'BYPASS',
            },
        });
        if (upstream.status === 200
            && /^text\/markdown\b/i.test(response.headers.get('Content-Type'))) {
            response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=3600');
            response.headers.set('X-Cache', 'MISS');
            ctx.waitUntil(cache.put(key, response.clone()).catch((error) => {
                console.error('Could not cache Markdown response', error);
            }));
        }
        return response;
    },
};
