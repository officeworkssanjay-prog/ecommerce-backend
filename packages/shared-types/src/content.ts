import { z } from "zod";
import { ImageUrlSchema } from "./auth";

/** Texts and pictures of the store that the admin edits (Admin → Store content). */
const line = (label: string, max: number) => z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);
const optional = (max: number) => z.string().trim().max(max, `Must be at most ${max} characters`).default("");
const picture = ImageUrlSchema.default("");
const requiredPicture = z.string({ required_error: "Image is required" }).trim().min(1, "Image is required").pipe(ImageUrlSchema);

const link = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^\/(?!\/)\S*$/.test(v) || /^https?:\/\/\S+$/i.test(v), "Enter a site path (e.g. /products) or a full URL")
  .default("");
const flag = z.boolean().default(true);
/** International WhatsApp number as digits ("919876543210"); spaces, "+", "-" and brackets are removed. Empty = no button. */
const whatsappNumber = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s+()-]/g, ""))
  .pipe(z.string().regex(/^(\d{8,15})?$/, "Use the full number with the country code, e.g. +91 98765 43210"))
  .default("");
/** A whole-number price, or empty for "no limit". */
const priceBound = z.string().trim().regex(/^\d{0,7}$/, "Use whole numbers only").default("");
const colour = z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/, "Choose a colour, e.g. #caa15e");

export const HEADING_FONTS = ["Playfair Display", "Cormorant Garamond", "Lora", "Marcellus"] as const;
export const BODY_FONTS = ["Poppins", "Inter", "Lato"] as const;

/** Contrast of two #rrggbb colours (WCAG): 1 = invisible, 21 = black on white. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const COLOURS = { gold: colour, goldDark: colour, goldLight: colour, ink: colour, inkDeep: colour, inkSoft: colour, cream: colour, parchment: colour, sand: colour };
const THEME_LABELS: Record<string, string> = { gold: "accent", goldDark: "dark accent", goldLight: "light accent", ink: "text", inkDeep: "darkest background", inkSoft: "soft dark", cream: "page background", parchment: "soft background", white: "white" };
/** Pairs that sit on each other somewhere in the shop or the admin panel, with the contrast they need to stay readable. */
const READABLE: [string, string, number][] = [
  ["ink", "cream", 4.5],
  ["ink", "white", 4.5],
  ["ink", "parchment", 4.5],
  ["inkDeep", "white", 4.5],
  ["inkSoft", "white", 4.5],
  ["inkDeep", "cream", 4.5],
  ["gold", "inkDeep", 3],
  ["gold", "ink", 3],
  ["goldLight", "inkDeep", 3],
  ["goldDark", "white", 3],
  ["goldDark", "cream", 3],
];
const ThemeSchema = z.object({ ...COLOURS, headingFont: z.enum(HEADING_FONTS), bodyFont: z.enum(BODY_FONTS) }).superRefine((theme, ctx) => {
  const hex = (key: string) => (key === "white" ? "#ffffff" : (theme as Record<string, string>)[key]);
  for (const [a, b, min] of READABLE) {
    if (contrast(hex(a), hex(b)) < min) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [a], message: `Hard to read against the ${THEME_LABELS[b]} colour. Choose a stronger difference.` });
  }
});

/** Home page sections in their standard order. */
export const HOME_SECTIONS = ["hero", "trust", "categories", "banner", "curated", "arrivals", "occasions", "prices", "loved", "sale", "story", "brands", "bridal", "reviews", "testimonials", "journal", "instagram"] as const;
const SEO_PAGES = ["products", "flashSale", "blogs", "about", "contact", "faqs", "shipping", "returns", "privacy", "terms", "care", "giftCards", "careers"] as const;
export type SeoPage = (typeof SEO_PAGES)[number];
const uniqueIds = (rows: { id: string }[]) => new Set(rows.map((r) => r.id)).size === rows.length;
const card = z.object({ image: requiredPicture, tag: optional(40), title: line("Title", 60), text: optional(160), url: link });

/** Replaced by the store name (Settings → Site name). */
export const BRAND_TOKEN = "{brand}";

/** In the WhatsApp product message: replaced by the product name and by the page link. */
export const WHATSAPP_PRODUCT_TOKEN = "{product}";
export const WHATSAPP_LINK_TOKEN = "{link}";

/** A text containing this shows the free-shipping amount from the shipping rules; it is hidden when there is none. */
export const FREE_SHIPPING_TOKEN = "{free}";

export const StoreContentSchema = z.object({
  brand: z.object({ logo: picture, logoBox: flag, favicon: picture, initials: optional(4), adminName: line("Admin panel name", 40), footerMark: flag }),
  theme: ThemeSchema,
  seo: z.object({
    title: line("Home page title", 70),
    description: optional(300),
    items: z.array(z.object({ id: z.enum(SEO_PAGES), title: line("Title", 70), description: optional(300) })).refine(uniqueIds, "Every page can be listed once"),
  }),
  home: z.object({ items: z.array(z.object({ id: z.enum(HOME_SECTIONS), show: z.boolean(), eyebrow: optional(40), heading: optional(80) })).refine(uniqueIds, "Every section can be listed once") }),
  curated: z.object({ items: z.array(card).max(3, "At most 3 cards") }),
  occasions: z.object({ items: z.array(card).max(6, "At most 6 cards") }),
  bridal: z.object({ image: picture, badge: optional(40), heading: line("Heading", 120), button: optional(30), buttonUrl: link, secondButton: optional(30), secondUrl: link }),
  saleBand: z.object({ text: optional(160), button: line("Button text", 30) }),
  catalogAll: z.object({ eyebrow: optional(60), title: line("Heading", 100), tagline: optional(200), image: picture }),
  catalogSale: z.object({ eyebrow: optional(60), title: line("Heading", 100), tagline: optional(200), image: picture }),
  flashPage: z.object({ heading: line("Heading", 100), text: optional(200) }),
  blogPage: z.object({ badge: optional(40), heading: line("Heading", 100), text: optional(200) }),
  sizes: z.object({
    category: optional(120),
    heading: optional(80),
    guideTitle: optional(80),
    guideText: optional(1000),
    items: z.array(z.object({ size: line("Size", 20), cm: optional(20), inch: optional(20) })).max(20, "At most 20 sizes"),
  }),
  auth: z.object({ loginTitle: line("Heading", 60), loginText: optional(160), registerTitle: line("Heading", 60), registerText: optional(160) }),
  newsletter: z.object({ placeholder: optional(60), button: line("Button text", 30) }),
  announcement: z.object({ text: optional(120) }),
  trust: z.object({ items: z.array(z.object({ title: line("Title", 40), text: optional(60) })).max(4, "At most 4 points") }),
  /** Floating WhatsApp button. Hidden while `number` is empty. */
  whatsapp: z.object({
    show: flag,
    number: whatsappNumber,
    message: optional(300),
    productMessage: optional(300),
  }),
  /** "Shop by price" cards. Each opens the product list between `min` and `max` (either may be empty). */
  prices: z.object({
    items: z
      .array(
        z
          .object({ title: line("Title", 40), text: optional(60), min: priceBound, max: priceBound })
          .refine((r) => r.min !== "" || r.max !== "", { message: "Set a lowest or highest price", path: ["max"] })
          .refine((r) => r.min === "" || r.max === "" || Number(r.min) < Number(r.max), { message: "Must be more than the lowest price", path: ["max"] })
      )
      .max(4, "At most 4 cards"),
  }),
  product: z.object({ items: z.array(z.object({ text: line("Text", 80) })).max(4, "At most 4 points") }),
  story: z.object({
    image: picture,
    eyebrow: optional(40),
    heading: line("Heading", 120),
    text: optional(1500),
    items: z.array(z.object({ value: line("Number", 20), label: line("Label", 40) })).max(4, "At most 4 numbers"),
  }),
  testimonials: z.object({ items: z.array(z.object({ name: line("Name", 60), city: optional(60), quote: line("Quote", 500), avatar: picture })).max(12, "At most 12 testimonials") }),
  instagram: z.object({ eyebrow: optional(40), heading: optional(60), items: z.array(z.object({ image: requiredPicture })).max(8, "At most 8 photos") }),
  contact: z.object({
    badge: optional(40),
    heading: line("Heading", 100),
    text: optional(300),
    panelTitle: optional(60),
    panelText: optional(200),
    address: optional(300),
    hours: optional(120),
    formTitle: optional(80),
    items: z.array(z.object({ text: line("Subject", 100) })).max(15, "At most 15 subjects"),
  }),
  faqs: z.object({ items: z.array(z.object({ question: line("Question", 200), answer: line("Answer", 2000) })).max(40, "At most 40 questions") }),
  policies: z.object({ returns: optional(20000), privacy: optional(20000), terms: optional(20000), careIntro: optional(300), care: optional(20000), delivery: optional(5000), giftCards: optional(20000), careers: optional(20000) }),
});
export type StoreContent = z.infer<typeof StoreContentSchema>;
export type StoreContentSection = keyof StoreContent;

export const UpdateStoreContentSchema = StoreContentSchema.partial()
  .strict()
  .refine((c) => Object.values(c).some((v) => v !== undefined), { message: "Provide at least one section" });

/** Shown until the admin changes a section. */
export const DEFAULT_STORE_CONTENT: StoreContent = {
  brand: { logo: "/images/figma/logo.png", logoBox: true, favicon: "", initials: "SJ", adminName: "Sawariya Admin", footerMark: true },
  theme: {
    gold: "#caa15e",
    goldDark: "#8b6528",
    goldLight: "#e8c792",
    ink: "#221517",
    inkDeep: "#180e10",
    inkSoft: "#2e1c1f",
    cream: "#f8f3ea",
    parchment: "#f5ebd7",
    sand: "#ebdcc9",
    headingFont: "Playfair Display",
    bodyFont: "Poppins",
  },
  seo: {
    title: "{brand} | Fine Handcrafted Jewellery",
    description: "Discover handcrafted gold, kundan, polki, diamond jewellery and bridal sets from master karigars.",
    items: [
      { id: "products", title: "Shop Jewellery", description: "Browse necklaces, bangles, earrings, rings and bridal sets from {brand}." },
      { id: "flashSale", title: "Flash Sale", description: "Limited-time offers on handpicked pieces from {brand}." },
      { id: "blogs", title: "Journal", description: "Jewellery guides, care tips and styling insights from {brand}." },
      { id: "about", title: "Our Story", description: "{brand} brings together master artisans and modern design to make luxury accessible to every woman." },
      { id: "contact", title: "Contact", description: "Get in touch with the {brand} concierge for consultations and order support." },
      { id: "faqs", title: "FAQs", description: "Answers about payments, shipping charges, order tracking and your account." },
      { id: "shipping", title: "Shipping", description: "Shipping charges and order tracking at {brand}." },
      { id: "returns", title: "Returns", description: "Returns and refunds information for {brand} orders." },
      { id: "privacy", title: "Privacy Policy", description: "Privacy information for {brand} customers." },
      { id: "terms", title: "Terms & Conditions", description: "Terms of use for the {brand} store." },
      { id: "care", title: "Jewellery Care", description: "Care guidance for your {brand} pieces." },
      { id: "giftCards", title: "Gift Cards", description: "Gift cards at {brand}." },
      { id: "careers", title: "Careers", description: "Careers at {brand}." },
    ],
  },
  home: {
    items: [
      { id: "hero", show: true, eyebrow: "", heading: "" },
      { id: "trust", show: true, eyebrow: "", heading: "" },
      { id: "categories", show: true, eyebrow: "SHOP BY CATEGORY", heading: "Shop by Category" },
      { id: "banner", show: true, eyebrow: "", heading: "" },
      { id: "curated", show: true, eyebrow: "CURATED COLLECTIONS", heading: "Curated for you" },
      { id: "arrivals", show: true, eyebrow: "JUST IN", heading: "New arrivals" },
      { id: "occasions", show: true, eyebrow: "SHOP BY OCCASION", heading: "Find your look" },
      { id: "prices", show: true, eyebrow: "SHOP BY BUDGET", heading: "Gifts for every budget" },
      { id: "loved", show: true, eyebrow: "BESTSELLERS", heading: "Most loved" },
      { id: "sale", show: true, eyebrow: "FESTIVE SALE", heading: "Festive Sale" },
      { id: "story", show: true, eyebrow: "", heading: "" },
      { id: "brands", show: true, eyebrow: "OUR BRANDS", heading: "Shop by brand" },
      { id: "bridal", show: true, eyebrow: "", heading: "" },
      { id: "reviews", show: true, eyebrow: "REVIEWS", heading: "Loved by our customers" },
      { id: "testimonials", show: true, eyebrow: "TESTIMONIALS", heading: "What they say" },
      { id: "journal", show: true, eyebrow: "THE JOURNAL", heading: "Stories & styling tips" },
      { id: "instagram", show: true, eyebrow: "", heading: "" },
    ],
  },
  curated: {
    items: [
      { url: "/products?category=necklaces", image: "/images/figma/curated-large.png", tag: "Swarnika", title: "Swarnika", text: "Statement necklaces for the modern bride" },
      { url: "/products?category=earrings", image: "/images/figma/curated-top-right.png", tag: "Taara", title: "Taara", text: "Earrings for everyday elegance" },
      { url: "/products?category=bangles", image: "/images/figma/curated-bottom-right.png", tag: "Kangan", title: "Kangan", text: "Stacked bangles for the festive season" },
    ],
  },
  occasions: {
    items: [
      { url: "/products?maxPrice=1500", image: "/images/figma/occasion-everyday.png", tag: "Everyday", title: "Everyday", text: "Minimal pieces for daily wear" },
      { url: "/products?sale=true", image: "/images/figma/occasion-festive.png", tag: "Party & Festive", title: "Party & Festive", text: "Statement pieces for celebrations" },
      { url: "/products?category=bridal-sets", image: "/images/figma/occasion-bridal.png", tag: "Bridal", title: "Bridal", text: "Heirloom pieces for the big day" },
    ],
  },
  bridal: {
    image: "/images/figma/bridal-banner.png",
    badge: "The Bridal Edit",
    heading: "Every Ritual,\nBeautifully\nAdorned",
    button: "Explore Bridal",
    buttonUrl: "/products?category=bridal-sets",
    secondButton: "Book a Stylist",
    secondUrl: "/contact",
  },
  saleBand: { text: "Limited period offer on select designs.", button: "Shop the Sale" },
  catalogAll: { eyebrow: "ALL JEWELLERY", title: "Shop Jewellery", tagline: "Everything from everyday pieces to bridal sets.", image: "/images/figma/hero.png" },
  catalogSale: { eyebrow: "FESTIVE SALE", title: "Festive Sale", tagline: "Limited period offers on select designs.", image: "/images/figma/hero.png" },
  flashPage: { heading: "Exclusive Jewellery at Exceptional Prices", text: "Limited-time offers on handpicked pieces. Prices revert when the timer ends." },
  blogPage: { badge: "The Jewellery Journal", heading: "Guides & Stories from the Atelier", text: "Gemstone education, goldsmithing heritage and fine jewellery styling insights." },
  sizes: {
    category: "bangles",
    heading: "Not sure of your size?",
    guideTitle: "Find your bangle size",
    guideText:
      "- Bring your thumb and little finger together and measure across the widest part of your closed hand.\n- Or measure the inner diameter of a bangle that already fits you comfortably, and match it below.",
    items: [
      { size: "2.2", cm: "5.4 cm", inch: "2 1/8 in" },
      { size: "2.4", cm: "5.7 cm", inch: "2 1/4 in" },
      { size: "2.6", cm: "6.0 cm", inch: "2 3/8 in" },
      { size: "2.8", cm: "6.4 cm", inch: "2 1/2 in" },
    ],
  },
  auth: {
    loginTitle: "Client Portal Sign In",
    loginText: "Access your orders, wishlist and saved addresses.",
    registerTitle: "Create your account",
    registerText: "Join {brand} to track orders and save your favourites.",
  },
  newsletter: { placeholder: "Enter your email address", button: "Subscribe" },
  announcement: { text: "Free Shipping above {free}" },
  whatsapp: {
    show: true,
    number: "",
    message: "Hi! I have a question about your jewellery.",
    productMessage: "Hi! I'm interested in {product}: {link}",
  },
  prices: {
    items: [
      // Neighbouring ranges share their edge (the filter includes both ends), so no price falls between cards.
      { title: "Under ₹1,000", text: "Everyday sparkle", min: "", max: "1000" },
      { title: "₹1,000 – ₹2,000", text: "Thoughtful gifts", min: "1000", max: "2000" },
      { title: "₹2,000 – ₹3,000", text: "Festive favourites", min: "2000", max: "3000" },
      { title: "₹3,000 & above", text: "Statement pieces", min: "3000", max: "" },
    ],
  },
  trust: {
    items: [
      { title: "Free Shipping", text: "above {free}" },
      { title: "Easy 7-Day Returns", text: "hassle-free exchange" },
      { title: "Anti-Tarnish", text: "skin-safe finish" },
      { title: "Secure Payments", text: "UPI, Cards, COD" },
    ],
  },
  product: { items: [{ text: "Free shipping above {free}" }, { text: "7-Day Easy Returns" }, { text: "Secure Payments" }] },
  story: {
    image: "/images/figma/brand-story.png",
    eyebrow: "OUR STORY",
    heading: "Heirloom Craft, Everyday Price",
    text: "Sawariya Jewels brings together master artisans and modern design to make luxury accessible to every woman. We believe in timeless pieces that feel like family heirlooms, without the heavy price tag.",
    items: [
      { value: "2L+", label: "Happy Customers" },
      { value: "3,000+", label: "Designs" },
      { value: "4.8★", label: "Rating" },
    ],
  },
  testimonials: {
    items: [
      { name: "Aisha Khan", city: "Mumbai", avatar: "/images/figma/testimonial-1.png", quote: "The quality is exceptional and the designs feel truly heirloom. I wore the Swarnika necklace for my cousin's wedding and received so many compliments." },
      { name: "Priya Nair", city: "Bangalore", avatar: "/images/figma/testimonial-2.png", quote: "The everyday collection is perfect for work. The pieces are light, elegant and affordable without compromising on quality." },
      { name: "Riya Sharma", city: "Delhi", avatar: "/images/figma/testimonial-3.png", quote: "The bridal consultation was seamless. They helped me find the perfect maang tikka to match my lehenga without any pressure." },
    ],
  },
  instagram: {
    eyebrow: "#SAWARIYAMOMENTS",
    heading: "Follow us",
    items: [1, 2, 3, 4].map((n) => ({ image: `/images/figma/insta-${n}.png` })),
  },
  contact: {
    badge: "Jewellery Concierge",
    heading: "Private Client Services & Consultation",
    text: "Whether you desire a custom solitaire ring, a bespoke bridal set, or guidance on an heirloom, our team is at your service.",
    panelTitle: "Visit Our Salon",
    panelText: "Schedule a private appointment to experience the collection in person.",
    address: "42, Johari Palace, Near City Palace, Jaipur, Rajasthan 302001",
    hours: "Monday – Saturday: 10:30 AM – 8:00 PM IST",
    formTitle: "Schedule a Consultation or Inquiry",
    items: [
      { text: "Bespoke Bridal Jewellery Consultation" },
      { text: "Solitaire Diamond Engagement Ring Customization" },
      { text: "Antique 22K Gold Temple Heirloom Commission" },
      { text: "Private Video Showcase Booking" },
      { text: "Order Verification & Delivery Status" },
    ],
  },
  faqs: {
    items: [
      { question: "Which payment methods do you accept?", answer: "You can pay online through Razorpay or choose Cash on Delivery (COD) at checkout." },
      { question: "How much does shipping cost?", answer: "All charges are listed on the [Shipping](/shipping) page." },
      { question: "How do I track my order?", answer: "Visit [Track Order](/order-track) to check the status of your order." },
      { question: "How do I create an account?", answer: "You can [register here](/register). If you already have an account, [sign in](/login)." },
      { question: "How do I save items to a wishlist?", answer: "Sign in and save products you like. You can view them any time in your [wishlist](/account/wishlist)." },
      { question: "Something else?", answer: "Please [contact us](/contact) and we will help." },
    ],
  },
  policies: {
    returns: "",
    privacy: "",
    terms: "",
    careIntro: "Our pieces are hand-crafted by skilled artisans.",
    care: "",
    delivery: "",
    giftCards: "Gift cards are not available yet. For questions please [contact us](/contact).",
    careers: "There are no openings listed at the moment. If you would like to get in touch with us, please [contact us](/contact).",
  },
};

/** Saved sections over the defaults. A section that no longer fits the schema falls back to its default. */
export function mergeStoreContent(saved: unknown): StoreContent {
  const data = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_STORE_CONTENT) as StoreContentSection[]) {
    const standard = DEFAULT_STORE_CONTENT[key];
    const stored = data[key];
    // Fields added after the section was saved start with their standard text.
    const parsed = StoreContentSchema.shape[key].safeParse(stored && typeof stored === "object" ? { ...standard, ...stored } : stored);
    result[key] = parsed.success ? parsed.data : standard;
  }
  // Fixed lists: rows added later go right after the row they follow in the standard order
  // (or first when nothing before them is saved), so a saved order keeps its shape.
  for (const key of ["home", "seo"] as const) {
    const section = result[key] as { items: { id: string }[] };
    const items = [...section.items];
    const standard = DEFAULT_STORE_CONTENT[key].items as { id: string }[];
    standard.forEach((row, index) => {
      if (items.some((r) => r.id === row.id)) return;
      const before = standard.slice(0, index).reverse().find((r) => items.some((i) => i.id === r.id));
      items.splice(before ? items.findIndex((i) => i.id === before.id) + 1 : 0, 0, row);
    });
    result[key] = { ...section, items };
  }
  return result as StoreContent;
}
