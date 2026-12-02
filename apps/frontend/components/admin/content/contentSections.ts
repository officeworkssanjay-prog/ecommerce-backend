import { BODY_FONTS, HEADING_FONTS } from "@ecommerce/shared-types";
import type { StoreContentSection } from "@ecommerce/shared-types";

export interface ContentField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "image" | "checkbox" | "color" | "select" | "category";
  rows?: number;
  hint?: string;
  options?: readonly string[];
  /** Fixed lists: only the rows with these ids have this field. */
  only?: string[];
}

export interface ContentSection {
  key: StoreContentSection;
  title: string;
  description: string;
  fields?: ContentField[];
  /** A list kept in `items`. A fixed list has set rows (named by id) that can only be edited, and moved when `sortable`. */
  list?: { noun: string; max: number; fields: ContentField[]; fixed?: Record<string, string>; sortable?: boolean };
  /** Offers to put the standard values back. */
  resettable?: boolean;
}

const FREE = "{free} is replaced by the free-shipping amount of your shipping rules.";
const BRAND = "{brand} is replaced by the site name (Settings).";
const FORMAT = "Each line is a paragraph. Start a line with ## for a heading or - for a list. Links: [text](/page).";
const PENDING = `${FORMAT} Empty = “being finalised”.`;
const policy = (name: string, label: string, hint = PENDING, rows = 8): ContentField => ({ name, label, type: "textarea", rows, hint });
const image = (name: string, label: string, hint?: string): ContentField => ({ name, label, type: "image", hint });
const color = (name: string, label: string, hint?: string): ContentField => ({ name, label, type: "color", hint });
const EYEBROW: ContentField = { name: "eyebrow", label: "Small heading" };
const LINK_HINT = "A site path such as /products, or a full URL";
const cardFields: ContentField[] = [
  image("image", "Photo"),
  { name: "title", label: "Title" },
  { name: "tag", label: "Label on the photo" },
  { name: "text", label: "Text" },
  { name: "url", label: "Link", hint: LINK_HINT },
];
const listBanner = (name: string): ContentField[] => [EYEBROW, { name: "title", label: "Heading" }, { name: "tagline", label: "Text" }, image("image", `${name} photo`)];

/** The Store content page, tab by tab. */
export const CONTENT_GROUPS: { id: string; label: string; sections: ContentSection[] }[] = [
  {
    id: "brand",
    label: "Logo & colours",
    sections: [
      {
        key: "brand",
        title: "Logo and name",
        description: "The store name itself is under Settings → Site name.",
        resettable: true,
        fields: [
          image("logo", "Logo", "Shown in the header. Empty shows the site name."),
          { name: "logoBox", label: "White box behind the logo", type: "checkbox" },
          image("favicon", "Browser-tab icon", "A small square image, e.g. 64 × 64 PNG. Empty uses the standard icon."),
          { name: "initials", label: "Initials on sign-in pages", hint: "Empty hides the badge" },
          { name: "adminName", label: "Admin panel name" },
          { name: "footerMark", label: "Ring beside the name in the footer", type: "checkbox" },
        ],
      },
      {
        key: "theme",
        title: "Colours and fonts",
        description: "Used on the whole store and the admin panel. Combinations that cannot be read are refused.",
        resettable: true,
        fields: [
          color("gold", "Accent", "Buttons and highlights"),
          color("goldDark", "Dark accent", "Links and small headings on light backgrounds"),
          color("goldLight", "Light accent", "Highlights on dark backgrounds"),
          color("ink", "Text and header"),
          color("inkDeep", "Darkest background"),
          color("inkSoft", "Soft dark background"),
          color("cream", "Page background"),
          color("parchment", "Soft background"),
          color("sand", "Lines and borders"),
          { name: "headingFont", label: "Heading font", type: "select", options: HEADING_FONTS },
          { name: "bodyFont", label: "Text font", type: "select", options: BODY_FONTS },
        ],
      },
      { key: "announcement", title: "Announcement bar", description: "The strip above the header. Empty hides it.", fields: [{ name: "text", label: "Text", hint: FREE }] },
      { key: "newsletter", title: "Newsletter field in the footer", description: "Its heading and text are under Footer.", fields: [{ name: "placeholder", label: "Hint inside the field" }, { name: "button", label: "Button text" }] },
    ],
  },
  {
    id: "home",
    label: "Home page",
    sections: [
      {
        key: "home",
        title: "Sections of the home page",
        description: "Switch sections on or off and move them. Slides are under Hero sliders, the banner under Banners. New arrivals and Shop by brand show products and brands marked that way; Customer reviews show approved 4–5 star reviews; Journal shows the latest articles. Each hides itself while it has nothing to show.",
        resettable: true,
        list: {
          noun: "section",
          max: 17,
          sortable: true,
          fixed: {
            hero: "Slider",
            trust: "Why shop with us",
            categories: "Categories",
            banner: "Banner",
            curated: "Curated cards",
            arrivals: "New arrivals",
            occasions: "Occasion cards",
            prices: "Shop by price",
            loved: "Best sellers",
            sale: "Flash sale countdown",
            story: "Our story",
            brands: "Shop by brand",
            bridal: "Large photo banner",
            reviews: "Customer reviews",
            testimonials: "Testimonials",
            journal: "Journal articles",
            instagram: "Instagram photos",
          },
          fields: [
            { name: "show", label: "Show this section", type: "checkbox" },
            { ...EYEBROW, only: ["categories", "curated", "arrivals", "occasions", "prices", "loved", "sale", "brands", "reviews", "testimonials", "journal"] },
            { name: "heading", label: "Heading", only: ["categories", "curated", "arrivals", "occasions", "prices", "loved", "sale", "brands", "reviews", "testimonials", "journal"] },
          ],
        },
      },
      { key: "trust", title: "Why shop with us", description: `Points below the slider. ${FREE}`, list: { noun: "point", max: 4, fields: [{ name: "title", label: "Title" }, { name: "text", label: "Text" }] } },
      {
        key: "prices",
        title: "Shop by price",
        description: "Each card opens the products in its price range. Leave the lowest or highest price empty for no limit. No cards hides the section.",
        list: {
          noun: "card",
          max: 4,
          fields: [
            { name: "title", label: "Title", hint: "e.g. Under ₹999" },
            { name: "text", label: "Text" },
            { name: "min", label: "Lowest price", hint: "Whole number, empty for no limit" },
            { name: "max", label: "Highest price", hint: "Whole number, empty for no limit" },
          ],
        },
      },
      { key: "curated", title: "Curated cards", description: "The first card is shown large. No cards hides the section.", list: { noun: "card", max: 3, fields: cardFields } },
      { key: "occasions", title: "Occasion cards", description: "No cards hides the section.", list: { noun: "card", max: 6, fields: cardFields } },
      { key: "saleBand", title: "Flash sale countdown", description: "Shown while a flash sale runs.", fields: [{ name: "text", label: "Text" }, { name: "button", label: "Button text" }] },
      {
        key: "bridal",
        title: "Large photo banner",
        description: "The first line of the heading is white, the next lines use the accent colour.",
        fields: [
          image("image", "Photo"),
          { name: "badge", label: "Label" },
          { name: "heading", label: "Heading", type: "textarea", rows: 3 },
          { name: "button", label: "Button text", hint: "Empty hides the button" },
          { name: "buttonUrl", label: "Button link", hint: LINK_HINT },
          { name: "secondButton", label: "Second button text", hint: "Empty hides the button" },
          { name: "secondUrl", label: "Second button link", hint: LINK_HINT },
        ],
      },
      {
        key: "story",
        title: "Our story",
        description: "Home page and About page. Only state numbers that are true.",
        fields: [image("image", "Photo"), EYEBROW, { name: "heading", label: "Heading" }, { name: "text", label: "Text", type: "textarea", rows: 4 }],
        list: { noun: "number", max: 4, fields: [{ name: "value", label: "Number" }, { name: "label", label: "Label" }] },
      },
      {
        key: "testimonials",
        title: "Testimonials",
        description: "Use real customer quotes only. An empty list hides the section.",
        list: { noun: "testimonial", max: 12, fields: [{ name: "name", label: "Name" }, { name: "city", label: "City" }, { name: "quote", label: "Quote", type: "textarea", rows: 3 }, image("avatar", "Photo")] },
      },
      {
        key: "instagram",
        title: "Instagram photos",
        description: "They open the Instagram link set under Footer. An empty list hides the section.",
        fields: [EYEBROW, { name: "heading", label: "Heading" }],
        list: { noun: "photo", max: 8, fields: [image("image", "Photo")] },
      },
    ],
  },
  {
    id: "shop",
    label: "Shop pages",
    sections: [
      {
        key: "whatsapp",
        title: "WhatsApp button",
        description: "A round WhatsApp button in the corner of every store page (not at checkout). It stays hidden while the number is empty.",
        fields: [
          { name: "show", label: "Show the WhatsApp button", type: "checkbox" },
          { name: "number", label: "WhatsApp number", hint: "With the country code, e.g. +91 98765 43210" },
          { name: "message", label: "Message", type: "textarea", rows: 2, hint: "Typed in for the shopper when they open the chat" },
          { name: "productMessage", label: "Message on a product page", type: "textarea", rows: 2, hint: "{product} becomes the product name and {link} the page link. Empty uses the message above." },
        ],
      },
      { key: "catalogAll", title: "All products page", description: "Banner of the full product list. Category banners are under Categories.", fields: listBanner("Banner") },
      { key: "catalogSale", title: "Sale page", description: "Banner of the Sale list.", fields: listBanner("Banner") },
      { key: "flashPage", title: "Flash sale page", description: "Shown while a flash sale runs.", fields: [{ name: "heading", label: "Heading" }, { name: "text", label: "Text" }] },
      { key: "product", title: "Product page: promises", description: `Shown under the buy buttons and in Shipping & Returns. ${FREE}`, list: { noun: "point", max: 4, fields: [{ name: "text", label: "Text" }] } },
      {
        key: "sizes",
        title: "Size guide",
        description: "Shown for one category. No sizes hides the guide.",
        fields: [
          { name: "category", label: "Category", type: "category" },
          { name: "heading", label: "Question above the list" },
          { name: "guideTitle", label: "Guide heading" },
          { name: "guideText", label: "Guide text", type: "textarea", rows: 4, hint: FORMAT },
        ],
        list: { noun: "size", max: 20, fields: [{ name: "size", label: "Size" }, { name: "cm", label: "Inner diameter" }, { name: "inch", label: "Inches" }] },
      },
      {
        key: "auth",
        title: "Sign in and register",
        description: BRAND,
        fields: [{ name: "loginTitle", label: "Sign-in heading" }, { name: "loginText", label: "Sign-in text" }, { name: "registerTitle", label: "Register heading" }, { name: "registerText", label: "Register text" }],
      },
    ],
  },
  {
    id: "pages",
    label: "Information pages",
    sections: [
      {
        key: "contact",
        title: "Contact page",
        description: "Phone, email and map link come from Settings → General.",
        fields: [
          { name: "badge", label: "Label" },
          { name: "heading", label: "Heading" },
          { name: "text", label: "Text", type: "textarea", rows: 2 },
          { name: "panelTitle", label: "Shop panel heading" },
          { name: "panelText", label: "Shop panel text" },
          { name: "address", label: "Shop address", type: "textarea", rows: 2 },
          { name: "hours", label: "Opening hours" },
          { name: "formTitle", label: "Form heading" },
        ],
        list: { noun: "subject", max: 15, fields: [{ name: "text", label: "Subject" }] },
      },
      { key: "faqs", title: "FAQs", description: "Links: [text](/page).", list: { noun: "question", max: 40, fields: [{ name: "question", label: "Question" }, { name: "answer", label: "Answer", type: "textarea", rows: 3 }] } },
      { key: "blogPage", title: "Blog page", description: "Banner above the posts.", fields: [{ name: "badge", label: "Label" }, { name: "heading", label: "Heading" }, { name: "text", label: "Text" }] },
      {
        key: "policies",
        title: "Policies and information pages",
        description: "Text of the pages linked in the footer.",
        fields: [
          policy("returns", "Returns and refunds"),
          policy("privacy", "Privacy policy"),
          policy("terms", "Terms & conditions"),
          { name: "careIntro", label: "Jewellery care: introduction", type: "textarea", rows: 2 },
          policy("care", "Jewellery care"),
          policy("delivery", "Delivery times (Shipping page)", PENDING, 4),
          policy("giftCards", "Gift cards", PENDING, 4),
          policy("careers", "Careers", PENDING, 4),
        ],
      },
    ],
  },
  {
    id: "seo",
    label: "Search engines",
    sections: [
      {
        key: "seo",
        title: "Titles and descriptions",
        description: `Browser-tab titles and the texts shown by Google. ${BRAND} Products have their own under Products.`,
        resettable: true,
        fields: [{ name: "title", label: "Home page title" }, { name: "description", label: "Home page description", type: "textarea", rows: 2 }],
        list: {
          noun: "page",
          max: 13,
          fixed: {
            products: "Products",
            flashSale: "Flash sale",
            blogs: "Blog",
            about: "About",
            contact: "Contact",
            faqs: "FAQs",
            shipping: "Shipping",
            returns: "Returns",
            privacy: "Privacy policy",
            terms: "Terms & conditions",
            care: "Jewellery care",
            giftCards: "Gift cards",
            careers: "Careers",
          },
          fields: [{ name: "title", label: "Title" }, { name: "description", label: "Description", type: "textarea", rows: 2 }],
        },
      },
    ],
  },
];
