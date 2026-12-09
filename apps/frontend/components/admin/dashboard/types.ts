export interface DashboardPeriod {
  orders: number;
  value: number;
  previousOrders: number;
  previousValue: number;
}

export interface DashboardSummary {
  totalUsers: number;
  totalProducts: number;
  totalOrders: number;
  pendingOrders: number;
  totalRevenue: number;
  orderValue: number;
  collected: number;
  codDue: number;
  codDueOrders: number;
  periods: { today: DashboardPeriod; week: DashboardPeriod; month: DashboardPeriod };
  statusCounts: Record<string, number>;
  attention: {
    outOfStock: number;
    lowStock: number;
    lowStockAt: number;
    stalePending: number;
    stalePendingHours: number;
    unreadMessages: number;
    unseenChats: number;
    pendingReviews: number;
    pendingComments: number;
    stockAlerts: number;
    /** Parcels that failed delivery, came back, got lost or are stuck in booking. */
    shippingProblems?: number;
  };
  timeZone: string;
}

export interface SalesDay {
  date: string;
  orders: number;
  value: number;
}

export interface DashboardTop {
  days: number;
  products: { productId: string; name: string; slug: string | null; units: number; value: number }[];
  categories: { name: string; units: number; value: number }[];
  cities: { city: string; orders: number; value: number }[];
}

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

/** Series color for dashboard charts: a deeper step of the brand gold that passes the chroma and contrast checks on white. */
export const CHART_COLOR = "#a8741a";
