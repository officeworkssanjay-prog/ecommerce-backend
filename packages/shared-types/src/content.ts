import { z } from "zod";
import { ImageUrlSchema } from "./auth";

/** Texts and pictures of the store that the admin edits (Admin → Store content). */
const line = (label: string, max: number) => z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);
const optional = (max: number) => z.string().trim().max(max, `Must be at most ${max} characters`).default("");
const picture = ImageUrlSchema.default("");
const requiredPicture = z.string({ required_error: "Image is required" }).trim().min(1, "Image is required").pipe(ImageUrlSchema);

/** A text containing this shows the free-shipping amount from the shipping rules; it is hidden when there is none. */
export const FREE_SHIPPING_TOKEN = "{free}";

export const StoreContentSchema = z.object({
  announcement: z.object({ text: optional(120) }),
  trust: z.object({ items: z.array(z.object({ title: line("Title", 40), text: optional(60) })).max(4, "At most 4 points") }),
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
  contact: z.object({ address: optional(300), hours: optional(120) }),
  faqs: z.object({ items: z.array(z.object({ question: line("Question", 200), answer: line("Answer", 2000) })).max(40, "At most 40 questions") }),
  policies: z.object({ returns: optional(20000), privacy: optional(20000), terms: optional(20000), care: optional(20000), delivery: optional(5000) }),
});
export type StoreContent = z.infer<typeof StoreContentSchema>;
export type StoreContentSection = keyof StoreContent;

export const UpdateStoreContentSchema = StoreContentSchema.partial()
  .strict()
  .refine((c) => Object.values(c).some((v) => v !== undefined), { message: "Provide at least one section" });

/** Shown until the admin changes a section. */
export const DEFAULT_STORE_CONTENT: StoreContent = {
  announcement: { text: "Free Shipping above {free}" },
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
  contact: { address: "42, Johari Palace, Near City Palace, Jaipur, Rajasthan 302001", hours: "Monday – Saturday: 10:30 AM – 8:00 PM IST" },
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
  policies: { returns: "", privacy: "", terms: "", care: "", delivery: "" },
};

/** Saved sections over the defaults. A section that no longer fits the schema falls back to its default. */
export function mergeStoreContent(saved: unknown): StoreContent {
  const data = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_STORE_CONTENT) as StoreContentSection[]) {
    const parsed = StoreContentSchema.shape[key].safeParse(data[key]);
    result[key] = parsed.success ? parsed.data : DEFAULT_STORE_CONTENT[key];
  }
  return result as StoreContent;
}
