import { pathToFileURL } from 'node:url';
import Fastify from 'fastify';
import {
    ArticleFetchError,
    InvalidArticleUrlError,
    fetchArticle,
} from './fetch_article.js';
import { convertArticleToMarkdown } from './convert_to_markdown.js';

export function buildServer() {
    const app = Fastify({ logger: true });

    app.get('/convert', async (request, reply) => {
        const { url } = request.query;
        if (typeof url !== 'string' || !url) {
            return reply.code(400).send({ error: 'A url query parameter is required' });
        }

        try {
            const article = await fetchArticle(url);
            const markdown = convertArticleToMarkdown(article);
            return reply.type('text/markdown; charset=utf-8').send(markdown);
        } catch (error) {
            if (error instanceof InvalidArticleUrlError) {
                return reply.code(400).send({ error: error.message });
            }

            if (error instanceof ArticleFetchError && error.status === 404) {
                return reply.code(404).send({ error: 'Article not found' });
            }

            request.log.error({ error }, 'Could not convert OpenText article');
            return reply.code(502).send({ error: 'OpenText article unavailable' });
        }
    });

    return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const app = buildServer();
    const port = Number(process.env.PORT || 3000);
    app.listen({ port, host: '0.0.0.0' }).catch((error) => {
        app.log.error(error);
        process.exitCode = 1;
    });
}
