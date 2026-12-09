import { Request, Response } from "express";
import { prisma, Prisma } from "@ecommerce/database";
import crypto from "crypto";
import { ProductFilterInput, mergeStoreContent } from "@ecommerce/shared-types";
import { env } from "../config/env";
import { AppError } from "../utils/errors";
import { deliveryCheck } from "../services/delivery-check.service";
import { findPlace } from "../services/pincode-place.service";
import { SalePrice, activeSalePrices, withSalePrice } from "../services/flash-sale.service";
import { effectivePriceCents } from "../services/pricing.service";
import { correctSpelling, searchWhere } from "../services/search.service";
import { publicSubject } from "../services/password-reset.service";

/** Options in the order the admin arranged them. */
const OPTION_ORDER = [{ createdAt: "asc" as const }, { name: "asc" as const }];
const VARIANTS = { orderBy: OPTION_ORDER, include: { items: { orderBy: OPTION_ORDER } } };

/** The offer price applies right now. Same rule as effectivePriceCents, as a database filter. */
const offerActive = (now: Date): Prisma.ProductWhereInput => ({
  offerPrice: { not: null },
  AND: [
    { OR: [{ offerStartDate: null }, { offerStartDate: { lte: now } }] },
    { OR: [{ offerEndDate: null }, { offerEndDate: { gte: now } }] },
  ],
});

const offerInactive = (now: Date): Prisma.ProductWhereInput => ({
  OR: [{ offerPrice: null }, { offerStartDate: { gt: now } }, { offerEndDate: { lt: now } }],
});

const listInclude = {
  category: { select: { name: true, slug: true } },
  brand: { select: { name: true, slug: true } },
  variants: VARIANTS,
} satisfies Prisma.ProductInclude;

/** One page of matches ordered by the price charged now. Prisma can't order by that, so ids are sorted here. */
async function findProductsByPrice(where: Prisma.ProductWhereInput, dir: 1 | -1, now: Date, sale: Map<string, SalePrice>, page: number, limit: number) {
  const rows = await prisma.product.findMany({
    where,
    select: { id: true, price: true, offerPrice: true, offerStartDate: true, offerEndDate: true, createdAt: true },
  });
  const ids = rows
    .map((p) => ({ id: p.id, cents: sale.get(p.id)?.cents ?? effectivePriceCents(p, now), created: p.createdAt.getTime() }))
    .sort((a, b) => dir * (a.cents - b.cents) || b.created - a.created || a.id.localeCompare(b.id))
    .slice((page - 1) * limit, page * limit)
    .map((p) => p.id);
  const found = await prisma.product.findMany({ where: { id: { in: ids } }, include: listInclude });
  const byId = new Map(found.map((p) => [p.id, p]));
  return { total: rows.length, products: ids.flatMap((id) => byId.get(id) ?? []) };
}

/** "Priya Sharma" -> "Priya S." */
function shortName(name: string) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

export class StorefrontController {
  /**
   * Homepage curated data payload
   */
  static async getHomeData(req: Request, res: Response) {
    try {
      const [sliders, categories, flashSale, brands, newArrivals, featuredProducts, bestSellers, sale, reviews, blogs] =
        await Promise.all([
          prisma.slider.findMany({
            where: { status: true },
            orderBy: { serial: "asc" },
          }),
          prisma.category.findMany({
            where: { status: true },
            include: {
              subCategories: {
                where: { status: true },
                include: { childCategories: { where: { status: true } } },
              },
            },
          }),
          prisma.flashSale.findFirst({
            where: {
              endDate: { gt: new Date() },
              showAtHome: true,
            },
            include: {
              products: {
                where: { status: true, showAtHome: true, product: { status: true } },
                include: {
                  product: {
                    include: {
                      variants: VARIANTS,
                    },
                  },
                },
              },
            },
          }),
          prisma.brand.findMany({
            where: { status: true, isFeatured: true },
            take: 12,
          }),
          prisma.product.findMany({
            where: { status: true, productType: "NEW_ARRIVAL" },
            include: { variants: VARIANTS },
            take: 8,
            orderBy: { createdAt: "desc" },
          }),
          prisma.product.findMany({
            where: { status: true, productType: "FEATURED_PRODUCT" },
            include: { variants: VARIANTS },
            take: 8,
          }),
          prisma.product.findMany({
            where: { status: true, productType: "BEST_PRODUCT" },
            include: { variants: VARIANTS, category: { select: { name: true, slug: true } } },
            take: 4,
            orderBy: { createdAt: "desc" },
          }),
          activeSalePrices(prisma, new Date()),
          // Approved 4 and 5 star reviews with some text, for "Loved by our customers".
          prisma.productReview.findMany({
            where: { status: true, rating: { gte: 4 }, review: { not: "" }, product: { status: true } },
            orderBy: { createdAt: "desc" },
            take: 6,
            select: {
              id: true,
              rating: true,
              review: true,
              createdAt: true,
              user: { select: { name: true, avatar: true } },
              product: { select: { name: true, slug: true, thumbImage: true } },
            },
          }),
          prisma.blog.findMany({
            where: { status: true },
            orderBy: { createdAt: "desc" },
            take: 3,
            select: { id: true, title: true, slug: true, image: true, description: true, createdAt: true, category: { select: { name: true } } },
          }),
        ]);
      const priced = <T extends Parameters<typeof withSalePrice>[0]>(list: T[]) => list.map((p) => withSalePrice(p, sale));

      return res.json({
        success: true,
        data: {
          sliders,
          categories,
          flashSale: flashSale && { ...flashSale, products: flashSale.products.map((i) => ({ ...i, product: withSalePrice(i.product, sale) })) },
          brands,
          newArrivals: priced(newArrivals),
          featuredProducts: priced(featuredProducts),
          bestSellers: priced(bestSellers),
          // Shoppers see a first name and initial only ("Priya S."), never the full name.
          reviews: reviews.map(({ user, ...r }) => ({ ...r, author: shortName(user.name), avatar: user.avatar })),
          // Cards show a short excerpt, so the full article is not sent.
          blogs: blogs.map((b) => ({ ...b, description: b.description.slice(0, 300) })),
        },
      });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Search & Filter product catalog with server-side pagination
   */
  static async getProducts(req: Request, res: Response) {
    try {
      const query = req.query as unknown as ProductFilterInput; // validated by the route
      const { page, limit, sort, search, category, subCategory, childCategory, brand, minPrice, maxPrice, sale, size } = query;

      const now = new Date();
      const salePrices = await activeSalePrices(prisma, now);
      const onSale = [...salePrices.keys()];
      const and: Prisma.ProductWhereInput[] = [];
      const where: Prisma.ProductWhereInput = { status: true };

      if (category) {
        where.category = { slug: category };
      }
      if (subCategory) where.subCategory = { slug: subCategory };
      if (childCategory) where.childCategory = { slug: childCategory };

      if (brand) {
        where.brand = { slug: brand };
      }

      if (minPrice !== undefined || maxPrice !== undefined) {
        // Filters on the price actually charged: the offer price while the offer runs, else the list price
        const range = { gte: minPrice, lte: maxPrice };
        const inRange = onSale.filter((id) => {
          const price = salePrices.get(id)!.cents / 100;
          return price >= (minPrice ?? 0) && price <= (maxPrice ?? Infinity);
        });
        and.push({
          OR: [
            { id: { in: inRange } },
            {
              id: { notIn: onSale },
              OR: [{ AND: [offerActive(now), { offerPrice: range }] }, { AND: [offerInactive(now), { price: range }] }],
            },
          ],
        });
      }

      // "Sale": a valid offer price right now
      if (sale) and.push({ OR: [{ id: { in: onSale } }, offerActive(now)] });

      // e.g. bangle size "2.4": products offering that option in any variant group
      if (size) {
        where.variants = { some: { status: true, items: { some: { status: true, name: size, OR: [{ stock: null }, { stock: { gt: 0 } }] } } } };
      }

      const byPrice = sort === "price_low" || sort === "price_high";
      let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ createdAt: "desc" }, { id: "asc" }];
      // "recommended" / "popular" = most ordered first, newest as the tie-breaker
      if (sort === "recommended" || sort === "popular") orderBy = [{ orderProducts: { _count: "desc" } }, { createdAt: "desc" }, { id: "asc" }];

      const findPage = async (text?: string) => {
        const match: Prisma.ProductWhereInput = { ...where, AND: text ? [...and, ...searchWhere(text)] : and };
        if (byPrice) return findProductsByPrice(match, sort === "price_low" ? 1 : -1, now, salePrices, page, limit);
        const [total, products] = await Promise.all([
          prisma.product.count({ where: match }),
          prisma.product.findMany({ where: match, skip: (page - 1) * limit, take: limit, orderBy, include: listInclude }),
        ]);
        return { total, products };
      };
      let result = await findPage(search);
      // Nothing found: try again with misspelt words corrected
      let correctedSearch: string | null = null;
      if (search && result.total === 0) {
        const corrected = await correctSpelling(prisma, search);
        const retry = corrected ? await findPage(corrected) : null;
        if (retry && retry.total > 0) {
          result = retry;
          correctedSearch = corrected;
        }
      }
      const { total } = result;
      const products = result.products.map((p) => withSalePrice(p, salePrices));

      return res.json({
        success: true,
        data: {
          products,
          correctedSearch,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Single product details by slug with variants, gallery, reviews
   */
  static async getProductBySlug(req: Request, res: Response) {
    try {
      const { slug } = req.params;
      const product = await prisma.product.findUnique({
        where: { slug },
        include: {
          category: true,
          subCategory: true,
          childCategory: true,
          brand: true,
          variants: {
            where: { status: true },
            orderBy: OPTION_ORDER,
            include: {
              items: { where: { status: true }, orderBy: OPTION_ORDER },
            },
          },
          imageGallery: { orderBy: { createdAt: "asc" } },
          reviews: {
            where: { status: true },
            include: { user: { select: { name: true, avatar: true } } },
          },
        },
      });

      if (!product || !product.status) {
        return res.status(404).json({ success: false, message: "Product not found" });
      }

      return res.json({ success: true, data: withSalePrice(product, await activeSalePrices(prisma, new Date())) });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Active Flash Sale event and all featured sale products
   */
  static async getFlashSale(req: Request, res: Response) {
    try {
      const now = new Date();
      const flashSale = await prisma.flashSale.findFirst({
        where: { endDate: { gt: now } },
        include: {
          products: {
            where: { status: true, product: { status: true } },
            include: {
              product: {
                include: {
                  category: { select: { name: true, slug: true } },
                  brand: { select: { name: true, slug: true } },
                  variants: VARIANTS,
                },
              },
            },
          },
        },
      });

      if (!flashSale) return res.json({ success: true, data: null });
      const sale = await activeSalePrices(prisma, now);
      return res.json({ success: true, data: { ...flashSale, products: flashSale.products.map((i) => ({ ...i, product: withSalePrice(i.product, sale) })) } });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Complete Category Hierarchy
   */
  static async getCategories(req: Request, res: Response) {
    try {
      const categories = await prisma.category.findMany({
        where: { status: true },
        include: {
          subCategories: {
            where: { status: true },
            include: {
              childCategories: { where: { status: true } },
            },
          },
        },
      });
      return res.json({ success: true, data: categories });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Active & Featured Brands
   */
  static async getBrands(req: Request, res: Response) {
    try {
      const brands = await prisma.brand.findMany({
        where: { status: true },
        orderBy: { name: "asc" },
      });
      return res.json({ success: true, data: brands });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Blog articles list with pagination & category filter
   */
  static async getBlogs(req: Request, res: Response) {
    const { category, page, limit } = req.query as unknown as { category?: string; page: number; limit: number };

    const where: Prisma.BlogWhereInput = { status: true };
    if (category) where.category = { slug: category };

    const [total, blogs, categories] = await Promise.all([
      prisma.blog.count({ where }),
      prisma.blog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { comments: { where: { status: true } } } },
        },
      }),
      prisma.blogCategory.findMany({
        where: { status: true },
        include: { _count: { select: { blogs: { where: { status: true } } } } },
      }),
    ]);

    return res.json({
      success: true,
      data: {
        blogs,
        categories,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    });
  }

  /**
   * Single Blog post details by slug with approved comments
   */
  static async getBlogBySlug(req: Request, res: Response) {
    try {
      const { slug } = req.params;
      const blog = await prisma.blog.findUnique({
        where: { slug },
        include: {
          category: true,
          comments: {
            where: { status: true },
            include: { user: { select: { name: true, avatar: true } } },
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!blog || !blog.status) {
        return res.status(404).json({ success: false, message: "Blog article not found" });
      }

      return res.json({ success: true, data: blog });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Submit comment on a blog post
   */
  static async addBlogComment(req: Request, res: Response) {
    const { id } = req.params;
    const { comment } = req.body as { comment: string };

    const blog = await prisma.blog.findFirst({ where: { id, status: true }, select: { id: true } });
    if (!blog) throw AppError.notFound("Blog article not found");

    // Shown on the article once an admin approves it
    const newComment = await prisma.blogComment.create({
      data: { blogId: id, userId: req.user!.id, comment, status: false },
      include: { user: { select: { name: true, avatar: true } } },
    });

    return res.status(201).json({ success: true, message: "Thank you! Your comment will appear after it is approved.", data: newComment });
  }

  /**
   * Newsletter double opt-in subscribe
   */
  static async subscribeNewsletter(req: Request, res: Response) {
    const { email } = req.body as { email: string };

    const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } });
    if (existing?.isVerified) throw AppError.conflict("Email is already subscribed");
    if (existing) {
      return res.json({ success: true, message: "A verification link was already sent to this address" });
    }

    const token = crypto.randomBytes(24).toString("hex");
    await prisma.newsletterSubscriber.create({ data: { email, token, isVerified: false } });

    // No mail transport is wired up yet, so the token is only exposed outside production (for testing).
    return res.status(201).json({
      success: true,
      message: "Subscribed! Please verify using the link sent to your email.",
      ...(env.isProduction ? {} : { verificationToken: token }),
    });
  }

  /**
   * Verify newsletter subscriber token
   */
  static async verifyNewsletter(req: Request, res: Response) {
    const { token } = req.params;
    const subscriber = await prisma.newsletterSubscriber.findFirst({ where: { token } });
    if (!subscriber) throw AppError.notFound("Invalid or expired token");

    await prisma.newsletterSubscriber.update({
      where: { id: subscriber.id },
      data: { isVerified: true, token: null },
    });

    return res.json({ success: true, message: "Newsletter subscription verified!" });
  }

  /**
   * Active Advertisements & promotional banners
   */
  static async getAdvertisements(req: Request, res: Response) {
    try {
      const ads = await prisma.advertisement.findMany({ select: { id: true, key: true, value: true } });
      const shown = ads.filter((ad) => {
        const value = ad.value as { banner?: string | null; status?: boolean } | null;
        return Boolean(value?.banner) && value?.status !== false;
      });
      return res.json({ success: true, data: shown });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Contact inquiry form submission
   */
  static async handleContactInquiry(req: Request, res: Response) {
    const { name, email, subject, message } = req.body as { name: string; email: string; subject?: string; message: string };
    // Stored for the admin inbox (Admin → Messages). Input is validated by the route.
    await prisma.contactMessage.create({ data: { name, email, subject: publicSubject(subject), message } });
    return res.json({
      success: true,
      message: "Thank you! Your message has been received and our team will get back to you shortly.",
    });
  }

  /** Delivery check for a pincode. `configured: false` means the store does not restrict delivery areas. */
  static async checkPincode(req: Request, res: Response) {
    const result = await deliveryCheck(req.params.pincode);
    return res.json({ success: true, data: result });
  }

  /** City and state of a pincode, to fill in address forms. */
  static async getPincodePlace(req: Request, res: Response) {
    return res.json({ success: true, data: await findPlace(req.params.pincode) });
  }

  /** "Notify me" request for a sold-out product. Idempotent per product + email. */
  static async createStockAlert(req: Request, res: Response) {
    const { slug } = req.params;
    const { email } = req.body as { email: string };
    const product = await prisma.product.findFirst({ where: { slug, status: true }, select: { id: true, qty: true } });
    if (!product) throw AppError.notFound("Product not found");
    if (product.qty > 0) throw AppError.badRequest("This product is in stock");
    await prisma.stockAlert.upsert({
      where: { productId_email: { productId: product.id, email } },
      create: { productId: product.id, email },
      update: {},
    });
    return res.status(201).json({ success: true, message: "We have saved your request. We will let you know when it is back." });
  }

  /**
   * Active Shipping Rules for Checkout calculation
   */
  static async getShippingRules(req: Request, res: Response) {
    try {
      const rules = await prisma.shippingRule.findMany({
        where: { status: true },
        orderBy: { cost: "asc" },
      });
      return res.json({ success: true, data: rules });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Texts and pictures edited by the admin, with the public contact details and shipping charges they refer to
   */
  static async getContent(_req: Request, res: Response) {
    const [row, general, rules, footer] = await Promise.all([
      prisma.storeContent.findUnique({ where: { id: "main" } }),
      prisma.generalSetting.findFirst({ select: { siteName: true, contactEmail: true, contactPhone: true, mapUrl: true } }),
      prisma.shippingRule.findMany({ where: { status: true }, orderBy: { cost: "asc" }, select: { name: true, type: true, minCost: true, cost: true } }),
      prisma.footerSetting.findUnique({ where: { id: "main" }, select: { instagramUrl: true } }),
    ]);
    const free = rules.filter((r) => r.type === "min_cost" && Number(r.cost) === 0).map((r) => Number(r.minCost));
    return res.json({
      success: true,
      data: {
        siteName: general?.siteName || "Store",
        content: mergeStoreContent(row?.data),
        contact: { email: general?.contactEmail ?? null, phone: general?.contactPhone ?? null, mapUrl: general?.mapUrl ?? null, instagramUrl: footer?.instagramUrl ?? null },
        shipping: { rules, freeFrom: free.length ? Math.min(...free) : null },
      },
    });
  }

  /**
   * Header menu and footer, as arranged by the admin (active items only)
   */
  static async getNavigation(_req: Request, res: Response) {
    const fields = { id: true, label: true, url: true, highlight: true } as const;
    const orderBy = [{ serial: "asc" as const }, { createdAt: "asc" as const }];
    const tree = (location: "HEADER" | "FOOTER") =>
      prisma.menuItem.findMany({
        where: { location, parentId: null, status: true },
        orderBy,
        select: { ...fields, children: { where: { status: true }, orderBy, select: fields } },
      });

    const [header, columns, settings] = await Promise.all([
      tree("HEADER"),
      tree("FOOTER"),
      prisma.footerSetting.findUnique({ where: { id: "main" } }),
    ]);
    return res.json({ success: true, data: { header, footer: { columns, settings } } });
  }
}
