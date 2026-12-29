// Seeded fallback data and in-memory chat stub used when Supabase env vars are not configured.

export interface MockBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  content: string;
  published_at: string;
}

export const SEEDED_BLOG_POSTS: MockBlogPost[] = [
  {
    id: "seed-1",
    slug: "air-sea-or-road-choosing-the-right-route",
    title: "Air, sea or road: choosing the right route for your shipment",
    excerpt:
      "Speed, cost and care pull in different directions. Here is how we help clients decide which mode suits their goods.",
    category: "Guides",
    published_at: "2025-01-15T12:00:00.000Z",
    content:
      "Every shipment starts with the same three questions: how soon does it need to arrive, how fragile is it, and what is it worth?\n\nAir freight is the fastest option and the gentlest on delicate pieces, because handling points are few and transit times are short. It suits high-value works, urgent business consignments and anything that cannot sit in a container for weeks.\n\nSea freight is the most economical way to move large volumes. With proper crating and climate-controlled containers it is a dependable choice for furniture, household moves and bulk commercial goods.\n\nRoad transport connects everything else. Dedicated vehicles with air-ride suspension carry goods door to door across the continent, and they are the natural first and last leg of every air or sea journey.\n\nMost shipments combine two or three modes. Tell us your deadline and your budget and we will plan the route around them.",
  },
  {
    id: "seed-2",
    slug: "how-we-pack-fragile-and-high-value-items",
    title: "How we pack fragile and high-value items",
    excerpt:
      "From custom crates to shock indicators, a look at the materials and methods that keep delicate goods safe in transit.",
    category: "Behind the scenes",
    published_at: "2025-01-10T12:00:00.000Z",
    content:
      "Good packing is invisible when it works. The piece arrives exactly as it left, and nobody thinks about the journey in between.\n\nWe begin with a condition check and measurements, then build the packing around the object rather than fitting the object to a standard box. Paintings travel in lined, custom-built crates. Sculpture and ceramics are braced with shaped foam so no weight rests on a weak point.\n\nFor sensitive consignments we add tilt and shock indicators to the outside of the crate, so any rough handling is visible the moment it happens.\n\nThe same care applies to personal goods. A family heirloom deserves the same attention as a gallery consignment, and it gets it.",
  },
  {
    id: "seed-3",
    slug: "what-a-safe-house-is-and-when-you-need-one",
    title: "What a safe house is and when you need one",
    excerpt: "Secure, monitored storage between journeys: why it matters and how clients use it.",
    category: "Storage",
    published_at: "2025-01-05T12:00:00.000Z",
    content:
      "Not every shipment goes straight from A to B. Sometimes a property is not ready, a buyer has not been confirmed, or goods need to wait for customs clearance.\n\nOur safe houses are secure storage facilities built for exactly these gaps. Goods are held in monitored, access-controlled rooms with stable temperature and humidity, and every item is logged in and out.\n\nPrivate clients use them during relocations and renovations. Businesses use them to hold stock or consignments close to their destination, ready for release on short notice.\n\nIf your goods need somewhere safe to pause, ask our support team about availability at the facility nearest you.",
  },
];

export interface MockChatMessage {
  id: string;
  sender: string;
  body: string;
  created_at: string;
}

const mockConversations = new Map<string, MockChatMessage[]>();

export function isClientSupabaseConfigured(): boolean {
  return Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
}

export function isServerSupabaseConfigured(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_PUBLISHABLE_KEY"]);
}

export function mockChatFetch(conversationId: string): MockChatMessage[] {
  return mockConversations.get(conversationId) ?? [];
}

export function mockChatStart(_name: string, _email: string, body: string): string {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  mockConversations.set(id, [
    { id: crypto.randomUUID(), sender: "visitor", body: body.trim(), created_at: now },
    {
      id: crypto.randomUUID(),
      sender: "admin",
      body: "Thanks for reaching out. Live chat is running in local preview mode because no database is connected yet. You can also email fineartsupport247@gmail.com.",
      created_at: now,
    },
  ]);
  return id;
}

export function mockChatSend(conversationId: string, body: string): void {
  const existing = mockConversations.get(conversationId) ?? [];
  existing.push({
    id: crypto.randomUUID(),
    sender: "visitor",
    body: body.trim(),
    created_at: new Date().toISOString(),
  });
  mockConversations.set(conversationId, existing);
}
