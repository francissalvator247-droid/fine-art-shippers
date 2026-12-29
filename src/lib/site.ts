export const SUPPORT_EMAIL = "fineartsupport247@gmail.com";
export const COMPANY = "Fine Art Shippers";
export const OPEN_CHAT_EVENT = "fas:open-chat";

export const NAV = [
  { to: "/services", label: "Services" },
  { to: "/safe-houses", label: "Safe Houses" },
  { to: "/locations", label: "Locations" },
  { to: "/blog", label: "Blog" },
  { to: "/contact", label: "Contact" },
] as const;

export const BRANCHES = [
  { city: "New York", region: "United States", hq: true },
  { city: "Los Angeles", region: "United States", hq: false },
  { city: "Chicago", region: "United States", hq: false },
  { city: "Miami", region: "United States", hq: false },
  { city: "Houston", region: "United States", hq: false },
  { city: "Seattle", region: "United States", hq: false },
  { city: "Toronto", region: "Canada", hq: false },
  { city: "Vancouver", region: "Canada", hq: false },
  { city: "Montréal", region: "Canada", hq: false },
  { city: "Mexico City", region: "Mexico", hq: false },
] as const;

/** Standard head tags for a content page. */
export function seo(title: string, description: string) {
  const full = `${title} | ${COMPANY}`;
  return [
    { title: full },
    { name: "description", content: description },
    { property: "og:title", content: full },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}

export function openChat() {
  window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
}
