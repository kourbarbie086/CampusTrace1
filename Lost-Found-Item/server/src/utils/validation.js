export const SAFE_IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
export const MAX_IMAGE_LENGTH = 7_500_000; // ~5MB raw image encoded as base64

export const isValidImageDataUrl = (val) => {
  if (val === null || val === undefined || val === '') return true;
  if (typeof val !== 'string') return false;
  if (val.length > MAX_IMAGE_LENGTH) return false;
  return SAFE_IMAGE_DATA_URL_REGEX.test(val);
};

export const sanitizeStr = (val, maxLen = 200) =>
  typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

export const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
