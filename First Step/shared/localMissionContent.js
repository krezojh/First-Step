export const deviceStorage = () => { try { return globalThis.localStorage; } catch { return null; } };
export const contentKey = (userId, type) => {
  if (!userId) throw new Error('로그인 후 다시 시도해 주세요.');
  return `first-step:${type}:v2:${userId}`;
};
export function readContent(storage, userId, type, fallback = null) {
  try { return JSON.parse(storage.getItem(contentKey(userId, type))) ?? fallback; } catch { return fallback; }
}
export function writeContent(storage, userId, type, value) {
  const key = contentKey(userId, type);
  if (value === null) storage.removeItem(key);
  else storage.setItem(key, JSON.stringify(value));
}
