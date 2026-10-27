import assert from 'node:assert/strict';
import test from 'node:test';
import { convertArticleToMarkdown } from '../src/convert_to_markdown.js';

test('converts the title and article HTML into Markdown', () => {
    const markdown = convertArticleToMarkdown({
        Id: '2341059',
        Title: 'Hotfixes & updates',
        Content: '<h2>Summary</h2><p>Read <strong>this</strong>.</p><pre>run command</pre>',
    });

    assert.match(markdown, /^# Hotfixes & updates\n\nSource: https:\/\/my\.opentext\.com\/support\/article\/2341059/);
    assert.match(markdown, /## Summary/);
    assert.match(markdown, /Read \*\*this\*\*\./);
    assert.match(markdown, /```\nrun command\n```/);
});

test('resolves relative links and removes unsafe URLs and scripts', () => {
    const markdown = convertArticleToMarkdown({
        Id: '1986936',
        Title: 'Links',
        Content: '<p><a href="/support/article/123">Related</a> <a href="javascript:alert(1)">Unsafe</a></p><script>alert(2)</script>',
    });

    assert.match(markdown, /\[Related\]\(https:\/\/my\.opentext\.com\/support\/article\/123\)/);
    assert.match(markdown, /Unsafe/);
    assert.doesNotMatch(markdown, /javascript:|alert\(/);
});

test('converts a simple HTML table', () => {
    const markdown = convertArticleToMarkdown({
        Id: '2341059',
        Title: 'Hotfixes',
        Content: '<table><tr><th>Version</th><th>Patch</th></tr><tr><td>25.4</td><td>2</td></tr></table>',
    });

    assert.match(markdown, /\| Version \| Patch \|/);
    assert.match(markdown, /\| 25\.4 \| 2 +\|/);
});

test('rejects incomplete article data', () => {
    assert.throws(() => convertArticleToMarkdown({ Id: 'abc', Title: 'Title', Content: '<p>Body</p>' }), TypeError);
    assert.throws(() => convertArticleToMarkdown({ Id: '123', Title: 'Title' }), TypeError);
});

test('adds attachment links after the article body', () => {
    const markdown = convertArticleToMarkdown({
        Id: '2341059',
        Title: 'Hotfixes',
        Content: '<p>Article body</p>',
        Attachments: [
            { name: 'Hotfix notes.pdf', url: '/api/web/support/article/attachment/file-1' },
            { name: 'Patch (2).zip', fileUrl: 'https://files.example.com/patch(2).zip' },
        ],
    });

    assert.match(markdown, /Article body\n\n## Attachments\n\n/);
    assert.match(markdown, /- \[Hotfix notes\.pdf\]\(https:\/\/my\.opentext\.com\/api\/web\/support\/article\/attachment\/file-1\)/);
    assert.match(markdown, /- \[Patch \(2\)\.zip\]\(https:\/\/files\.example\.com\/patch%282%29\.zip\)/);
});

test('keeps attachment names when links are missing or unsafe', () => {
    const markdown = convertArticleToMarkdown({
        Id: '2341059',
        Title: 'Hotfixes',
        Content: '<p>Article body</p>',
        Attachments: [
            { name: 'No link.pdf' },
            { name: 'Unsafe.pdf', url: 'javascript:alert(1)' },
            { name: 'Broken.pdf', url: 'http://[' },
            { url: '/file-without-name' },
        ],
    });

    assert.match(markdown, /- No link\.pdf/);
    assert.match(markdown, /- Unsafe\.pdf/);
    assert.match(markdown, /- Broken\.pdf/);
    assert.doesNotMatch(markdown, /javascript:|\/undefined|file-without-name/);
});

test('omits the attachment section when there are no named attachments', () => {
    const markdown = convertArticleToMarkdown({
        Id: '2310451',
        Title: 'Example',
        Content: '<p>Article body</p>',
        Attachments: [{ url: '/file-without-name' }],
    });

    assert.doesNotMatch(markdown, /## Attachments/);
});
