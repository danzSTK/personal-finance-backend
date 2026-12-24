/** Caractere de escape usado nas cláusulas `LIKE ... ESCAPE '\\'`. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Padrão "contém" para `ILIKE :param ESCAPE '\\'`: `%`, `_` e `\` do texto casam literalmente. */
export function toContainsLikePattern(value: string): string {
  return `%${escapeLikePattern(value)}%`;
}
