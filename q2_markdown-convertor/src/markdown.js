import { load } from 'cheerio';
import TurndownService from 'turndown';
import { tables } from '@truto/turndown-plugin-gfm';

const ARTICLE_ORIGIN = 'https://my.opentext.com';

export function convertArticleToMarkdown(article) {
    if (!article || !/^\d+$/.test(String(article.Id)) || !article.Title || typeof article.Content !== 'string') {
        throw new TypeError('Expected an article with Id, Title and HTML Content');
    }

    const sourceUrl = `${ARTICLE_ORIGIN}/support/article/${article.Id}`;
    const $ = load(article.Content, null, false);

    $('script, style, template, noscript').remove();

    $('a[href], img[src]').each((_, element) => {
        const attribute = element.tagName === 'img' ? 'src' : 'href';
        const value = $(element).attr(attribute);

        try {
            const resolved = new URL(value, sourceUrl);
            const allowed = attribute === 'href'
                ? ['https:', 'http:', 'mailto:']
                : ['https:', 'http:'];

            if (allowed.includes(resolved.protocol)) {
                $(element).attr(attribute, resolved.href);
            } else {
                $(element).removeAttr(attribute);
            }
        } catch {
            $(element).removeAttr(attribute);
        }
    });

    const converter = new TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced',
        bulletListMarker: '-',
    });
    converter.use(tables);
    converter.addRule('preformattedText', {
        filter: (node) => node.nodeName === 'PRE' && !node.querySelector('code'),
        replacement: (_, node) => {
            const text = node.textContent.trim();
            const longestRun = Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
            const fence = '`'.repeat(Math.max(3, longestRun + 1));
            return `\n\n${fence}\n${text}\n${fence}\n\n`;
        },
    });

    const titleHtml = $('<h1></h1>').text(article.Title).toString();
    const title = converter.turndown(titleHtml);
    const content = converter.turndown($.html());

    return `${title}\n\nSource: ${sourceUrl}\n\n${content}`.trim() + '\n';
}
