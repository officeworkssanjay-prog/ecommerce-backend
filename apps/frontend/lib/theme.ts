import type { CSSProperties } from "react";
import { Cormorant_Garamond, Geist_Mono, Inter, Lato, Lora, Marcellus, Playfair_Display, Poppins } from "next/font/google";
import type { StoreContent } from "@ecommerce/shared-types";

const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["300", "400", "500", "600", "700"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });
// The alternatives are only downloaded by visitors when the admin has chosen them.
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["400", "600", "700"], preload: false });
const lora = Lora({ variable: "--font-lora", subsets: ["latin"], preload: false });
const marcellus = Marcellus({ variable: "--font-marcellus", subsets: ["latin"], weight: "400", preload: false });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });
const lato = Lato({ variable: "--font-lato", subsets: ["latin"], weight: ["300", "400", "700"], preload: false });

export const fontClasses = [poppins, geistMono, playfair, cormorant, lora, marcellus, inter, lato].map((f) => f.variable).join(" ");

type Theme = StoreContent["theme"];
const HEADING: Record<Theme["headingFont"], string> = { "Playfair Display": "--font-playfair", "Cormorant Garamond": "--font-cormorant", Lora: "--font-lora", Marcellus: "--font-marcellus" };
const BODY: Record<Theme["bodyFont"], string> = { Poppins: "--font-poppins", Inter: "--font-inter", Lato: "--font-lato" };

/** The admin's colours and fonts as CSS variables; they replace the values in globals.css. */
export function themeStyle(theme: Theme): CSSProperties {
  return {
    "--color-gold": theme.gold,
    "--color-gold-dark": theme.goldDark,
    "--color-gold-light": theme.goldLight,
    "--color-ink": theme.ink,
    "--color-ink-deep": theme.inkDeep,
    "--color-ink-soft": theme.inkSoft,
    "--color-cream": theme.cream,
    "--color-parchment": theme.parchment,
    "--color-sand": theme.sand,
    "--store-heading": `var(${HEADING[theme.headingFont]})`,
    "--store-body": `var(${BODY[theme.bodyFont]})`,
  } as CSSProperties;
}
