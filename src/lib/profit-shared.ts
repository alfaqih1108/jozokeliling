export type ProfitPeriodMode = "today" | "7d" | "30d" | "month" | "custom";

export interface ProductCostComponentDto {
  id: string;
  itemName: string;
  specNote: string | null;
  costAmount: number;
  sortOrder: number;
}

export interface ProductHppCatalogDto {
  id: string;
  name: string;
  category: string;
  price: number;
  totalHpp: number;
  unitProfit: number;
  marginPct: number;
  isAvailable: boolean;
  imageUrl: string;
  hppUpdatedAt: string | null;
  costItems: ProductCostComponentDto[];
}

export interface DailyProfitPointDto {
  dateKey: string;
  label: string;
  revenue: number;
  hpp: number;
  profit: number;
  marginPct: number;
  orders: number;
  qty: number;
}

export interface ProductProfitBreakdownDto {
  productId: string;
  productName: string;
  category: string;
  unitPrice: number;
  currentUnitHpp: number;
  qtySold: number;
  revenue: number;
  totalHpp: number;
  grossProfit: number;
  marginPct: number;
}

export interface DriverProfitBreakdownDto {
  driverProfileId: string;
  driverCode: string;
  fullName: string;
  cartCode: string;
  ordersCount: number;
  qtySold: number;
  revenue: number;
  totalHpp: number;
  grossProfit: number;
  marginPct: number;
}

export interface ProfitAnalyticsDashboardData {
  period: {
    mode: ProfitPeriodMode;
    label: string;
    fromDate: string; // YYYY-MM-DD WIB
    toDate: string; // YYYY-MM-DD WIB
    monthKey: string; // YYYY-MM WIB
    dayCount: number;
  };
  kpis: {
    totalRevenue: number;
    totalHpp: number;
    grossProfit: number;
    marginPercent: number;
    totalOrders: number;
    totalItemsSold: number;
    qrisRevenue: number;
    cashRevenue: number;
    avgProfitPerOrder: number;
    avgProfitPerItem: number;
    configuredProductsCount: number;
    totalProductsCount: number;
  };
  dailyTrend: DailyProfitPointDto[];
  productBreakdown: ProductProfitBreakdownDto[];
  driverBreakdown: DriverProfitBreakdownDto[];
  productsCatalog: ProductHppCatalogDto[];
}

export function calcMarginPercent(profit: number, revenue: number): number {
  if (revenue <= 0) return 0;
  return Math.round((profit / revenue) * 1000) / 10;
}
