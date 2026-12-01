import type { StoreContentSection } from "@ecommerce/shared-types";

export interface ContentField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "image";
  rows?: number;
  hint?: string;
}

export interface ContentSection {
  key: StoreContentSection;
  title: string;
  description: string;
  fields?: ContentField[];
  /** A list kept in `items`. */
  list?: { noun: string; max: number; fields: ContentField[] };
}

const FREE = "Write {free} where the free-shipping amount of your shipping rules should appear.";
const FORMAT = "Each line is a paragraph. Start a line with ## for a heading or - for a list. Links: [text](/page). Empty = “being finalised”.";
const policy = (name: string, label: string, rows = 8): ContentField => ({ name, label, type: "textarea", rows, hint: FORMAT });

/** What the Store content page offers for editing, in order. */
export const CONTENT_SECTIONS: ContentSection[] = [
  { key: "announcement", title: "Announcement bar", description: "The strip above the header. Empty hides it.", fields: [{ name: "text", label: "Text", hint: FREE }] },
  {
    key: "trust",
    title: "Home page: why shop with us",
    description: `Points below the slider. ${FREE}`,
    list: { noun: "point", max: 4, fields: [{ name: "title", label: "Title" }, { name: "text", label: "Text" }] },
  },
  { key: "product", title: "Product page: promises", description: `Shown under the buy buttons and in Shipping & Returns. ${FREE}`, list: { noun: "point", max: 4, fields: [{ name: "text", label: "Text" }] } },
  {
    key: "story",
    title: "Our story",
    description: "Home page and About page. Only state numbers that are true.",
    fields: [
      { name: "image", label: "Photo", type: "image" },
      { name: "eyebrow", label: "Small heading" },
      { name: "heading", label: "Heading" },
      { name: "text", label: "Text", type: "textarea", rows: 4 },
    ],
    list: { noun: "number", max: 4, fields: [{ name: "value", label: "Number" }, { name: "label", label: "Label" }] },
  },
  {
    key: "testimonials",
    title: "Testimonials",
    description: "Home page. Use real customer quotes only. An empty list hides the section.",
    list: {
      noun: "testimonial",
      max: 12,
      fields: [
        { name: "name", label: "Name" },
        { name: "city", label: "City" },
        { name: "quote", label: "Quote", type: "textarea", rows: 3 },
        { name: "avatar", label: "Photo", type: "image" },
      ],
    },
  },
  {
    key: "instagram",
    title: "Instagram photos",
    description: "Home page. They open the Instagram link set under Footer. An empty list hides the section.",
    fields: [{ name: "eyebrow", label: "Small heading" }, { name: "heading", label: "Heading" }],
    list: { noun: "photo", max: 8, fields: [{ name: "image", label: "Photo", type: "image" }] },
  },
  {
    key: "contact",
    title: "Contact page",
    description: "Phone and email come from Settings → General.",
    fields: [{ name: "address", label: "Shop address", type: "textarea", rows: 2 }, { name: "hours", label: "Opening hours" }],
  },
  {
    key: "faqs",
    title: "FAQs",
    description: "Links: [text](/page).",
    list: { noun: "question", max: 40, fields: [{ name: "question", label: "Question" }, { name: "answer", label: "Answer", type: "textarea", rows: 3 }] },
  },
  {
    key: "policies",
    title: "Policies and information pages",
    description: "Text of the pages linked in the footer.",
    fields: [policy("returns", "Returns and refunds"), policy("privacy", "Privacy policy"), policy("terms", "Terms & conditions"), policy("care", "Jewellery care"), policy("delivery", "Delivery times (Shipping page)", 4)],
  },
];
