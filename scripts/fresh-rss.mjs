export const strip = html => html
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(?:amp|#38);/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ').trim()

const field = (block, tag) => block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`))?.[1] ?? ''

export const parseRSS = (xml, limit, fullText = false) => [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)]
  .slice(0, limit)
  .map(([, , block]) => {
    const content = field(block, 'content:encoded') || field(block, 'content') || field(block, 'description') || field(block, 'summary')
    const links = [...block.matchAll(/<link\s([^>]+)>/g)]
    const link = links.find(([, attrs]) => !/rel=["'](?:self|enclosure)["']/.test(attrs))
    return {
      title: strip(field(block, 'title')),
      url: strip(field(block, 'link') || link?.[1].match(/href=["']([^"']+)["']/)?.[1] || ''),
      summary: strip(content).slice(0, 180),
      published: strip(field(block, 'pubDate') || field(block, 'published') || field(block, 'updated')),
      ...(fullText && { content: strip(content) }),
    }
  })
  .filter(item => item.title && item.url)
