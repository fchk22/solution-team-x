export function normalizePlayerNames(text: string): string {
  let result = text.trim();

  // Collapse duplicate English parentheticals like "(Bruno Fernandes) (Bruno Fernandes)"
  result = result.replace(/\(([^()]+)\)\s*\(\1\)/gi, '($1)');

  // Remove any accidental literal placeholder leakage
  result = result.replace(/\(\s*players? name in english\s*\)/gi, '').trim();

  return result;
}

export function normalizeBullets(
  bullets: string[] | null | undefined,
  locale: 'en' | 'zh_hk' | 'zh_cn'
): string[] {
  if (!Array.isArray(bullets)) return [];
  return bullets
    .map((b) => String(b ?? '').trim())
    .filter((b) => b.length > 0 && !/players? name in english/i.test(b))
    .map((b) => (locale === 'en' ? b : normalizePlayerNames(b)))
    .slice(0, 5);
}
