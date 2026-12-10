/**
 * Public base URL for links in emails and invitations. APP_URL wins; on Vercel
 * it falls back to the production domain (or this deployment's URL), so links
 * never point at localhost when APP_URL was not set.
 */
export function baseUrl() {
  const explicit = (process.env.APP_URL || "").trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercelHost = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
    : process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  return "http://localhost:3000";
}

export function appUrl(path = "") {
  return `${baseUrl()}${path}`;
}

export function isHttps() {
  return baseUrl().startsWith("https://");
}
