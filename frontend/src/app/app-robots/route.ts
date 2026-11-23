/** robots.txt for the product host (app.*): nothing there is for search engines. The proxy serves it for /robots.txt on that host. */
export function GET() {
  return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
