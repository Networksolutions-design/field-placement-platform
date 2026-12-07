const MAX_URL_LENGTH = 2048;

// Returns a normalised URL only if the value genuinely starts with http:// or
// https:// and parses cleanly. Rejects javascript:, data:, protocol-relative
// links, and URLs with embedded credentials (a phishing trick). Anything
// else returns null.
export function safeExternalUrl(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!value || value.length > MAX_URL_LENGTH) return null;
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    const protocolOk = url.protocol === "http:" || url.protocol === "https:";
    if (!protocolOk || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}