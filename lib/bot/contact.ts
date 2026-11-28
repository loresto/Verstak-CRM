import crypto from "node:crypto";

type MaxContactPayload = {
  hash?: unknown;
  vcf_info?: unknown;
};

type MaxContactAttachment = {
  type?: unknown;
  payload?: MaxContactPayload;
};

function normalizeRussianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const normalized = digits.length === 11 && /^[78]/.test(digits) ? digits.slice(1) : digits;
  return normalized.length === 10 ? normalized : null;
}

/**
 * Extract a Russian phone number only from a MAX request_contact attachment
 * whose VCF payload is authenticated with the bot token.
 */
export function phoneFromVerifiedMaxContact(attachments: unknown, botToken: string): string | null {
  if (!Array.isArray(attachments) || !botToken) return null;

  for (const attachment of attachments) {
    if (!attachment || typeof attachment !== "object") continue;
    const contact = attachment as MaxContactAttachment;
    if (contact.type !== "contact" || !contact.payload) continue;
    const { hash, vcf_info: rawVcf } = contact.payload;
    if (typeof hash !== "string" || !/^[a-f\d]{64}$/i.test(hash) || typeof rawVcf !== "string") continue;

    // MAX documents escaped CRLF in vcf_info and requires real line breaks for HMAC.
    const vcf = rawVcf.replace(/\\r\\n/g, "\r\n").replace(/\\n/g, "\n");
    const expected = crypto.createHmac("sha256", botToken).update(vcf).digest("hex");
    const actualBytes = Buffer.from(hash.toLowerCase(), "hex");
    const expectedBytes = Buffer.from(expected, "hex");
    if (actualBytes.length !== expectedBytes.length || !crypto.timingSafeEqual(actualBytes, expectedBytes)) continue;

    const phoneLine = vcf.match(/^TEL(?:;[^:]*)?:(.+)$/im)?.[1]?.trim();
    if (!phoneLine) continue;
    const phone = normalizeRussianPhone(phoneLine);
    if (phone) return phone;
  }

  return null;
}
