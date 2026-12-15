// Small set of fingerprints that matter for findings or are common on client sites.
// Same "Name:version" style as the gowitness importer, so both feed the same rules.

const HTML: [RegExp, string][] = [
  [/<meta[^>]+name=["']generator["'][^>]+content=["']WordPress ?([\d.]+)?/i, "WordPress"],
  [/\/wp-(?:content|includes)\//i, "WordPress"],
  [/<meta[^>]+name=["']generator["'][^>]+content=["']Joomla/i, "Joomla"],
  [/<meta[^>]+name=["']generator["'][^>]+content=["']Drupal ?(\d+)?/i, "Drupal"],
  [/jquery(?:\.min)?[-.](\d+\.\d+(?:\.\d+)?)(?:\.slim)?(?:\.min)?\.js|jquery\/(\d+\.\d+\.\d+)\//i, "jQuery"],
  [/bootstrap(?:@|\/)(\d+\.\d+\.\d+)/i, "Bootstrap"],
  [/bootstrap(?:\.bundle)?(?:\.min)?\.(?:css|js)/i, "Bootstrap"],
  [/googletagmanager\.com\/gtm\.js/i, "Google Tag Manager"],
  [/googletagmanager\.com\/gtag\/js|google-analytics\.com/i, "Google Analytics"],
  [/google\.com\/recaptcha|recaptcha\/api\.js/i, "reCAPTCHA"],
  [/connect\.facebook\.net/i, "Facebook Pixel"],
  [/cdn\.jsdelivr\.net/i, "jsDelivr"],
  [/__VIEWSTATE/, "Microsoft ASP.NET"],
  [/\/_next\/static\//, "Next.js"],
  [/ng-version=["']([\d.]+)/i, "Angular"],
];

const SERVER: [RegExp, string][] = [
  [/microsoft-iis\/?([\d.]+)?/i, "IIS"],
  [/microsoft-httpapi\/?([\d.]+)?/i, "Microsoft HTTPAPI"],
  [/openresty\/?([\d.]+)?/i, "OpenResty"],
  [/nginx\/?([\d.]+)?/i, "Nginx"],
  [/apache-coyote|tomcat\/?([\d.]+)?/i, "Apache Tomcat"],
  [/apache\/?([\d.]+)?/i, "Apache HTTP Server"],
  [/litespeed/i, "LiteSpeed"],
  [/cloudflare/i, "Cloudflare"],
  [/openssl\/([\d.]+\w?)/i, "OpenSSL"],
  [/php\/([\d.]+)/i, "PHP"],
];

export function detectTech(headers: Record<string, string>, html: string, cookies: string[]): string[] {
  const found = new Map<string, string | undefined>();
  const add = (name: string, version?: string) => found.set(name, found.get(name) ?? version);
  const server = headers["server"] ?? "";
  for (const [re, name] of SERVER) {
    const m = server.match(re);
    if (m && !(name === "Apache HTTP Server" && found.has("Apache Tomcat"))) add(name, m[1]);
  }
  if (found.has("IIS")) add("Windows Server");
  const powered = headers["x-powered-by"] ?? "";
  const php = powered.match(/php\/?([\d.]+)?/i);
  if (php) add("PHP", php[1]);
  if (/asp\.net/i.test(powered)) add("Microsoft ASP.NET", headers["x-aspnet-version"]);
  if (/express/i.test(powered)) add("Express");
  if (/next\.js/i.test(powered)) add("Next.js");
  if (headers["x-amz-cf-id"]) add("Amazon CloudFront");
  if (headers["strict-transport-security"]) add("HSTS");
  for (const c of cookies) {
    if (/^phpsessid$/i.test(c)) add("PHP");
    if (/^jsessionid$/i.test(c)) add("Java");
    if (/^asp\.net_sessionid$/i.test(c)) add("Microsoft ASP.NET");
    if (/^laravel_session$/i.test(c)) add("Laravel");
    if (/^awsalb/i.test(c)) add("Amazon ELB");
  }
  for (const [re, name] of HTML) {
    const m = html.match(re);
    if (m) add(name, m.slice(1).find(Boolean));
  }
  return [...found].map(([n, v]) => (v ? `${n}:${v}` : n));
}

/** Adds versions read from the running page ("jQuery:3.6.0") over plain names. */
export function mergeTech(a: string[], b: string[]): string[] {
  const out = new Map<string, string>();
  for (const t of [...a, ...b]) {
    const name = t.split(":")[0];
    if (!out.get(name)?.includes(":")) out.set(name, t);
  }
  return [...out.values()];
}
