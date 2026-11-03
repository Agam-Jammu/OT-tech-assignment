# OpenText Technical Assignment

JavaScript solutions to assignment problems.

## AI assistance

I solved Q1 independently before the Codex sessions. For Q2, Codex wrote most of the code while I set the direction, made design decisions, reviewed the code and reviewed each step. The [chat transcript](AI_Chat.md) documents the collaboration.

## Q1: Triangle

- Print a fixed 3 × 4 ASCII triangle using a compact implementation.
- A second function accepts positive integer dimensions M × N.
- Assumptions about height and width are in the source comments.

Source: [Q1_triangle/index.js](Q1_triangle/index.js)

### Run locally

```bash
npm run triangle
```

- Prints the fixed triangle followed by the dynamic function's example output.
- Q1 does not require dependency installation.

## Q2: HTML-to-Markdown Converter

- Convert public OpenText knowledge articles to Markdown.
- The converter accepts an article URL, fetches its HTML content and preserves article structure, tables, links and attachment references.
- The API runs on Azure Container Apps with a Cloudflare Worker providing edge caching.
- GitHub Actions builds, tests and deploys both services.

Source: [q2_markdown-convertor](q2_markdown-convertor)

### Live demo and usage

- Endpoint: `https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert`
- Pass an OpenText article URL using the `url` query parameter.
- Click a sample link to view the converted Markdown directly in your browser:
  - [View converted Markdown for article 1986936](https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F1986936)
  - [View converted Markdown for article 2341059](https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2341059)
  - [View converted Markdown for article 2310451](https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2310451)

```bash
curl --get 'https://ot-markdown-edge.ot-assignment-demo.workers.dev/convert' \
  --data-urlencode 'url=https://my.opentext.com/support/article/2341059'
```

- Successful requests return HTTP `200`, `Content-Type: text/markdown; charset=utf-8` and the converted article.
- Add `-i` to the command to see response headers, including `X-Cache`:
  - `HIT`: Markdown was served from Cloudflare's cache.
  - `MISS`: Markdown was fetched from Azure and submitted for caching for up to one hour.
  - `BYPASS`: The response was not cached, such as an invalid-input or upstream error response.

### Local setup

- Use Node.js 22 and npm, matching the runtime used in CI and Docker.
- Run the following commands from the repository root.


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
    Browser[Browser] <--> Clients[Clients using the same Markdown API]
    Mobile[Mobile app] <--> Clients
    CLI[Command-line tool] <--> Clients
    Backend[Backend service] <--> Clients
    Clients --> Worker[Cloudflare Worker]
    Worker --> Cache{Cached Markdown?}
    Cache -->|Hit| Cached[Return cached Markdown]
    Cache -->|Miss| API[Fastify on Azure Container Apps]
    API --> OpenText[OpenText article API]
    OpenText -->|Article JSON with HTML content| Convert[HTML-to-Markdown converter]
    Convert -->|Markdown via Fastify| Worker
    Worker -->|Store successful Markdown asynchronously| EdgeCache[Cloudflare edge cache]
    Worker -->|Response| Clients
    Cached --> Clients
```

- The Cloudflare Worker validates the method, route and article URL, then normalizes the URL using the article ID.
- On a cache hit, the Worker returns Markdown without contacting Azure or OpenText.
- On a cache miss, the Worker calls the Fastify API running in a Docker container on Azure Container Apps.
- Fastify fetches article data from `https://my.opentext.com/api/web/support/article/{id}`. This response supplies the HTML content; the converter does not run a browser or execute page JavaScript.
- Fastify passes the article data to the converter and returns the resulting Markdown. The Worker forwards the response and submits successful Markdown for caching.
- A frontend hosted on another site would need CORS support so its JavaScript can read API responses. That support has not been added. Opening the API link directly does not need it.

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

### CI/CD

- The [GitHub Actions workflow](.github/workflows/ci.yml) checks Q2 on every push and pull request. It can also be started manually from the repository's Actions tab.
- Checks run on Ubuntu with Node.js 22: install dependencies with `npm ci`, run lint and tests, build-check the Worker and build the Docker image.
- Tests mock OpenText requests and Cloudflare cache storage. Live measurements are separate from these checks.
- After checks pass on a push to `main`, deployment runs in this order. A manual run on `main` follows the same steps:

  1. Sign in to Azure using OIDC, which gives GitHub temporary credentials without storing an Azure password.
  2. Build and upload the API image to Azure Container Registry, tagged with the Git commit ID.
  3. Update the existing Container App to use that image and create a new revision, then check that Azure reports successful setup.
  4. Request a sample article directly from Azure and check the Markdown title and source URL.
  5. Deploy `src/edge_worker.js` to the existing Cloudflare Worker using Wrangler.(q2_markdown-convertor/wrangler.toml).
  6. Request a sample article through the Worker and check the Markdown title, source URL and `X-Cache: HIT` or `MISS` header.

- Failed checks prevent Azure deployment. If Azure deployment or its live check fails, the Cloudflare job does not run.
- A deployment failure marks the workflow as failed, it does not automatically undo changes that have already reached Azure or Cloudflare.
- Pull requests and pushes to other branches do not deploy. Deployments to each service run one at a time.
- Older image tags remain in the Azure container registry for manual rollback.

#### Deployment credentials

The workflow uses these repository secrets.

| Secret | Purpose |
| --- | --- |
| `AZURE_CLIENT_ID` | Identifies the Azure identity used by GitHub for deployment. |
| `AZURE_TENANT_ID` | Identifies the Azure directory containing that identity. |
| `AZURE_SUBSCRIPTION_ID` | Identifies the subscription containing the registry and app. |
| `CLOUDFLARE_ACCOUNT_ID` | Identifies the account containing the Worker. |
| `CLOUDFLARE_API_TOKEN` | Allows GitHub to deploy the Worker. |

- The Azure identity trusts this repository's `main` branch. It has registry read/upload access, permission to update the existing app and permission to read/join its environment.
- Azure Container Apps uses the environment's managed identity with Repository Reader permission to download the private registry image.

### Tests and measurements

Run these commands inside `q2_markdown-convertor` after `npm ci`:

| Command | Purpose |
| --- | --- |
| `npm test` | Run automated tests with mocked upstream requests and cache storage. |
| `npm run lint` | Check source files against the configured lint rules. |
| `npm run build:worker` | Build-check the Cloudflare Worker without deploying it. |
| `npm run measure` | Send 36 requests to the live Cloudflare endpoint and save a timestamped JSON report under `reports/`. |

- Measurements require internet access and use the deployed service, even when invoked locally.
- Measurements run separately from tests and are not part of CI.

A [sample measurement report](q2_markdown-convertor/reports/measurement-2026-11-03T02-33-01.725Z.json) recorded 30 successful article requests and 6 expected invalid-input responses. Each article's first request was a cache miss, followed by nine hits. Median response times were 46 ms for hits and 1.06 seconds for misses. This small run checks caching and response consistency, not real-world traffic performance.

#### Evaluating distribution

The saved report checks one client location and three sample articles. The following are suggestions for broader evaluation:

| What to check | Suggested evaluation |
| --- | --- |
| Speed across locations | Run requests from several regions and compare median and slower-end response times, separating cache hits from misses. Different Cloudflare locations may need their own first fetch. |
| Benefit of caching | Track `HIT`, `MISS` and `BYPASS` responses alongside requests reaching Azure. Check whether caching reduces response time and repeated OpenText fetches. |
| Reliability as traffic grows | Increase simultaneous requests gradually and record errors, timeouts and Azure instance counts. Confirm the app remains usable within its configured capacity. |
| Use across platforms | Try a browser, mobile client, command-line tool and backend service. Check that each receives the expected article and can display or process the Markdown. |
| Updated content | After a source update, check that clients receive refreshed Markdown after the cache expires. Check error responses separately to confirm they remain uncached. |

- I put this script together to check that conversions, error responses and caching work as expected. It isn’t a full performance or availability test.
- I remember seeing someone use OpenText LoadRunner to stress-test MyOT when I was new. If I had access, I’d use it to vary traffic levels and test different locations, compare cache hits and misses and see how this app handles increasing demand.

### Decisions and limitations

#### Why I went with this setup

- **Direct API access to article HTML.** I was checking the sample articles in Safari Web Inspector and spotted the API call loading their content. This matters because a normal `fetch()` of a sample article URL returned HTTP `200` but only the page shell with "Loading article...", navigation and footer. The actual article title and body weren't there. The page needs JavaScript to load the article. The API's JSON response already contains that article HTML, so I can fetch it directly. Without that discovery, I'd need a browser tool such as Playwright to run the page's JavaScript, wait for the article and extract its rendered HTML. Finding the API saved that implementation and maintenance effort, avoided browser startup and rendering work on each conversion and kept the deployment smaller and faster.
- **On-demand conversion of supplied URLs.** The sitemap had no article URLs, so there wasn't a ready-made list of IDs to crawl. I did this on my personal machine, as an (external) applicant and kept company devices, internal tools and company resources out of it. So I built around the three examples and made the converter accept other public article URLs too. Adding a crawler once there's a proper source of IDs is pretty straightforward, getting that list is the missing piece.
- **Azure hosting with Cloudflare edge services.** Azure advertised $200 in credit for a month (new customers), so I dug up my Microsoft account from the (late) Xbox 360 days and got going. The API was already deployed when I found out Front Door (Microsoft's CDN) wasn't allowed on the trial subscription. Bit of a plot twist. By then I'd already invested a lot of time in the Azure setup. I was building this after work and didn't have the time or energy to migrate to another provider, so I kept the working API on Azure and used Cloudflare to cache responses and deliver them through its CDN.
- **Minimum and maximum instance settings.** I started with zero minimum instances to save money. Then the first uncached request took around 20 seconds. That looked like a cold start, though I didn't measure startup separately. I switched to keeping one instance running and capped scaling at five. A bit more idle cost but less waiting for the app to wake up.

#### What's rough

- Public articles only.
- The Azure URL can still be called directly. No request authentication or rate limiting yet. Direct conversions could require a secret header sent by the Worker and GitHub's deployment check with the value stored in each service's secret settings. Rate limiting could be added with the `@fastify/rate-limit` plugin. I can add them but I found these changes trivial.
