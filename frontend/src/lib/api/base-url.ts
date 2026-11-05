/** Backend address, baked in at build time. Trailing slashes are removed: "https://host/" + "/api/x" would
 *  become "https://host//api/x", which the server answers with 404. */
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
