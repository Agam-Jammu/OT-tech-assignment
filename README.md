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
