import assert from 'node:assert/strict';
import test from 'node:test';
import { convertArticleToMarkdown } from '../src/markdown.js';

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
