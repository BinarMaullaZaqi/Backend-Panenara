const SUPPORTED_FRUIT_KEYWORDS = [
  'apel',
  'apple',
  'pisang',
  'banana',
  'jeruk',
  'orange',
  'lime',
  'mangga',
  'mango',
  'jambu',
  'guava',
  'delima',
  'pomegranate',
] as const;

export function isFruitSupportedByModel(komoditas: string): boolean {
  const normalized = komoditas.trim().toLowerCase();
  if (!normalized) return false;
  return SUPPORTED_FRUIT_KEYWORDS.some((keyword) =>
    normalized.includes(keyword),
  );
}
