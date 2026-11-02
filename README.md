# OpenText Technical Assignment

JavaScript solutions to assignment problems.

## Q1: Triangle

- Print a fixed 3 × 4 ASCII triangle using a compact implementation.
- A second function accepts positive integer dimensions M × N.
- Assumptions about height and width are in the source comments.

Source: [Q1_triangle/index.js](Q1_triangle/index.js)

## Q2: HTML-to-Markdown Converter

- Convert public OpenText knowledge articles to Markdown.
- The converter accepts an article URL, fetches its HTML content and preserves article structure, tables, links and attachment references.
- The API runs on Azure Container Apps with a Cloudflare Worker providing edge caching.
- GitHub Actions builds, tests and deploys both services.

Source: [q2_markdown-convertor](q2_markdown-convertor)

### Live demo and usage

- Endpoint: `https://ot-markdown-edge.agamdeep-aj.workers.dev/convert`
- Pass an OpenText article URL using the `url` query parameter.
- Click a sample link to view the converted Markdown directly in your browser:
  - [View converted Markdown for article 1986936](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F1986936)
  - [View converted Markdown for article 2341059](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2341059)
  - [View converted Markdown for article 2310451](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2310451)

```bash
curl --get 'https://ot-markdown-edge.agamdeep-aj.workers.dev/convert' \
  --data-urlencode 'url=https://my.opentext.com/support/article/2341059'
```

- Successful requests return HTTP `200`, `Content-Type: text/markdown; charset=utf-8` and the converted article.
- Add `-i` to the command to see response headers, including `X-Cache`:
  - `HIT`: Markdown was served from Cloudflare's cache.
  - `MISS`: Markdown was fetched from Azure and submitted for caching for up to one hour.
  - `BYPASS`: The response was not cached, such as an invalid-input or upstream error response.

### API contract and errors

- Method and route: `GET /convert`.
- Required query parameter: one `url` containing `https://my.opentext.com/support/article/{id}`, where `{id}` contains digits. A trailing slash is accepted.
- The Worker normalizes the article URL before forwarding it; article query parameters, fragments and unrelated request query parameters do not affect conversion or the cache key.
- Successful responses contain Markdown with `Content-Type: text/markdown; charset=utf-8`. Conversion errors contain JSON with an `error` message.

| Status | Meaning |
| --- | --- |
| `200` | The article was converted successfully or served from cache. |
| `400` | The `url` parameter is missing, empty, repeated, malformed or does not identify an OpenText article. |
| `404` | OpenText returned HTTP `404` for the article request. An unsuccessful JSON response without an upstream HTTP `404` is treated as `502`. |
| `502` | An upstream request failed, timed out or returned unusable article data, or conversion failed. The Worker also uses this status when Azure is unreachable or returns a redirect. |

Example response for an article confirmed missing by OpenText:

```json
{"error":"Article not found"}
```

- On the public Worker endpoint, paths other than `/convert` return `404`. Methods other than `GET` on `/convert` return `405` with `Allow: GET`.
- The local Fastify server uses its own default handling for unmatched routes and methods; the Worker's `405` response applies only to the public edge endpoint.
- Error message wording can differ between the Worker and Fastify. Through the Worker, errors return `Cache-Control: no-store` and `X-Cache: BYPASS`.

### Architecture and request flow

```mermaid
flowchart LR
    Client[Browser or API client] --> Worker[Cloudflare Worker]
    Worker --> Cache{Cached Markdown?}
    Cache -->|Hit| Cached[Return cached Markdown]
    Cache -->|Miss| API[Fastify on Azure Container Apps]
    API --> OpenText[OpenText article API]
    OpenText -->|Article JSON with HTML content| Convert[HTML-to-Markdown converter]
    Convert -->|Markdown via Fastify| Worker
    Worker -->|Store successful Markdown asynchronously| EdgeCache[Cloudflare edge cache]
    Worker -->|Response| Client
    Cached --> Client
```

- The Cloudflare Worker validates the method, route and article URL, then normalizes the URL using the article ID.
- On a cache hit, the Worker returns Markdown without contacting Azure or OpenText.
- On a cache miss, the Worker calls the Fastify API running in a Docker container on Azure Container Apps.
- Fastify fetches article data from `https://my.opentext.com/api/web/support/article/{id}`. This response supplies the HTML content; the converter does not run a browser or execute page JavaScript.
- Fastify passes the article data to the converter and returns the resulting Markdown. The Worker forwards the response and submits successful Markdown for caching.

### Conversion pipeline

- Validate that the article contains a numeric ID, a title and HTML content.
- Use Cheerio to remove `script`, `style`, `template` and `noscript` elements and resolve relative links and image URLs against the article URL.
- Remove link and image URL attributes with unsupported protocols. Links allow HTTP, HTTPS and mailto; image URLs allow HTTP and HTTPS.
- Use Turndown with the GFM table plugin to convert HTML into Markdown, including fenced preformatted blocks.
- Add the article title and source URL, then append named attachment references. Missing or invalid attachment URLs leave the attachment name as plain text. Attachment files are not downloaded or converted.

### Edge caching

- The cache key combines the Worker's address with `/convert` and the normalized article URL. Equivalent URLs for the same article share an entry. Different article IDs have separate entries.
- Only HTTP `200` responses with a Markdown content type are submitted to Cloudflare's Cache API.
- Successful responses use `Cache-Control: public, max-age=0, s-maxage=3600`: browsers treat the response as immediately stale, while the shared edge cache can reuse it for up to one hour.
- Errors are not stored by the Worker. Cache writes happen in the background, a write failure is logged without preventing the conversion response from reaching the client.
- The Azure API remains directly accessible and has no application-level cache. Requests that bypass the Worker fetch and convert the article again.

## Local setup

- Use Node.js 22 and npm, matching the runtime used in CI and Docker.
- Run the following commands from the repository root.

### Run Q1

```bash
npm run triangle
```

- Prints the fixed triangle followed by the dynamic function's example output.
- Q1 does not require dependency installation.

### Run Q2

```bash
cd q2_markdown-convertor
npm ci
npm start
```

- The API listens on port `3000` by default. Set `PORT` to use another port.
- In a second terminal, request a conversion:

```bash
curl -i --get 'http://localhost:3000/convert' \
  --data-urlencode 'url=https://my.opentext.com/support/article/2341059'
```

- Local requests go directly to Fastify and do not use the Cloudflare edge cache or return `X-Cache` headers.

### Checks and measurements

Run these commands inside `q2_markdown-convertor` after `npm ci`:

| Command | Purpose |
| --- | --- |
| `npm test` | Run automated tests with mocked upstream requests and cache storage. |
| `npm run lint` | Check source files against the configured lint rules. |
| `npm run build:worker` | Build-check the Cloudflare Worker without deploying it. |
| `npm run measure` | Send 36 requests to the live Cloudflare endpoint and save a timestamped JSON report under `reports/`. |

- Measurements require internet access and use the deployed service, even when invoked locally.
- Measurements run separately from tests and are not part of CI.
