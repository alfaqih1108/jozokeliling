export const PERMISSIONS = {
  POS_ACCESS: "pos:access",
  DASHBOARD_VIEW: "dashboard:view",
  TRACKING_VIEW: "tracking:view",
  HRD_MANAGE: "hrd:manage",
  ROLES_MANAGE: "roles:manage",
  CARTS_MANAGE: "carts:manage",
  QRIS_MANAGE: "qris:manage",
  FINANCE_VIEW: "finance:view",
  PRODUCTS_MANAGE: "products:manage",
  STOCK_MANAGE: "stock:manage",
  INVENTORY_MANAGE: "inventory:manage",
  PROFIT_MANAGE: "profit:manage",
  USERS_MANAGE: "users:manage",
  AUDIT_VIEW: "audit:view",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_CATALOG: {
  key: PermissionKey;
  label: string;
  description: string;
}[] = [
  {
    key: PERMISSIONS.POS_ACCESS,
    label: "Akses POS Penjual/Driver",
    description: "Buka/tutup shift, buat pesanan, dan tampilkan QRIS pembayaran",
  },
  {
    key: PERMISSIONS.DASHBOARD_VIEW,
    label: "Dashboard Sales Performance",
    description: "Melihat KPI omzet, grafik tren, ranking driver, & menu terlaris",
  },
  {
    key: PERMISSIONS.TRACKING_VIEW,
    label: "Live Tracking Gerobak",
    description: "Memantau posisi gerobak, riwayat rute, & titik jual di peta",
  },
  {
    key: PERMISSIONS.HRD_MANAGE,
    label: "Manajemen Karyawan & Driver (HRD)",
    description: "Onboarding akun, generate ID Driver, assign ID Gerobak, reset password",
  },
  {
    key: PERMISSIONS.ROLES_MANAGE,
    label: "Manajemen Role & Identitas",
    description: "Membuat dan mengatur role operasional serta field identitas wajib",
  },
  {
    key: PERMISSIONS.CARTS_MANAGE,
    label: "Manajemen Master Gerobak",
    description: "Tambah/ubah data armada gerobak dan GPS device ID",
  },
  {
    key: PERMISSIONS.QRIS_MANAGE,
    label: "Manajemen 1 Driver = 1 QRIS",
    description: "Mengelola profil QRIS dan menautkan QRIS unik ke driver",
  },
  {
    key: PERMISSIONS.FINANCE_VIEW,
    label: "Rekonsiliasi & Laporan Keuangan",
    description: "Melihat settlement QRIS per driver dan ekspor CSV laporan",
  },
  {
    key: PERMISSIONS.PRODUCTS_MANAGE,
    label: "Manajemen Produk & Menu",
    description: "Kelola menu kopi, harga, gambar produk, dan ketersediaan",
  },
  {
    key: PERMISSIONS.STOCK_MANAGE,
    label: "Stok Harian Gerobak (Kitchen)",
    description: "Mengisi dan memantau kuota stok harian per gerobak & varian",
  },
  {
    key: PERMISSIONS.INVENTORY_MANAGE,
    label: "Gudang Pusat, PO Supplier & Aset",
    description: "Mencatat barang masuk supplier, batch ED, pemakaian stok gudang, & aset",
  },
  {
    key: PERMISSIONS.PROFIT_MANAGE,
    label: "HPP Produk & Analisa Profit",
    description: "Menyusun rincian komponen HPP tiap menu dan melihat laporan Gross Profit",
  },
  {
    key: PERMISSIONS.USERS_MANAGE,
    label: "Manajemen Akun Penuh (Super Admin)",
    description: "Mengelola seluruh akun termasuk level C-Level/Admin",
  },
  {
    key: PERMISSIONS.AUDIT_VIEW,
    label: "Audit Log Sistem",
    description: "Melihat riwayat aktivitas perubahan data penting",
  },
];

export const IDENTITY_FIELD_CATALOG = [
  { key: "fullName", label: "Nama Lengkap" },
  { key: "nik", label: "NIK / No. KTP" },
  { key: "phone", label: "No. HP / WhatsApp" },
  { key: "address", label: "Alamat Domisili" },
  { key: "joinDate", label: "Tanggal Bergabung" },
  { key: "assignedArea", label: "Area Operasional" },
  { key: "cartId", label: "ID Gerobak" },
  { key: "dailyTarget", label: "Target Penjualan Harian" },
] as const;

export function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function hasPermission(permissions: string[], required: PermissionKey): boolean {
  return permissions.includes(required);
}

export function getDefaultHomeRoute(roleCode: string, permissions: string[]): string {
  if (roleCode === "SUPER_ADMIN" || permissions.includes(PERMISSIONS.DASHBOARD_VIEW)) {
    return "/dashboard";
  }
  if (roleCode === "HRD" || permissions.includes(PERMISSIONS.HRD_MANAGE)) {
    return "/hrd/drivers";
  }
  if (roleCode === "FINANCE" || permissions.includes(PERMISSIONS.QRIS_MANAGE)) {
    return "/finance/qris";
  }
  if (permissions.includes(PERMISSIONS.PROFIT_MANAGE)) {
    return "/finance/profit";
  }
  if (roleCode === "KITCHEN" || permissions.includes(PERMISSIONS.STOCK_MANAGE)) {
    return "/admin/stock";
  }
  if (permissions.includes(PERMISSIONS.INVENTORY_MANAGE)) {
    return "/admin/inventory";
  }
  if (permissions.includes(PERMISSIONS.TRACKING_VIEW)) {
    return "/dashboard/tracking";
  }
  return "/pos";
}
