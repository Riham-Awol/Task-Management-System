import dns from "node:dns/promises";
import net from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

export function privateTargetsAllowed() {
  return process.env.WEBHOOK_ALLOW_PRIVATE === "true";
}

/**
 * Validate an outbound URL (webhooks). HTTPS only, unless WEBHOOK_ALLOW_PRIVATE=true
 * (local development), and the host must resolve to public addresses only, so the
 * server cannot be used to reach internal services.
 */
export async function assertPublicUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a valid URL.");
  }
  const allowPrivate = privateTargetsAllowed();
  if (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) throw new Error("Webhook URLs must use https.");
  if (url.username || url.password) throw new Error("Do not put credentials in the URL.");
  if (allowPrivate) return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new Error(`Could not resolve ${host}.`);
  if (addrs.some(isPrivateAddress)) throw new Error("Webhook URLs must point to a public internet address.");
  return url;
}
