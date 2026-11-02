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
- Try the sample articles:
  - [Article 1986936](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F1986936)
  - [Article 2341059](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2341059)
  - [Article 2310451](https://ot-markdown-edge.agamdeep-aj.workers.dev/convert?url=https%3A%2F%2Fmy.opentext.com%2Fsupport%2Farticle%2F2310451)

```bash
curl --get 'https://ot-markdown-edge.agamdeep-aj.workers.dev/convert' \
  --data-urlencode 'url=https://my.opentext.com/support/article/2341059'
```

- Successful requests return HTTP `200`, `Content-Type: text/markdown; charset=utf-8` and the converted article.
- Add `-i` to the command to see response headers, including `X-Cache`:
  - `HIT`: Markdown was served from Cloudflare's cache.
  - `MISS`: Markdown was fetched from Azure and submitted for caching for up to one hour.
  - `BYPASS`: The response was not cached, such as an invalid-input or upstream error response.
