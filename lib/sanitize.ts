/**
 * Sanitization HTML stricte pour dangerouslySetInnerHTML.
 *
 * Implémentation par analyse lexicale (pas de regex sur les balises) :
 * le texte est parcouru tag par tag ; seuls les tags autorisés sont
 * réémis, **sans aucun attribut**, et tous les autres tags sont supprimés
 * (leur contenu texte est conservé, inerte). Les commentaires HTML sont
 * supprimés. Les attributs (handlers on*, href javascript:, styles…)
 * ne peuvent donc jamais passer.
 */

function parseAllowedTags(html: string, allowedTags: string[]): string {
  let out = "";
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);

    // Commentaire HTML : supprimé entièrement.
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }

    // Fin du tag en respectant les guillemets des attributs.
    let j = lt + 1;
    let quote = "";
    while (j < html.length) {
      const c = html[j];
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === ">") {
        break;
      }
      j++;
    }
    if (j >= html.length) {
      // Pas de « > » fermant : reste du texte tel quel (inerte).
      out += html.slice(lt);
      break;
    }

    const inside = html.slice(lt + 1, j);
    const match = /^\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)/.exec(inside);
    if (match) {
      const tag = match[2].toLowerCase();
      if (allowedTags.includes(tag)) {
        out += `<${match[1]}${tag}>`;
      }
      // Tag non autorisé : supprimé (le texte entre balises suit ensuite).
    }
    i = j + 1;
  }
  return out;
}

/** Autorise br, strong, em, b, i, span, p — sans attributs. */
export function sanitizeHtml(html: string): string {
  if (!html) return "";
  return parseAllowedTags(html, ["br", "strong", "em", "b", "i", "span", "p"]);
}

/** Version stricte : n'autorise que <br> pour les sauts de ligne. */
export function sanitizeHtmlBrOnly(html: string): string {
  if (!html) return "";
  return parseAllowedTags(html, ["br"]);
}
