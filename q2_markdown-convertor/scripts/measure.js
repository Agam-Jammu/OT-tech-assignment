import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ENDPOINT = 'https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert';
const ARTICLE_IDS = ['1986936', '2341059', '2310451'];
const REQUESTS_PER_ARTICLE = 10;
const DELAY_MS = 1_000;
const TIMEOUT_MS = 90_000;

const results = [];
const failures = [];
const firstHashByArticle = new Map();

function check(condition, message, result) {
    if (!condition) {
        failures.push({ request: result.request, label: result.label, message });
    }
}

async function measure(label, url) {
    if (results.length > 0) {
        await sleep(DELAY_MS);
    }

    const started = performance.now();
    const result = {
        request: results.length + 1,
        label,
        timestamp: new Date().toISOString(),
    };

    try {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(TIMEOUT_MS),
            redirect: 'manual',
        });
        const body = await response.text();

        Object.assign(result, {
            durationMs: performance.now() - started,
            status: response.status,
            cache: response.headers.get('x-cache'),
            cacheControl: response.headers.get('cache-control'),
            contentType: response.headers.get('content-type'),
            bytes: Buffer.byteLength(body),
            bodyHash: createHash('sha256').update(body).digest('hex'),
            cloudflareRay: response.headers.get('cf-ray'),
        });

        results.push(result);
        console.log(`${label}: ${result.status} ${result.cache} `
            + `${result.durationMs.toFixed(0)}ms`);
        return { result, body };
    } catch (error) {
        Object.assign(result, {
            durationMs: performance.now() - started,
            error: error.message,
        });
        results.push(result);
        check(false, `Request failed: ${error.message}`, result);
        console.error(`${label}: ${error.message}`);
        return { result, body: '' };
    }
}

function conversionUrl(articleUrl) {
    const url = new URL(ENDPOINT);
    url.searchParams.set('url', articleUrl);
    return url;
}

for (const id of ARTICLE_IDS) {
    const articleUrl = `https://my.opentext.com/support/article/${id}`;

    for (let attempt = 1; attempt <= REQUESTS_PER_ARTICLE; attempt++) {
        const { result, body } = await measure(
            `article ${id}, attempt ${attempt}`,
            conversionUrl(articleUrl),
        );
        result.articleId = id;

        if (result.error) {
            continue;
        }

        check(result.status === 200, 'Expected HTTP 200', result);
        check(/^text\/markdown\b/i.test(result.contentType ?? ''),
            'Expected Markdown content type', result);
        check(/^# .+/m.test(body), 'Expected an article title', result);
        check(body.includes(`Source: ${articleUrl}`), 'Expected the matching source URL', result);
        check(['HIT', 'MISS'].includes(result.cache), 'Expected HIT or MISS cache header', result);

        if (result.status === 200) {
            const previousHash = firstHashByArticle.get(id);
            if (previousHash) {
                check(previousHash === result.bodyHash,
                    'Article body changed during measurement', result);
            } else {
                firstHashByArticle.set(id, result.bodyHash);
            }
        }
    }
}

const invalidInputs = [
    ['missing URL', new URL(ENDPOINT)],
    ['malformed URL', conversionUrl('not-a-url')],
    ['other domain', conversionUrl('https://example.com/article/123')],
];

for (const [label, url] of invalidInputs) {
    for (let attempt = 1; attempt <= 2; attempt++) {
        const { result } = await measure(`${label}, attempt ${attempt}`, url);
        if (result.error) {
            continue;
        }
        check(result.status === 400, 'Expected HTTP 400', result);
        check(result.cache === 'BYPASS', 'Expected cache bypass', result);
        check(result.cacheControl === 'no-store', 'Expected no-store', result);
    }
}

function median(values) {
    if (values.length === 0) {
        return null;
    }
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}

const articles = results.filter((result) => result.articleId);
const successful = articles.filter((result) => result.status === 200);
const hits = successful.filter((result) => result.cache === 'HIT');
const misses = successful.filter((result) => result.cache === 'MISS');
const summary = {
    totalRequests: results.length,
    successfulArticleRequests: successful.length,
    failedArticleRequests: articles.length - successful.length,
    validationFailures: failures.length,
    cacheHits: hits.length,
    cacheMisses: misses.length,
    observedHitRate: hits.length + misses.length > 0
        ? hits.length / (hits.length + misses.length)
        : null,
    medianHitMs: median(hits.map((result) => result.durationMs)),
    medianMissMs: median(misses.map((result) => result.durationMs)),
    notes: [
        'Latency includes receiving and reading the full response.',
        'Cache hits and misses are observed, not forced.',
        'CDN misses do not necessarily imply Azure cold starts.',
        'Repeated requests intentionally favor cache hits.',
        'Body changes may reflect a source update, not a converter bug.',
        'This small sample is not a production latency or availability estimate.',
        'Body hashes check consistency, not conversion quality.',
    ],
};

const report = {
    endpoint: ENDPOINT,
    completedAt: new Date().toISOString(),
    settings: {
        articleIds: ARTICLE_IDS,
        requestsPerArticle: REQUESTS_PER_ARTICLE,
        delayMs: DELAY_MS,
        timeoutMs: TIMEOUT_MS,
    },
    summary,
    failures,
    results,
};

const stamp = report.completedAt.replaceAll(':', '-');
const reportPath = new URL(`../reports/measurement-${stamp}.json`, import.meta.url);
await mkdir(new URL('../reports/', import.meta.url), { recursive: true });
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log('\nSummary:', JSON.stringify(summary, null, 2));
console.log(`Report: ${fileURLToPath(reportPath)}`);
if (failures.length > 0) {
    process.exitCode = 1;
}
