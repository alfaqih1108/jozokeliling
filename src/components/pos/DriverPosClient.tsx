"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  LogOut,
  MapPin,
  Minus,
  Navigation,
  PackageCheck,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { JozoLogo, JozoSparkle } from "@/components/JozoLogo";
import { LogoutConfirmModal } from "@/components/LogoutConfirmModal";
import { formatRupiah, formatTimeId, parseVariants } from "@/lib/format";
import { AuthenticatedSession } from "@/lib/auth";

interface StockRecord {
  id: string;
  productId: string;
  variantKey: string;
  initialQty: number;
  remainingQty: number;
}

interface ProductItem {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  imageUrl: string;
  variantsJson: string;
  isAvailable: boolean;
}

interface CartItem {
  key: string;
  product: ProductItem;
  temp: string;
  sugar: string;
  note: string;
  quantity: number;
}

interface ShiftSummary {
  id: string;
  startedAt: string;
  openingCash: number;
  status: string;
  paidOrdersCount: number;
  qrisTotal: number;
  cashTotal: number;
  grandTotal: number;
}

interface PosOrderRow {
  id: string;
  orderNumber: string;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  createdAt: string;
  items: {
    id: string;
    productNameSnapshot: string;
    variantNotes: string | null;
    quantity: number;
    lineTotal: number;
  }[];
}

interface ActiveQrisPayment {
  orderId: string;
  orderNumber: string;
  totalAmount: number;
  merchantName: string;
  label: string;
  nmid: string | null;
  qrDataUrl: string;
  qrisProvider?: "DOKU_SNAP" | "STATIC_LOCAL";
  expiresAt?: string | null;
}

export interface InitialPosBundle {
  products: ProductItem[];
  shift: ShiftSummary | null;
  orders: PosOrderRow[];
  stocks: StockRecord[];
}

export function DriverPosClient({
  session,
  initialBundle,
}: {
  session: AuthenticatedSession;
  initialBundle?: InitialPosBundle;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"ORDER" | "HISTORY">("ORDER");

  const [products, setProducts] = useState<ProductItem[]>(
    initialBundle?.products ?? []
  );
  const [stocks, setStocks] = useState<StockRecord[]>(
    initialBundle?.stocks ?? []
  );
  const [shift, setShift] = useState<ShiftSummary | null>(
    initialBundle?.shift ?? null
  );
  const [orders, setOrders] = useState<PosOrderRow[]>(
    initialBundle?.orders ?? []
  );
  const [loading, setLoading] = useState(!initialBundle);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [welcomeModalOpen, setWelcomeModalOpen] = useState(false);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState("Semua");
  const [search, setSearch] = useState("");

  // Cart & UI Drawers
  const [cart, setCart] = useState<CartItem[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [variantProduct, setVariantProduct] = useState<ProductItem | null>(null);
  const [variantTemp, setVariantTemp] = useState("Ice");
  const [variantSugar, setVariantSugar] = useState("Normal");
  const [variantNote, setVariantNote] = useState("");

  // Payment States
  const [paymentMethod, setPaymentMethod] = useState<"QRIS" | "CASH">("QRIS");
  const [cashReceived, setCashReceived] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [activeQris, setActiveQris] = useState<ActiveQrisPayment | null>(null);
  const [paidReceipt, setPaidReceipt] = useState<{
    orderNumber: string;
    totalAmount: number;
    paymentMethod: string;
    cashChange?: number | null;
    qrisLabel?: string | null;
  } | null>(null);

  // Shift modals
  const [openingCashInput, setOpeningCashInput] = useState("");
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [closingCashInput, setClosingCashInput] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [shiftLoading, setShiftLoading] = useState(false);

  // GPS Live Tracking State
  const [gpsStatus, setGpsStatus] = useState<"IDLE" | "ACTIVE" | "DENIED">("IDLE");
  const [lastCoord, setLastCoord] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null>(null);
  const lastPingAtRef = useRef<number>(0);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchPosBundle = useCallback(async () => {
    const [prodRes, shiftRes, ordRes, stockRes] = await Promise.all([
      fetch("/api/products", { cache: "no-store" }),
      fetch("/api/pos/shift", { cache: "no-store" }),
      fetch("/api/pos/orders", { cache: "no-store" }),
      fetch("/api/stock", { cache: "no-store" }),
    ]);
    const [prodData, shiftData, ordData, stockData] = await Promise.all([
      prodRes.json(),
      shiftRes.json(),
      ordRes.json(),
      stockRes.json(),
    ]);
    return {
      products: (prodData.products || []) as ProductItem[],
      shift: (shiftData.shift || null) as ShiftSummary | null,
      orders: (ordData.orders || []) as PosOrderRow[],
      stocks: (stockData.stocks || []) as StockRecord[],
    };
  }, []);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchPosBundle();
      setProducts(bundle.products);
      setShift(bundle.shift);
      setOrders(bundle.orders);
      setStocks(bundle.stocks);
    } finally {
      setLoading(false);
    }
  }, [fetchPosBundle]);

  useEffect(() => {
    try {
      const shouldGreet = sessionStorage.getItem("jozo_driver_greeting");
      if (shouldGreet === "1" && session.role.code === "DRIVER") {
        sessionStorage.removeItem("jozo_driver_greeting");
        queueMicrotask(() => setWelcomeModalOpen(true));
      }
    } catch {
      // ignore storage restrictions
    }
  }, [session.role.code]);

  useEffect(() => {
    if (initialBundle) return;
    let active = true;
    fetchPosBundle()
      .then((bundle) => {
        if (!active) return;
        setProducts(bundle.products);
        setShift(bundle.shift);
        setOrders(bundle.orders);
        setStocks(bundle.stocks);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPosBundle, initialBundle]);

  // Send periodic GPS ping while Shift is OPEN
  const sendGpsPing = useCallback(
    async (lat: number, lng: number, accuracy?: number, speed?: number | null) => {
      if (!shift || shift.status !== "OPEN") return;
      const now = Date.now();
      if (now - lastPingAtRef.current < 30000) return;
      lastPingAtRef.current = now;
      try {
        await fetch("/api/tracking/ping", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            latitude: lat,
            longitude: lng,
            accuracyMeters: accuracy ?? null,
            speedMps: speed ?? null,
          }),
        });
      } catch {
        // Ignore transient offline errors
      }
    },
    [shift]
  );

  useEffect(() => {
    if (!shift || shift.status !== "OPEN") {
      return;
    }
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus("ACTIVE");
        const coord = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setLastCoord(coord);
        sendGpsPing(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          pos.coords.speed
        );
      },
      () => {
        setGpsStatus("DENIED");
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [shift, sendGpsPing]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(products.map((p) => p.category)));
    return ["Semua", ...cats];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        selectedCategory === "Semua" || p.category === selectedCategory;
      const matchQ =
        !search.trim() ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.category.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchQ;
    });
  }, [products, selectedCategory, search]);

  const totalItems = useMemo(
    () => cart.reduce((s, item) => s + item.quantity, 0),
    [cart]
  );
  const totalAmount = useMemo(
    () => cart.reduce((s, item) => s + item.product.price * item.quantity, 0),
    [cart]
  );

  const getVariantAvailableQty = useCallback(
    (productId: string, variantKey: string) => {
      const key = variantKey || "ALL";
      const exact = stocks.find(
        (s) => s.productId === productId && s.variantKey === key
      );
      const fallbackAll = stocks.find(
        (s) => s.productId === productId && s.variantKey === "ALL"
      );
      const baseRemaining = exact
        ? exact.remainingQty
        : fallbackAll
        ? fallbackAll.remainingQty
        : 0;

      const inCartSameVariant = cart
        .filter(
          (c) =>
            c.product.id === productId &&
            (exact ? (c.temp || "ALL") === key : true)
        )
        .reduce((sum, c) => sum + c.quantity, 0);

      return Math.max(0, baseRemaining - inCartSameVariant);
    },
    [stocks, cart]
  );

  const getProductTotalAvailable = useCallback(
    (product: ProductItem) => {
      const parsed = parseVariants(product.variantsJson);
      const keys = parsed.temps.length > 0 ? parsed.temps : ["ALL"];
      const hasVariantRows = stocks.some(
        (s) => s.productId === product.id && s.variantKey !== "ALL"
      );
      if (!hasVariantRows) {
        return getVariantAvailableQty(product.id, "ALL");
      }
      return keys.reduce(
        (sum, k) => sum + getVariantAvailableQty(product.id, k),
        0
      );
    },
    [stocks, getVariantAvailableQty]
  );

  const closingReturnItems = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    return stocks
      .filter((s) => s.initialQty > 0 || s.remainingQty > 0)
      .map((s) => {
        const p = prodMap.get(s.productId);
        return {
          id: s.id,
          productName: p?.name || "Menu",
          variantKey: s.variantKey === "ALL" ? "Standar" : s.variantKey,
          initialQty: s.initialQty,
          soldQty: Math.max(0, s.initialQty - s.remainingQty),
          remainingQty: s.remainingQty,
        };
      })
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }, [stocks, products]);

  const totalRemainingReturnQty = useMemo(
    () => closingReturnItems.reduce((sum, item) => sum + item.remainingQty, 0),
    [closingReturnItems]
  );

  function openVariantSelector(product: ProductItem) {
    if (!product.isAvailable) return;
    const parsed = parseVariants(product.variantsJson);
    const firstAvailableTemp =
      parsed.temps.find((t) => getVariantAvailableQty(product.id, t) > 0) ||
      parsed.temps[0] ||
      "";
    setVariantProduct(product);
    setVariantTemp(firstAvailableTemp);
    setVariantSugar(parsed.sugars[0] || "");
    setVariantNote("");
  }

  function addItemToCart(
    product: ProductItem,
    temp: string,
    sugar: string,
    note: string
  ) {
    const available = getVariantAvailableQty(product.id, temp || "ALL");
    if (available <= 0) {
      setErrorMsg(
        `Stok ${product.name} (${temp || "Standar"}) sudah habis untuk shift hari ini.`
      );
      return;
    }
    setErrorMsg(null);
    const key = `${product.id}__${temp}__${sugar}__${note.trim()}`;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { key, product, temp, sugar, note: note.trim(), quantity: 1 }];
    });
    setVariantProduct(null);
  }

  function quickIncrementProduct(product: ProductItem) {
    if (!product.isAvailable) return;
    const parsed = parseVariants(product.variantsJson);
    const chosenTemp =
      parsed.temps.find((t) => getVariantAvailableQty(product.id, t) > 0) ||
      parsed.temps[0] ||
      "";
    addItemToCart(product, chosenTemp, parsed.sugars[0] || "", "");
  }

  function updateCartQuantity(key: string, delta: number) {
    if (delta > 0) {
      const target = cart.find((c) => c.key === key);
      if (target) {
        const avail = getVariantAvailableQty(
          target.product.id,
          target.temp || "ALL"
        );
        if (avail <= 0) {
          setErrorMsg(
            `Maksimal stok tersisa untuk ${target.product.name} (${
              target.temp || "Standar"
            }) telah tercapai.`
          );
          return;
        }
      }
    }
    setErrorMsg(null);
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    const rawOpening = openingCashInput.trim();
    const parsedOpening = Number(rawOpening);
    if (!rawOpening || !Number.isFinite(parsedOpening) || parsedOpening < 0) {
      setErrorMsg("Modal kas awal wajib diisi manual (minimal Rp 0).");
      return;
    }

    setShiftLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/pos/shift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "OPEN",
          openingCash: Math.round(parsedOpening),
          lat: lastCoord?.lat,
          lng: lastCoord?.lng,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal membuka shift.");
        return;
      }
      await loadPosData();
    } finally {
      setShiftLoading(false);
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    setShiftLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/pos/shift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLOSE",
          closingCashReported: Number(closingCashInput) || 0,
          notes: closingNotes,
        }),
      });
      if (res.ok) {
        setClosingModalOpen(false);
        setOpeningCashInput("");
        setClosingCashInput("");
        setClosingNotes("");
        setCart([]);
        await loadPosData();
      }
    } finally {
      setShiftLoading(false);
    }
  }

  // Auto-validate DOKU QRIS Dinamis payment status every 3s (webhook + query fallback)
  const [checkingDokuStatus, setCheckingDokuStatus] = useState(false);

  const checkQrisGatewayNow = useCallback(
    async (withGatewayQuery: boolean) => {
      if (!activeQris) return;
      try {
        if (withGatewayQuery) setCheckingDokuStatus(true);
        const res = await fetch(
          `/api/pos/orders/${activeQris.orderId}/qris-status${
            withGatewayQuery ? "?checkGateway=1" : ""
          }`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const statusJson = await res.json();
        if (statusJson.paymentStatus === "PAID") {
          setPaidReceipt({
            orderNumber: activeQris.orderNumber,
            totalAmount: activeQris.totalAmount,
            paymentMethod: "QRIS",
            qrisLabel: activeQris.label,
          });
          setActiveQris(null);
          setCart([]);
          await loadPosData();
        }
      } finally {
        if (withGatewayQuery) setCheckingDokuStatus(false);
      }
    },
    [activeQris, loadPosData]
  );

  useEffect(() => {
    if (!activeQris || activeQris.qrisProvider !== "DOKU_SNAP") return;
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      // Poll DB every 3s (instant after webhook), and query DOKU API directly every 9s as fallback
      void checkQrisGatewayNow(tick % 3 === 0);
    }, 3000);
    return () => clearInterval(timer);
  }, [activeQris, checkQrisGatewayNow]);

  async function handleCheckout() {
    if (cart.length === 0 || submittingOrder) return;
    setErrorMsg(null);
    setSubmittingOrder(true);

    try {
      const res = await fetch("/api/pos/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod,
          cashReceived:
            paymentMethod === "CASH"
              ? Number(cashReceived) || totalAmount
              : undefined,
          lat: lastCoord?.lat ?? null,
          lng: lastCoord?.lng ?? null,
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            variantKey: item.temp || "ALL",
            variantNotes: [item.temp, item.sugar, item.note]
              .filter(Boolean)
              .join(" • "),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memproses pesanan.");
        return;
      }

      setMobileCartOpen(false);

      if (paymentMethod === "QRIS" && data.qrisDisplay) {
        setActiveQris({
          orderId: data.order.id,
          orderNumber: data.order.orderNumber,
          totalAmount: data.order.totalAmount,
          merchantName: data.qrisDisplay.merchantName,
          label: data.qrisDisplay.label,
          nmid: data.qrisDisplay.nmid,
          qrDataUrl: data.qrisDisplay.qrDataUrl,
          qrisProvider: data.qrisDisplay.qrisProvider || "STATIC_LOCAL",
          expiresAt: data.qrisDisplay.expiresAt || null,
        });
      } else {
        setCart([]);
        setCashReceived("");
        setPaidReceipt({
          orderNumber: data.order.orderNumber,
          totalAmount: data.order.totalAmount,
          paymentMethod: "CASH",
          cashChange: data.order.cashChange,
        });
        await loadPosData();
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleConfirmQrisPaid() {
    if (!activeQris) return;
    setSubmittingOrder(true);
    try {
      const res = await fetch(`/api/pos/orders/${activeQris.orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CONFIRM_PAID" }),
      });
      if (res.ok) {
        setPaidReceipt({
          orderNumber: activeQris.orderNumber,
          totalAmount: activeQris.totalAmount,
          paymentMethod: "QRIS",
          qrisLabel: activeQris.label,
        });
        setActiveQris(null);
        setCart([]);
        await loadPosData();
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleCancelPendingQris() {
    if (!activeQris) return;
    await fetch(`/api/pos/orders/${activeQris.orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CANCEL" }),
    });
    setActiveQris(null);
    await loadPosData();
  }

  async function handleSwitchQrisToCash() {
    if (!activeQris) return;
    const res = await fetch(`/api/pos/orders/${activeQris.orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SWITCH_TO_CASH",
        cashReceived: activeQris.totalAmount,
      }),
    });
    if (res.ok) {
      setPaidReceipt({
        orderNumber: activeQris.orderNumber,
        totalAmount: activeQris.totalAmount,
        paymentMethod: "CASH",
        cashChange: 0,
      });
      setActiveQris(null);
      setCart([]);
      await loadPosData();
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const driverProfile = session.driverProfile;
  const canSeeOffice =
    session.role.code === "SUPER_ADMIN" ||
    session.role.permissions.includes("dashboard:view");

  // Reusable Cart Panel used in Tablet/Desktop Split-Pane and Mobile Bottom Sheet
  const renderCartPanel = () => (
    <div className="flex flex-col h-full bg-white">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-[#C22026]" />
          <h2 className="font-extrabold text-base text-[#163F5B]">
            Pesanan ({totalItems} item)
          </h2>
        </div>
        {cart.length > 0 && (
          <button
            onClick={() => setCart([])}
            className="min-h-[38px] px-2.5 rounded-lg text-xs font-bold text-[#C22026] hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Kosongkan
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {cart.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-center px-4">
            <JozoSparkle className="w-6 h-6 mb-2" color="#C22026" />
            <p className="text-sm font-bold text-[#163F5B]">
              Belum ada kopi di keranjang
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Ketuk kartu menu bergambar di samping untuk menambahkan pesanan.
            </p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border-2 border-slate-200 bg-white p-2.5 flex items-center gap-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.product.imageUrl}
                alt={item.product.name}
                className="w-14 h-14 rounded-lg object-cover border border-slate-200 bg-[#F7F4ED] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="font-extrabold text-xs sm:text-sm text-[#163F5B] truncate">
                  {item.product.name}
                </p>
                <p className="text-[11px] text-[#64748B] truncate">
                  {[item.temp, item.sugar, item.note].filter(Boolean).join(" • ") ||
                    "Standar"}
                </p>
                <p className="text-xs font-extrabold text-[#C22026] mt-0.5">
                  {formatRupiah(item.product.price * item.quantity)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => updateCartQuantity(item.key, -1)}
                  aria-label="Kurangi"
                  className="min-h-[40px] min-w-[40px] rounded-xl border-2 border-[#163F5B]/30 bg-white text-[#163F5B] flex items-center justify-center active:scale-95 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-6 text-center font-extrabold text-sm text-[#163F5B]">
                  {item.quantity}
                </span>
                <button
                  onClick={() => updateCartQuantity(item.key, 1)}
                  aria-label="Tambah"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-[#163F5B] text-white flex items-center justify-center active:scale-95 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Checkout Section */}
      <div className="p-4 border-t-2 border-[#163F5B]/15 bg-[#F8FAFC] space-y-3">
        {/* Payment Method Toggle */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPaymentMethod("QRIS")}
            className={`min-h-[48px] rounded-xl border-2 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              paymentMethod === "QRIS"
                ? "border-[#163F5B] bg-[#163F5B] text-white"
                : "border-slate-300 bg-white text-[#163F5B]"
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>QRIS Driver</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaymentMethod("CASH");
              if (!cashReceived && totalAmount > 0) {
                setCashReceived(String(totalAmount));
              }
            }}
            className={`min-h-[48px] rounded-xl border-2 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              paymentMethod === "CASH"
                ? "border-[#163F5B] bg-[#163F5B] text-white"
                : "border-slate-300 bg-white text-[#163F5B]"
            }`}
          >
            <Banknote className="w-4 h-4" />
            <span>Tunai (Cash)</span>
          </button>
        </div>

        {paymentMethod === "CASH" && (
          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase text-[#163F5B]">
              Uang Diterima (Rp)
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={String(totalAmount)}
                className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-slate-300 bg-white font-extrabold text-[#163F5B]"
              />
              {[totalAmount, 20000, 50000, 100000]
                .filter((v, i, a) => v >= totalAmount && a.indexOf(v) === i)
                .slice(0, 3)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCashReceived(String(preset))}
                    className="min-h-[44px] px-2.5 rounded-xl border border-[#163F5B]/30 bg-white text-[11px] font-bold text-[#163F5B] cursor-pointer"
                  >
                    {preset === totalAmount ? "Pas" : `${preset / 1000}k`}
                  </button>
                ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-bold text-[#64748B] uppercase">
            Total Tagihan
          </span>
          <span className="text-xl font-extrabold text-[#163F5B]">
            {formatRupiah(totalAmount)}
          </span>
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || submittingOrder}
          onClick={handleCheckout}
          className="w-full min-h-[54px] rounded-xl bg-[#C22026] text-white font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#a61b20] active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer shadow-sm"
        >
          {paymentMethod === "QRIS" ? (
            <>
              <QrCode className="w-5 h-5" />
              <span>
                {submittingOrder ? "Membuat QRIS..." : "Tampilkan QRIS Pembeli"}
              </span>
            </>
          ) : (
            <>
              <Banknote className="w-5 h-5" />
              <span>
                {submittingOrder ? "Menyimpan..." : "Selesaikan Bayar Tunai"}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  // Full-Screen Customer-Facing QRIS Screen (Relayouted: 1762x1480 ratio card + expanded QR + external actions)
  if (activeQris) {
    return (
      <div className="min-h-[100dvh] bg-[#F8FAFC] jozo-grid-bg flex flex-col items-center justify-center px-3.5 py-4 sm:p-6">
        <div className="w-full max-w-[430px] flex flex-col gap-3.5">
          {/* Kotak Utama Customer-Facing (Rasio Tinggi 1762 x Lebar 1480 px) */}
          <div className="w-full aspect-[1480/1762] max-h-[72dvh] mx-auto bg-white border-2 border-[#163F5B] rounded-3xl shadow-[6px_6px_0px_0px_#163F5B] p-3.5 sm:p-4 flex flex-col justify-between overflow-hidden">
            {/* Compact Top Header & Total Strip */}
            <div className="shrink-0 space-y-2">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <JozoLogo size="sm" showSubtitle={false} />
                <span className="px-2.5 py-1 rounded-full bg-[#F7F4ED] border border-[#163F5B]/20 font-mono text-[11px] font-extrabold text-[#163F5B]">
                  {activeQris.label}
                </span>
              </div>

              <div className="rounded-2xl bg-[#F7F4ED] border border-[#163F5B]/15 px-3.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 text-left">
                  <h1 className="text-xs sm:text-sm font-extrabold text-[#163F5B] truncate">
                    {activeQris.merchantName}
                  </h1>
                  <p className="text-[10px] font-mono text-[#64748B] truncate mt-0.5">
                    {activeQris.nmid ? `${activeQris.nmid} • ` : ""}
                    {activeQris.orderNumber}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                    Total Bayar
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold text-[#C22026] tracking-tight leading-tight">
                    {formatRupiah(activeQris.totalAmount)}
                  </p>
                </div>
              </div>
            </div>

            {/* Expanded High-Contrast QRIS Barcode Area */}
            <div className="flex-1 min-h-0 my-2.5 w-full bg-white border-2 border-[#163F5B]/20 rounded-2xl p-1.5 sm:p-2 flex items-center justify-center overflow-hidden">
              {activeQris.qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeQris.qrDataUrl}
                  alt="QRIS Pembayaran Pelanggan"
                  className="w-full h-full object-contain select-none"
                />
              ) : (
                <p className="text-xs text-[#64748B]">QRIS tidak tersedia</p>
              )}
            </div>

            <p className="shrink-0 text-center text-[11px] font-semibold text-[#64748B] truncate">
              Scan via GoPay • OVO • DANA • ShopeePay • Mobile Banking
            </p>
          </div>

          {/* Tombol Aksi Kasir di Luar Kotak Utama */}
          <div className="w-full space-y-2.5">
            {activeQris.qrisProvider === "DOKU_SNAP" ? (
              <div className="space-y-2">
                <div className="w-full rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-xs font-extrabold text-emerald-800 flex items-center justify-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 animate-pulse" />
                  Menunggu Pembayaran Pelanggan (Auto-Validasi DOKU Aktif)
                </div>
                <button
                  onClick={() => void checkQrisGatewayNow(true)}
                  disabled={checkingDokuStatus || submittingOrder}
                  className="w-full min-h-[50px] rounded-2xl bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(5,150,105,0.25)] hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    {checkingDokuStatus
                      ? "Mengecek ke DOKU..."
                      : "Cek Status Pembayaran DOKU"}
                  </span>
                </button>
              </div>
            ) : (
              <button
                onClick={handleConfirmQrisPaid}
                disabled={submittingOrder}
                className="w-full min-h-[54px] rounded-2xl bg-emerald-600 text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(5,150,105,0.25)] hover:bg-emerald-700 active:scale-[0.98] transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {submittingOrder
                    ? "Menyimpan..."
                    : "Pembayaran Masuk / Lunas"}
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={handleSwitchQrisToCash}
                disabled={submittingOrder}
                className="min-h-[48px] rounded-2xl border-2 border-[#163F5B] bg-white text-[#163F5B] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs hover:bg-[#F7F4ED] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Banknote className="w-4 h-4" /> Ganti Tunai
              </button>
              <button
                onClick={handleCancelPendingQris}
                disabled={submittingOrder}
                className="min-h-[48px] rounded-2xl border-2 border-[#C22026]/40 bg-white text-[#C22026] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs hover:bg-red-50 active:scale-[0.98] transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> Batalkan
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex flex-col text-[#0F293A]">
      {/* Responsive POS Header */}
      <header className="sticky top-0 z-30 bg-white border-b-2 border-[#163F5B] px-3 sm:px-5 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <JozoLogo size="sm" showSubtitle={false} />
            <div className="hidden sm:block border-l border-slate-200 pl-3 min-w-0">
              <p className="text-xs font-extrabold text-[#163F5B] truncate">
                {session.fullName} ({driverProfile?.driverCode || "-"})
              </p>
              <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1 font-bold text-[#163F5B]">
                  <Truck className="w-3 h-3 text-[#C22026]" />
                  {driverProfile?.cart?.cartCode || "Tanpa Gerobak"}
                </span>
                <span>•</span>
                <span className="font-mono font-bold text-[#C22026]">
                  {driverProfile?.qrisProfile?.label || "Belum Ada QRIS"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* GPS Indicator */}
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold border ${
                !shift || shift.status !== "OPEN"
                  ? "bg-slate-50 border-slate-200 text-[#64748B]"
                  : gpsStatus === "ACTIVE"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : gpsStatus === "DENIED"
                  ? "bg-red-50 border-red-200 text-[#C22026]"
                  : "bg-slate-50 border-slate-200 text-[#64748B]"
              }`}
            >
              <Navigation className="w-3 h-3" />
              <span className="hidden md:inline">
                {!shift || shift.status !== "OPEN"
                  ? "GPS Siaga"
                  : gpsStatus === "ACTIVE"
                  ? "GPS Live"
                  : gpsStatus === "DENIED"
                  ? "Izin GPS Ditolak"
                  : "GPS Siaga"}
              </span>
            </span>

            {canSeeOffice && (
              <Link
                href="/dashboard"
                className="min-h-[42px] px-3 rounded-xl border-2 border-[#163F5B] text-[#163F5B] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span className="hidden md:inline">Dashboard</span>
              </Link>
            )}

            {shift && (
              <button
                onClick={() => {
                  void loadPosData();
                  setClosingModalOpen(true);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[#F7F4ED] border border-[#163F5B]/30 text-xs font-extrabold text-[#163F5B] cursor-pointer"
              >
                Tutup Shift
              </button>
            )}

            <button
              onClick={() => setLogoutModalOpen(true)}
              title="Keluar"
              className="min-h-[42px] min-w-[42px] rounded-xl border-2 border-slate-200 text-[#C22026] flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Driver identity strip on small HP screens */}
        <div className="sm:hidden mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
          <span className="font-extrabold text-[#163F5B] truncate">
            {driverProfile?.driverCode} • {driverProfile?.cart?.cartCode || "-"}
          </span>
          <span className="font-mono font-bold text-[#C22026]">
            {driverProfile?.qrisProfile?.label || "Tanpa QRIS"}
          </span>
        </div>
      </header>

      {errorMsg && (
        <div className="mx-4 mt-3 rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-bold text-[#C22026]">
          {errorMsg}
        </div>
      )}

      {/* If Shift is NOT OPEN -> Show Open Shift Gate */}
      {!loading && !shift ? (
        <div className="flex-1 jozo-grid-bg flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border-2 border-[#163F5B] rounded-2xl shadow-[6px_6px_0px_0px_#163F5B] p-6 space-y-5">
            <div className="text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F7F4ED] border-2 border-[#163F5B] flex items-center justify-center mb-3">
                <Truck className="w-7 h-7 text-[#C22026]" />
              </div>
              <h1 className="text-xl font-extrabold text-[#163F5B]">
                Mulai Shift Operasional
              </h1>
              <p className="text-xs text-[#64748B] mt-1">
                Gerobak <strong>{driverProfile?.cart?.cartCode || "-"}</strong> •{" "}
                QRIS Aktif:{" "}
                <strong className="text-[#C22026]">
                  {driverProfile?.qrisProfile?.label || "Belum Ditautkan"}
                </strong>
              </p>
            </div>

            <form onSubmit={handleOpenShift} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1.5">
                  Modal Kas Awal / Uang Kembalian (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={openingCashInput}
                  onChange={(e) => setOpeningCashInput(e.target.value)}
                  placeholder="Ketik nominal kas awal (Rp)"
                  className="w-full min-h-[50px] px-4 rounded-xl border-2 border-slate-300 bg-white font-extrabold text-lg text-[#163F5B]"
                />
              </div>

              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3 flex items-start gap-2.5 text-xs text-[#64748B]">
                <MapPin className="w-4 h-4 text-[#C22026] shrink-0 mt-0.5" />
                <span>
                  Saat shift dibuka, pelacakan lokasi gerobak (GPS) otomatis
                  diaktifkan untuk pemantauan rute & area jual.
                </span>
              </div>

              <button
                type="submit"
                disabled={shiftLoading}
                className="w-full min-h-[54px] rounded-xl bg-[#C22026] text-white font-extrabold text-base cursor-pointer active:scale-[0.98]"
              >
                {shiftLoading ? "Membuka Shift..." : "Buka Shift & Mulai Jualan"}
              </button>
            </form>
          </div>
        </div>
      ) : (
        /* Main POS Workspace: Split-Pane on Tablet/Desktop, Tab + Sticky Cart on HP */
        <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto">
          {/* Left / Main Menu Area */}
          <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-6">
            {/* Sub-Nav Tabs + Search */}
            <div className="px-3 sm:px-5 pt-3 pb-2 space-y-2.5 bg-white border-b border-slate-100">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab("ORDER")}
                  className={`min-h-[44px] px-4 rounded-xl font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer ${
                    activeTab === "ORDER"
                      ? "bg-[#163F5B] text-white"
                      : "bg-[#F8FAFC] text-[#163F5B] border border-slate-200"
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Buat Pesanan</span>
                </button>
                <button
                  onClick={() => setActiveTab("HISTORY")}
                  className={`min-h-[44px] px-4 rounded-xl font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer ${
                    activeTab === "HISTORY"
                      ? "bg-[#163F5B] text-white"
                      : "bg-[#F8FAFC] text-[#163F5B] border border-slate-200"
                  }`}
                >
                  <Receipt className="w-4 h-4" />
                  <span>Riwayat ({orders.length})</span>
                </button>
                {shift && (
                  <div className="ml-auto hidden sm:block text-right">
                    <p className="text-[10px] font-bold uppercase text-[#64748B]">
                      Omzet Shift Ini
                    </p>
                    <p className="text-sm font-extrabold text-[#C22026]">
                      {formatRupiah(shift.grandTotal)}
                    </p>
                  </div>
                )}
              </div>

              {activeTab === "ORDER" && (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari menu kopi atau snack..."
                      className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold focus:border-[#163F5B] focus:outline-none"
                    />
                  </div>

                  {/* Category Pills */}
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`min-h-[42px] px-4 rounded-full text-xs font-extrabold whitespace-nowrap border-2 transition-all cursor-pointer ${
                          selectedCategory === cat
                            ? "border-[#C22026] bg-[#C22026] text-white"
                            : "border-slate-200 bg-white text-[#163F5B]"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {activeTab === "ORDER" ? (
              /* Product Grid WITH IMAGES, PRICES & AVAILABLE QTY */
              <div className="p-3 sm:p-5 grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {filteredProducts.map((prod) => {
                  const qtyInCart = cart
                    .filter((i) => i.product.id === prod.id)
                    .reduce((s, i) => s + i.quantity, 0);
                  const availTotal = getProductTotalAvailable(prod);
                  const canOrder = prod.isAvailable && availTotal > 0;
                  const parsedV = parseVariants(prod.variantsJson);
                  const variantStockText =
                    parsedV.temps.length > 0
                      ? parsedV.temps
                          .map((t) => `${t}: ${getVariantAvailableQty(prod.id, t)}`)
                          .join(" • ")
                      : `Qty: ${availTotal}`;

                  return (
                    <div
                      key={prod.id}
                      className={`rounded-2xl border-2 bg-white overflow-hidden flex flex-col justify-between transition-all ${
                        canOrder
                          ? "border-[#163F5B]/20 hover:border-[#163F5B]"
                          : "border-slate-200 opacity-60"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!canOrder}
                        onClick={() => openVariantSelector(prod)}
                        className="text-left flex-1 flex flex-col cursor-pointer"
                      >
                        <div className="relative w-full aspect-[4/3] bg-[#F7F4ED] border-b border-slate-100 overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-white/95 border border-[#163F5B]/15 text-[10px] font-extrabold text-[#163F5B]">
                            {prod.category}
                          </span>
                          {qtyInCart > 0 && (
                            <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-full bg-[#C22026] text-white text-xs font-extrabold flex items-center justify-center shadow">
                              {qtyInCart}
                            </span>
                          )}
                          {!canOrder && (
                            <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
                              <span className="px-3 py-1 rounded-full bg-[#C22026] text-white text-xs font-extrabold">
                                {prod.isAvailable ? "STOK HABIS (0)" : "HABIS"}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-3 flex-1 flex flex-col justify-between">
                          <h3 className="font-extrabold text-sm text-[#163F5B] leading-snug line-clamp-2">
                            {prod.name}
                          </h3>
                          <div className="mt-1.5 space-y-1">
                            <p className="text-base font-extrabold text-[#C22026]">
                              {formatRupiah(prod.price)}
                            </p>
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F7F4ED] border border-[#163F5B]/15 text-[10px] font-bold text-[#163F5B]">
                              <PackageCheck className="w-3 h-3 text-[#C22026] shrink-0" />
                              <span className="truncate">{variantStockText}</span>
                            </div>
                          </div>
                        </div>
                      </button>

                      <div className="px-3 pb-3 flex gap-1.5">
                        <button
                          type="button"
                          disabled={!canOrder}
                          onClick={() => quickIncrementProduct(prod)}
                          className="flex-1 min-h-[46px] rounded-xl bg-[#163F5B] text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{canOrder ? `Tambah (${availTotal})` : "Habis"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Today's Order History for this Driver */
              <div className="p-3 sm:p-5 space-y-3">
                {shift && (
                  <div className="grid grid-cols-3 gap-2.5 bg-[#F7F4ED] border-2 border-[#163F5B]/20 rounded-2xl p-3.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        QRIS Masuk
                      </p>
                      <p className="text-sm sm:text-base font-extrabold text-[#163F5B]">
                        {formatRupiah(shift.qrisTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        Tunai
                      </p>
                      <p className="text-sm sm:text-base font-extrabold text-[#163F5B]">
                        {formatRupiah(shift.cashTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        Total Shift
                      </p>
                      <p className="text-sm sm:text-base font-extrabold text-[#C22026]">
                        {formatRupiah(shift.grandTotal)}
                      </p>
                    </div>
                  </div>
                )}

                {orders.length === 0 ? (
                  <div className="rounded-2xl border-2 border-slate-200 p-8 text-center text-sm text-[#64748B]">
                    Belum ada transaksi hari ini.
                  </div>
                ) : (
                  orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-extrabold text-[#163F5B]">
                          {ord.orderNumber}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-[#F7F4ED] text-[#163F5B] text-[10px] font-extrabold">
                            {ord.paymentMethod}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              ord.paymentStatus === "PAID"
                                ? "bg-emerald-100 text-emerald-800"
                                : ord.paymentStatus === "PENDING"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {ord.paymentStatus}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-[#64748B]">
                        {ord.items
                          .map((i) => `${i.quantity}x ${i.productNameSnapshot}`)
                          .join(", ")}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                          <Clock className="w-3 h-3" />
                          {formatTimeId(ord.createdAt)}
                        </span>
                        <span className="font-extrabold text-sm text-[#C22026]">
                          {formatRupiah(ord.totalAmount)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Right Split-Pane Cart for Tablet & Desktop (>= md) */}
          <aside className="hidden md:flex md:w-[340px] lg:w-[390px] border-l-2 border-[#163F5B] flex-col sticky top-[62px] h-[calc(100vh-62px)]">
            {renderCartPanel()}
          </aside>
        </div>
      )}

      {/* Mobile Sticky Bottom Cart Bar (< md) */}
      {shift && activeTab === "ORDER" && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-[#163F5B] px-3 py-2.5">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full min-h-[54px] px-4 rounded-xl bg-[#C22026] text-white font-extrabold flex items-center justify-between active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-lg bg-white text-[#C22026] text-xs font-extrabold">
                {totalItems} item
              </span>
              <span className="text-sm">Lihat Keranjang & Bayar</span>
            </div>
            <span className="text-base font-extrabold">
              {formatRupiah(totalAmount)}
            </span>
          </button>
        </div>
      )}

      {/* Mobile Cart Bottom Sheet */}
      {mobileCartOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-[#0F293A]/50">
          <div className="bg-white rounded-t-3xl border-t-2 border-[#163F5B] max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-2 border-b border-slate-100 flex justify-end">
              <button
                onClick={() => setMobileCartOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderCartPanel()}</div>
          </div>
        </div>
      )}

      {/* Variant Selector Modal (with Image & Price) */}
      {variantProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F293A]/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border-2 border-[#163F5B] p-5 space-y-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={variantProduct.imageUrl}
                alt={variantProduct.name}
                className="w-16 h-16 rounded-xl object-cover border-2 border-[#163F5B]/25 bg-[#F7F4ED]"
              />
              <div className="flex-1 min-w-0">
                <h3 className="font-extrabold text-base text-[#163F5B] truncate">
                  {variantProduct.name}
                </h3>
                <p className="text-base font-extrabold text-[#C22026]">
                  {formatRupiah(variantProduct.price)}
                </p>
              </div>
              <button
                onClick={() => setVariantProduct(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const parsed = parseVariants(variantProduct.variantsJson);
              return (
                <>
                  {parsed.temps.length > 0 && (
                    <div>
                      <p className="text-xs font-extrabold uppercase text-[#163F5B] mb-2">
                        Penyajian (Sisa Stok Gerobak)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {parsed.temps.map((t) => {
                          const rem = getVariantAvailableQty(variantProduct.id, t);
                          return (
                            <button
                              key={t}
                              type="button"
                              disabled={rem <= 0}
                              onClick={() => setVariantTemp(t)}
                              className={`min-h-[46px] px-4 rounded-xl border-2 font-bold text-sm cursor-pointer disabled:opacity-40 ${
                                variantTemp === t
                                  ? "border-[#163F5B] bg-[#163F5B] text-white"
                                  : "border-slate-200 bg-white text-[#163F5B]"
                              }`}
                            >
                              {t} ({rem})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {parsed.sugars.length > 0 && (
                    <div>
                      <p className="text-xs font-extrabold uppercase text-[#163F5B] mb-2">
                        Level Gula
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {parsed.sugars.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setVariantSugar(s)}
                            className={`min-h-[46px] px-4 rounded-xl border-2 font-bold text-sm cursor-pointer ${
                              variantSugar === s
                                ? "border-[#C22026] bg-[#C22026] text-white"
                                : "border-slate-200 bg-white text-[#163F5B]"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            <div>
              <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                Catatan Pembeli (Opsional)
              </label>
              <input
                type="text"
                value={variantNote}
                onChange={(e) => setVariantNote(e.target.value)}
                placeholder="cth: Sedikit es / extra shot"
                className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                addItemToCart(
                  variantProduct,
                  variantTemp,
                  variantSugar,
                  variantNote
                )
              }
              className="w-full min-h-[52px] rounded-xl bg-[#C22026] text-white font-extrabold text-base cursor-pointer active:scale-[0.98]"
            >
              Masukkan ke Keranjang
            </button>
          </div>
        </div>
      )}

      {/* Paid Receipt Modal */}
      {paidReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4">
          <div className="w-full max-w-sm bg-white border-2 border-[#163F5B] rounded-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs font-extrabold uppercase text-emerald-700">
                Pembayaran Berhasil
              </p>
              <h3 className="text-2xl font-extrabold text-[#163F5B] mt-1">
                {formatRupiah(paidReceipt.totalAmount)}
              </h3>
              <p className="text-xs font-mono text-[#64748B] mt-1">
                {paidReceipt.orderNumber} • {paidReceipt.paymentMethod}
                {paidReceipt.qrisLabel ? ` (${paidReceipt.qrisLabel})` : ""}
              </p>
              {typeof paidReceipt.cashChange === "number" &&
                paidReceipt.cashChange > 0 && (
                  <p className="text-sm font-bold text-[#C22026] mt-2">
                    Kembalian: {formatRupiah(paidReceipt.cashChange)}
                  </p>
                )}
            </div>
            <button
              onClick={() => setPaidReceipt(null)}
              className="w-full min-h-[52px] rounded-xl bg-[#163F5B] text-white font-extrabold text-base cursor-pointer"
            >
              Pesanan Baru
            </button>
          </div>
        </div>
      )}

      {/* Close Shift Modal */}
      {closingModalOpen && shift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border-2 border-[#163F5B] rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-extrabold text-[#163F5B]">
              Rekap & Tutup Shift
            </h3>
            <div className="rounded-xl bg-[#F7F4ED] p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span>Total QRIS Masuk:</span>
                <strong className="text-[#163F5B]">
                  {formatRupiah(shift.qrisTotal)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Total Penjualan Tunai (Cash):</span>
                <strong className="text-[#163F5B]">
                  {formatRupiah(shift.cashTotal)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Kas Awal Shift:</span>
                <strong className="text-[#163F5B]">
                  {formatRupiah(shift.openingCash)}
                </strong>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm">
                <span className="font-extrabold text-[#163F5B]">
                  Tunai yang Harus Disetor:
                </span>
                <strong className="text-[#C22026]">
                  {formatRupiah(shift.openingCash + shift.cashTotal)}
                </strong>
              </div>
              <p className="text-[11px] text-[#64748B]">
                (Total Transaksi Cash + Kas Awal saat mulai shift)
              </p>
              <div className="flex justify-between border-t border-dashed border-slate-300 pt-1.5 text-xs">
                <span className="font-bold">Grand Total Penjualan Shift:</span>
                <strong className="text-[#163F5B]">
                  {formatRupiah(shift.grandTotal)}
                </strong>
              </div>
            </div>

            {/* Sisa Produk yang Wajib Dikembalikan */}
            <div className="rounded-xl border border-[#163F5B]/20 bg-slate-50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase text-[#163F5B]">
                  Sisa Produk Wajib Dikembalikan
                </span>
                <span className="rounded-full bg-[#163F5B] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  Total: {totalRemainingReturnQty} Item
                </span>
              </div>

              {closingReturnItems.length === 0 ? (
                <p className="text-[11px] text-[#64748B] italic">
                  Belum ada kuota stok harian yang tercatat untuk gerobak ini hari ini.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {closingReturnItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0F293A] truncate">
                          {item.productName}{" "}
                          <span className="text-[11px] font-semibold text-[#64748B]">
                            ({item.variantKey})
                          </span>
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          Awal: {item.initialQty} • Terjual: {item.soldQty}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-extrabold ${
                          item.remainingQty > 0
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        Kembali: {item.remainingQty}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleCloseShift} className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Setoran Uang Tunai Fisik (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={closingCashInput}
                  onChange={(e) => setClosingCashInput(e.target.value)}
                  placeholder="Ketik jumlah uang tunai fisik yang disetor"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-slate-300 font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Catatan Akhir Shift
                </label>
                <input
                  type="text"
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  placeholder="cth: Stok cup aman, cuaca cerah"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setClosingModalOpen(false)}
                  className="flex-1 min-h-[48px] rounded-xl border-2 border-slate-300 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={shiftLoading}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold cursor-pointer"
                >
                  Konfirmasi Tutup Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Post-Login Greeting Modal */}
      {welcomeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white border-2 border-[#163F5B] rounded-3xl shadow-[6px_6px_0px_0px_#163F5B] p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#F7F4ED] border-2 border-[#163F5B] flex items-center justify-center">
              <JozoSparkle className="w-8 h-8" color="#C22026" />
            </div>

            {driverProfile && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#163F5B]/10 text-[#163F5B] font-mono text-[11px] font-extrabold">
                <Truck className="w-3.5 h-3.5 text-[#C22026]" />
                {driverProfile.driverCode}
                {driverProfile.cart?.cartCode
                  ? ` • ${driverProfile.cart.cartCode}`
                  : ""}
              </span>
            )}

            <div className="space-y-1.5">
              <h2 className="text-xl font-extrabold text-[#163F5B]">
                Halo, {session.fullName}!
              </h2>
              <p className="text-sm font-semibold text-[#475569] leading-relaxed">
                Semoga hari ini lancar, jangan lupa awali dengan berdoa.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setWelcomeModalOpen(false)}
              className="w-full min-h-[50px] rounded-2xl bg-[#C22026] text-white font-extrabold text-sm shadow-sm hover:bg-[#a61b20] active:scale-[0.98] transition-all cursor-pointer"
            >
              Siap, Bismillah Mulai!
            </button>
          </div>
        </div>
      )}

      <LogoutConfirmModal
        open={logoutModalOpen}
        loading={loggingOut}
        userName={session.fullName}
        onCancel={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
