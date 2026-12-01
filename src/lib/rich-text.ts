import sanitizeHtml from "sanitize-html";

/**
 * Sanitiza HTML de comentários ricos.
 * Permite apenas formatação básica, links, imagens e menções.
 */
export function sanitizeCommentHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p",
      "br",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "a",
      "img",
      "ul",
      "ol",
      "li",
      "span",
    ],
    allowedAttributes: {
      a: ["href", "target", "rel"],
      img: ["src", "alt"],
      span: ["class", "data-id", "data-label", "data-kind", "data-type"],
    },
    disallowedTagsMode: "discard",
  });
}

/** HTML dos artigos da base de conhecimento (títulos e citações liberados). */
export function sanitizeArticleHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "a", "img",
      "ul", "ol", "li", "h2", "h3", "blockquote", "code", "pre", "hr",
    ],
    allowedAttributes: {
      a: ["href", "target", "rel"],
      img: ["src", "alt"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
    },
    disallowedTagsMode: "discard",
  });
}

/**
 * Extrai menções de usuários (@) e tarefas (#) do HTML sanitizado.
 * As menções do TipTap são renderizadas como:
 * <span data-type="mention" data-id="..." data-label="..." data-kind="user|task">...</span>
 */
export function extractMentionsFromHtml(html: string): {
  mentions: string[];
  taskMentions: string[];
} {
  const mentions = new Set<string>();
  const taskMentions = new Set<string>();
  sanitizeHtml(html, {
    transformTags: {
      span: (tagName, attribs) => {
        const id = attribs["data-id"];
        if (attribs["data-type"] === "mention" && id) {
          if (attribs["data-kind"] === "task") taskMentions.add(id);
          if (attribs["data-kind"] === "user") mentions.add(id);
        }
        return { tagName, attribs };
      },
    },
  });
  return { mentions: [...mentions], taskMentions: [...taskMentions] };
}

/** Verifica se o HTML sanitizado tem algum conteúdo visível. */
export function isEmptyHtml(html: string): boolean {
  const text = html.replace(/<[^>]+>/g, "").trim();
  return text.length === 0 && !/<img\b[^>]*\ssrc="[^"]+"/i.test(html);
}
