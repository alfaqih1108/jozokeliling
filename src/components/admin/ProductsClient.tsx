"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Coffee,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { compressImageFile } from "@/lib/image-upload";

interface ProductItem {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  imageUrl: string;
  isAvailable: boolean;
}

const PRESET_IMAGES = [
  { label: "Kopi Susu Gula Aren", url: "/menu/kopi-susu-gula-aren.svg" },
  { label: "Americano Ice", url: "/menu/americano-ice.svg" },
  { label: "Caramel Macchiato", url: "/menu/caramel-macchiato.svg" },
  { label: "Espresso Tonic", url: "/menu/espresso-tonic.svg" },
  { label: "Matcha Latte", url: "/menu/matcha-latte.svg" },
  { label: "Chocolate Classic", url: "/menu/chocolate-classic.svg" },
  { label: "Butter Croissant", url: "/menu/croissant-butter.svg" },
  { label: "Banana Bread", url: "/menu/banana-bread.svg" },
];

export function ProductsClient({
  initialProducts,
}: {
  initialProducts?: ProductItem[];
} = {}) {
  const [products, setProducts] = useState<ProductItem[]>(
    initialProducts ?? []
  );
  const [loading, setLoading] = useState(!initialProducts);

  // Create form state
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Kopi Susu");
  const [price, setPrice] = useState("15000");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("/menu/kopi-susu-gula-aren.svg");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit modal state
  const [editTarget, setEditTarget] = useState<ProductItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("Kopi Susu");
  const [editPrice, setEditPrice] = useState("15000");
  const [editDescription, setEditDescription] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const [editUploadedName, setEditUploadedName] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);

  const fetchProductsData = useCallback(async () => {
    const res = await fetch("/api/products", { cache: "no-store" });
    const data = await res.json();
    return (data.products || []) as ProductItem[];
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      setProducts(await fetchProductsData());
    } finally {
      setLoading(false);
    }
  }, [fetchProductsData]);

  useEffect(() => {
    if (initialProducts) return;
    let active = true;
    fetchProductsData()
      .then((items) => {
        if (active) setProducts(items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchProductsData, initialProducts]);

  async function handleFileUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    setTargetUrl: (val: string) => void,
    setFileName: (name: string | null) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.82);
      setTargetUrl(compressed);
      setFileName(file.name);
      setMsg(`Foto "${file.name}" berhasil dikompres & siap disimpan.`);
    } catch (err) {
      setMsg(
        err instanceof Error ? err.message : "Gagal memproses foto produk."
      );
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          price: Number(price),
          description,
          imageUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Gagal menambah menu.");
        return;
      }
      setName("");
      setDescription("");
      setUploadedFileName(null);
      setMsg(
        `Menu "${data.product.name}" berhasil ditambahkan dengan foto & harga.`
      );
      await loadProducts();
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(prod: ProductItem) {
    setEditTarget(prod);
    setEditName(prod.name);
    setEditCategory(prod.category);
    setEditPrice(String(prod.price));
    setEditDescription(prod.description || "");
    setEditImageUrl(prod.imageUrl);
    setEditUploadedName(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/products/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          category: editCategory,
          price: Number(editPrice),
          description: editDescription,
          imageUrl: editImageUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Gagal memperbarui menu.");
        return;
      }
      setEditTarget(null);
      setMsg(`Menu "${data.product.name}" & fotonya berhasil diperbarui.`);
      await loadProducts();
    } finally {
      setEditSaving(false);
    }
  }

  async function toggleAvailability(prod: ProductItem) {
    await fetch(`/api/products/${prod.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !prod.isAvailable }),
    });
    await loadProducts();
  }

  async function handleDelete(prod: ProductItem) {
    const res = await fetch(`/api/products/${prod.id}`, { method: "DELETE" });
    const data = await res.json();
    if (data.message) setMsg(data.message);
    await loadProducts();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Form Tambah Menu */}
      <div className="lg:col-span-4 bg-white border-2 border-[#163F5B] rounded-2xl p-5 h-fit">
        <div className="flex items-center gap-2 mb-4">
          <Coffee className="w-5 h-5 text-[#C22026]" />
          <h2 className="text-base font-extrabold text-[#163F5B]">
            Tambah Menu Baru
          </h2>
        </div>

        {msg && (
          <div className="mb-4 rounded-xl border border-[#163F5B] bg-[#F7F4ED] px-3.5 py-2.5 text-xs font-bold text-[#163F5B]">
            {msg}
          </div>
        )}

        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Nama Menu *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="cth: Jozo Oat Latte"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
              >
                <option value="Kopi Susu">Kopi Susu</option>
                <option value="Black Coffee">Black Coffee</option>
                <option value="Signature">Signature</option>
                <option value="Non-Coffee">Non-Coffee</option>
                <option value="Snack">Snack</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                Harga (Rp) *
              </label>
              <input
                type="number"
                required
                min={1000}
                step={500}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Deskripsi Singkat
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Keterangan rasa / komposisi"
              className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          {/* Gambar Produk untuk POS Penjual */}
          <div className="rounded-xl border-2 border-[#163F5B]/20 bg-[#F7F4ED] p-3 space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#163F5B]">
              <ImagePlus className="w-4 h-4 text-[#C22026]" />
              Foto / Ilustrasi Menu (Tampil di POS)
            </label>

            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt="Preview menu"
                className="w-20 h-16 object-cover rounded-xl border-2 border-[#163F5B]/30 bg-white"
              />
              <label className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-dashed border-[#163F5B]/40 bg-white flex items-center justify-center gap-1.5 text-xs font-bold text-[#163F5B] cursor-pointer hover:border-[#163F5B]">
                <Upload className="w-4 h-4" />
                <span>Upload Foto Menu</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    handleFileUpload(e, setImageUrl, setUploadedFileName)
                  }
                  className="hidden"
                />
              </label>
            </div>

            {uploadedFileName && (
              <p className="text-[11px] font-bold text-emerald-700">
                ✓ Foto terpasang: {uploadedFileName}
              </p>
            )}

            <select
              value={
                PRESET_IMAGES.some((p) => p.url === imageUrl) ? imageUrl : ""
              }
              onChange={(e) => {
                if (e.target.value) {
                  setImageUrl(e.target.value);
                  setUploadedFileName(null);
                }
              }}
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#163F5B]"
            >
              <option value="">-- Atau pilih ilustrasi JOZO --</option>
              {PRESET_IMAGES.map((p) => (
                <option key={p.url} value={p.url}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Simpan Menu"}</span>
          </button>
        </form>
      </div>

      {/* Daftar Menu */}
      <div className="lg:col-span-8">
        {loading ? (
          <div className="rounded-2xl border-2 border-slate-200 p-8 text-center text-sm text-[#64748B]">
            Memuat katalog menu...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {products.map((prod) => (
              <div
                key={prod.id}
                className={`rounded-2xl border-2 bg-white overflow-hidden flex flex-col justify-between ${
                  prod.isAvailable
                    ? "border-[#163F5B]/25"
                    : "border-slate-200 opacity-70"
                }`}
              >
                <div>
                  <div className="relative h-40 bg-[#F7F4ED] border-b border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-white/95 border border-[#163F5B]/20 text-[11px] font-extrabold text-[#163F5B]">
                      {prod.category}
                    </span>
                    <span
                      className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold ${
                        prod.isAvailable
                          ? "bg-emerald-600 text-white"
                          : "bg-red-600 text-white"
                      }`}
                    >
                      {prod.isAvailable ? "TERSEDIA" : "HABIS"}
                    </span>
                  </div>

                  <div className="p-3.5">
                    <h3 className="font-extrabold text-sm text-[#163F5B]">
                      {prod.name}
                    </h3>
                    <p className="text-base font-extrabold text-[#C22026] mt-1">
                      {formatRupiah(prod.price)}
                    </p>
                    {prod.description && (
                      <p className="text-xs text-[#64748B] mt-1 line-clamp-2">
                        {prod.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="p-3 pt-0 flex gap-2">
                  <button
                    onClick={() => openEditModal(prod)}
                    className="min-h-[42px] px-3 rounded-xl border-2 border-[#163F5B] text-xs font-bold text-[#163F5B] inline-flex items-center justify-center gap-1 hover:bg-[#163F5B] hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => toggleAvailability(prod)}
                    className="flex-1 min-h-[42px] px-2.5 rounded-xl border-2 border-[#163F5B]/30 text-xs font-bold text-[#163F5B] inline-flex items-center justify-center gap-1 hover:border-[#163F5B] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{prod.isAvailable ? "Habis" : "Tersedia"}</span>
                  </button>
                  <button
                    onClick={() => handleDelete(prod)}
                    aria-label="Hapus menu"
                    className="min-h-[42px] min-w-[42px] rounded-xl border-2 border-red-200 text-[#C22026] flex items-center justify-center hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Edit Menu & Foto */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border-2 border-[#163F5B] rounded-2xl p-5 sm:p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#163F5B]">
                  Edit Menu & Foto Produk
                </h2>
                <p className="text-xs text-[#64748B]">
                  Perubahan foto & harga langsung tampil di POS Penjual.
                </p>
              </div>
              <button
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Nama Menu *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Kategori
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
                  >
                    <option value="Kopi Susu">Kopi Susu</option>
                    <option value="Black Coffee">Black Coffee</option>
                    <option value="Signature">Signature</option>
                    <option value="Non-Coffee">Non-Coffee</option>
                    <option value="Snack">Snack</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Harga (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Deskripsi
                </label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-slate-300 bg-white"
                />
              </div>

              <div className="rounded-xl border-2 border-[#163F5B]/20 bg-[#F7F4ED] p-3 space-y-2.5">
                <label className="block text-xs font-extrabold uppercase text-[#163F5B]">
                  Ganti Foto Menu
                </label>
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={editImageUrl}
                    alt="Preview edit menu"
                    className="w-24 h-20 object-cover rounded-xl border-2 border-[#163F5B]/30 bg-white"
                  />
                  <label className="flex-1 min-h-[46px] px-3 rounded-xl border-2 border-dashed border-[#163F5B] bg-white flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#163F5B] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#C22026]" />
                    <span>Upload Foto Baru</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        handleFileUpload(
                          e,
                          setEditImageUrl,
                          setEditUploadedName
                        )
                      }
                      className="hidden"
                    />
                  </label>
                </div>
                {editUploadedName && (
                  <p className="text-[11px] font-bold text-emerald-700">
                    ✓ Foto baru dipilih: {editUploadedName}
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="flex-1 min-h-[48px] rounded-xl border-2 border-slate-300 font-bold text-[#64748B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold cursor-pointer"
                >
                  {editSaving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
