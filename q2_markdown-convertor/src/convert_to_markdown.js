import { load } from 'cheerio';
import TurndownService from 'turndown';
import { tables } from '@truto/turndown-plugin-gfm';

const ARTICLE_ORIGIN = 'https://my.opentext.com';

function validateArticle(article) {
    const hasNumericId = /^\d+$/.test(String(article?.Id));
    const hasTitle = Boolean(article?.Title);
    const hasHtmlContent = typeof article?.Content === 'string';

    if (!hasNumericId || !hasTitle || !hasHtmlContent) {
        throw new TypeError('Expected an article with Id, Title and HTML Content');
    }
}

function resolveUrl(value, baseUrl, allowedProtocols) {
    if (!value) {
        return null;
    }

    try {
        const url = new URL(value, baseUrl);
        return allowedProtocols.includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function prepareHtml(content, sourceUrl) {
    const $ = load(content, null, false);
    $('script, style, template, noscript').remove();

    $('a[href], img[src]').each((_, element) => {
        const attribute = element.tagName === 'img' ? 'src' : 'href';
        const allowedProtocols = attribute === 'href'
            ? ['https:', 'http:', 'mailto:']
            : ['https:', 'http:'];
        const url = resolveUrl($(element).attr(attribute), sourceUrl, allowedProtocols);

        if (url) {
            $(element).attr(attribute, url);
        } else {
            $(element).removeAttr(attribute);
        }
    });

    return $;
}

function renderPreformattedText(_, node) {
    const text = node.textContent.trim();
    const longestRun = Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
    const fence = '`'.repeat(Math.max(3, longestRun + 1));
    return `\n\n${fence}\n${text}\n${fence}\n\n`;
}

function createConverter() {
    const converter = new TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced',
        bulletListMarker: '-',
    });

    converter.use(tables);
    converter.addRule('preformattedText', {
        filter: (node) => node.nodeName === 'PRE' && !node.querySelector('code'),
        replacement: renderPreformattedText,
    });

    return converter;
}

function createTextConverter(converter) {
    const $ = load('', null, false);

    return (text, tagName) => {
        const element = $(`<${tagName}></${tagName}>`).text(text);
        return converter.turndown(element.toString());
    };
}

function renderAttachments(attachments, textToMarkdown) {
    const items = Array.isArray(attachments) ? attachments : [];
    const lines = items.flatMap((attachment) => {
        if (!attachment?.name) {
            return [];
        }

        const name = textToMarkdown(attachment.name, 'span');
        const rawUrl = attachment.url || attachment.fileUrl;
        const url = resolveUrl(rawUrl, ARTICLE_ORIGIN, ['https:', 'http:']);

        if (!url) {
            return [`- ${name}`];
        }

        const link = url.replaceAll('(', '%28').replaceAll(')', '%29');
        return [`- [${name}](${link})`];
    });

    return lines.length ? `## Attachments\n\n${lines.join('\n')}` : '';
}

export function convertArticleToMarkdown(article) {
    validateArticle(article);

    const sourceUrl = `${ARTICLE_ORIGIN}/support/article/${article.Id}`;
    const $ = prepareHtml(article.Content, sourceUrl);
    const converter = createConverter();
    const textToMarkdown = createTextConverter(converter);
    const title = textToMarkdown(article.Title, 'h1');
    const content = converter.turndown($.html());
    const attachments = renderAttachments(article.Attachments, textToMarkdown);

    const sections = [title, `Source: ${sourceUrl}`, content, attachments].filter(Boolean);
    return `${sections.join('\n\n').trim()}\n`;
}
