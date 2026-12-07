import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import { FeedbackProvider } from "@/components/ui/Feedback";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CartDrawer } from "@/components/CartDrawer";
import { HideOnAdmin } from "@/components/HideOnAdmin";
import { WhatsAppButton } from "@/components/whatsapp/WhatsAppButton";
import { StoreProvider } from "@/context/StoreContext";
import { getNavigation } from "@/lib/navigation";
import { getStoreInfo } from "@/lib/storeContent";
import { fillText } from "@/lib/storeText";
import { fontClasses, themeStyle } from "@/lib/theme";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getStoreInfo();
  const { seo, brand } = store.content;
  return {
    title: { default: fillText(seo.title, store) || store.siteName, template: `%s | ${store.siteName}` },
    description: fillText(seo.description, store) || undefined,
    icons: { icon: brand.favicon || "/favicon.ico" },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [navigation, store] = await Promise.all([getNavigation(), getStoreInfo()]);
  return (
    <html lang="en" className={`${fontClasses} h-full antialiased`} style={themeStyle(store.content.theme)}>
      <body className="flex min-h-full flex-col bg-cream text-ink">
        <StoreProvider value={store}>
          <AuthProvider>
            <CartProvider>
              <FeedbackProvider>
                <HideOnAdmin>
                  <AnnouncementBar />
                  <Navbar items={navigation.header} />
                </HideOnAdmin>
                <main className="page-main flex flex-1 flex-col">{children}</main>
                <HideOnAdmin>
                  <CartDrawer />
                  <WhatsAppButton />
                  <Footer {...navigation.footer} />
                </HideOnAdmin>
              </FeedbackProvider>
            </CartProvider>
          </AuthProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
