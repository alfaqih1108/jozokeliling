"use client";

import React, { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Clock,
  Download,
  History,
  Link2,
  Pencil,
  Plus,
  QrCode,
  Unlink,
  Upload,
  X,
} from "lucide-react";
import {
  formatDateTimeId,
  formatRupiah,
  getOperationalDateWib,
} from "@/lib/format";
import { compressImageFile } from "@/lib/image-upload";

interface QrisProfileRow {
  id: string;
  label: string;
  merchantName: string;
  nmid: string | null;
  qrisStaticPayload: string | null;
  qrisImageUrl: string | null;
  mode: string;
  isActive: boolean;
  lastEditedByName: string | null;
  lastEditedAt: string | null;
  lastEditNote: string | null;
  dailyPaidAmount: number;
  dailyPaidCount: number;
  totalPaidAmount: number;
  totalPaidCount: number;
  driverProfile: {
    id: string;
    driverCode: string;
    user: { id: string; fullName: string; username: string };
    cart: { cartCode: string } | null;
  } | null;
}

interface DriverOption {
  id: string;
  driverCode: string;
  user: { fullName: string; username: string };
  cart: { cartCode: string } | null;
  qrisProfile: { id: string; label: string } | null;
}

interface EditLogItem {
  id: string;
  action: string;
  details: string | null;
  createdAt: string;
  actorUser: { fullName: string; username: string } | null;
}

export function QrisManagerClient({ canEdit }: { canEdit: boolean }) {
  const [qrisList, setQrisList] = useState<QrisProfileRow[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [editLogs, setEditLogs] = useState<EditLogItem[]>([]);
  const [qrPreviews, setQrPreviews] = useState<Record<string, string>>({});
  const [settlementDate, setSettlementDate] = useState(() =>
    getOperationalDateWib()
  );
  const [loading, setLoading] = useState(true);

  // Create form
  const [label, setLabel] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [nmid, setNmid] = useState("");
  const [mode, setMode] = useState("EMVCO_PAYLOAD");
  const [payload, setPayload] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit modal state
  const [editTarget, setEditTarget] = useState<QrisProfileRow | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editMerchantName, setEditMerchantName] = useState("");
  const [editNmid, setEditNmid] = useState("");
  const [editMode, setEditMode] = useState("EMVCO_PAYLOAD");
  const [editPayload, setEditPayload] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editNote, setEditNote] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const fetchQrisData = useCallback(async (dateVal: string) => {
    const params = new URLSearchParams({ date: dateVal });
    const res = await fetch(`/api/qris?${params.toString()}`, {
      cache: "no-store",
    });
    const data = await res.json();
    const rows: QrisProfileRow[] = data.qrisProfiles || [];
    const previews: Record<string, string> = {};
    for (const r of rows) {
      if (r.mode === "IMAGE_STATIC" && r.qrisImageUrl) {
        previews[r.id] = r.qrisImageUrl;
      } else if (r.qrisStaticPayload) {
        previews[r.id] = await QRCode.toDataURL(r.qrisStaticPayload, {
          width: 180,
          margin: 1,
        });
      } else if (r.qrisImageUrl) {
        previews[r.id] = r.qrisImageUrl;
      }
    }
    return {
      rows,
      drivers: (data.drivers || []) as DriverOption[],
      editLogs: (data.editLogs || []) as EditLogItem[],
      previews,
    };
  }, []);

  const loadData = useCallback(
    async (dateVal = settlementDate) => {
      setLoading(true);
      try {
        const result = await fetchQrisData(dateVal);
        setQrisList(result.rows);
        setDrivers(result.drivers);
        setEditLogs(result.editLogs);
        setQrPreviews(result.previews);
      } finally {
        setLoading(false);
      }
    },
    [fetchQrisData, settlementDate]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchQrisData(settlementDate)
      .then((result) => {
        if (active) {
          setQrisList(result.rows);
          setDrivers(result.drivers);
          setEditLogs(result.editLogs);
          setQrPreviews(result.previews);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchQrisData, settlementDate]);

  async function handleQrisPhotoUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1200, 0.9);
      setter(dataUrl);
      setMsg({ type: "ok", text: "Foto QRIS berhasil diunggah dan siap disimpan." });
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memproses foto QRIS.",
      });
    }
  }

  async function handleCreateQris(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/qris", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          merchantName,
          nmid,
          mode,
          qrisStaticPayload: payload || null,
          qrisImageUrl: imageUrl || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Gagal menyimpan QRIS." });
        return;
      }
      setLabel("");
      setMerchantName("");
      setNmid("");
      setPayload("");
      setImageUrl("");
      setMsg({
        type: "ok",
        text: `QRIS ${data.qrisProfile.label} berhasil ditambahkan.`,
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  function openEditQris(q: QrisProfileRow) {
    setEditTarget(q);
    setEditLabel(q.label);
    setEditMerchantName(q.merchantName);
    setEditNmid(q.nmid || "");
    setEditMode(q.mode);
    setEditPayload(q.qrisStaticPayload || "");
    setEditImageUrl(q.qrisImageUrl || "");
    setEditIsActive(q.isActive);
    setEditNote("");
  }

  async function handleSaveEditQris(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/qris/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editLabel,
          merchantName: editMerchantName,
          nmid: editNmid || null,
          mode: editMode,
          qrisStaticPayload: editMode === "EMVCO_PAYLOAD" ? editPayload || null : null,
          qrisImageUrl: editMode === "IMAGE_STATIC" ? editImageUrl || null : null,
          isActive: editIsActive,
          lastEditNote: editNote || "Pembaruan profil QRIS",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Gagal memperbarui QRIS." });
        return;
      }
      setEditTarget(null);
      setMsg({
        type: "ok",
        text: `Profil QRIS ${data.qrisProfile.label} berhasil diperbarui.`,
      });
      await loadData();
    } finally {
      setEditSaving(false);
    }
  }

  async function handleAssign(qrisProfileId: string, driverProfileId: string | null) {
    setMsg(null);
    const res = await fetch("/api/qris/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrisProfileId, driverProfileId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal menautkan QRIS." });
      return;
    }
    setMsg({
      type: "ok",
      text: driverProfileId
        ? "QRIS berhasil ditautkan eksklusif ke driver (1 Driver = 1 QRIS)."
        : "Penautan QRIS dilepas.",
    });
    await loadData();
  }

  function handleExportCsv() {
    const headers = [
      "Tanggal Rekonsiliasi (WIB)",
      "Label QRIS",
      "Merchant Name",
      "NMID",
      "Driver Code",
      "Driver Name",
      "ID Gerobak",
      "Transaksi Tanggal Ini",
      "Settlement Tanggal Ini (IDR)",
      "Total Transaksi Akumulasi",
      "Total Settlement Akumulasi (IDR)",
    ];
    const rows = qrisList.map((q) => [
      settlementDate,
      q.label,
      q.merchantName,
      q.nmid || "-",
      q.driverProfile?.driverCode || "Belum Ditautkan",
      q.driverProfile?.user.fullName || "-",
      q.driverProfile?.cart?.cartCode || "-",
      String(q.dailyPaidCount ?? 0),
      String(q.dailyPaidAmount ?? 0),
      String(q.totalPaidCount),
      String(q.totalPaidAmount),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rekonsiliasi-qris-jozo-${settlementDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const dailyGrandTotal = qrisList.reduce(
    (sum, q) => sum + (q.dailyPaidAmount ?? 0),
    0
  );
  const dailyGrandCount = qrisList.reduce(
    (sum, q) => sum + (q.dailyPaidCount ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`rounded-xl border-2 px-4 py-3 text-sm font-bold ${
            msg.type === "err"
              ? "border-[#C22026] bg-[#C22026]/5 text-[#C22026]"
              : "border-[#163F5B] bg-[#F7F4ED] text-[#163F5B]"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Summary & Export */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#F7F4ED] border-2 border-[#163F5B] rounded-2xl p-4">
        <div>
          <p className="text-xs font-extrabold uppercase text-[#163F5B]">
            Aturan Ketat 1 Driver = 1 QRIS Berbeda
          </p>
          <p className="text-xs text-[#64748B] mt-0.5">
            Total Settlement QRIS tanggal <strong>{settlementDate}</strong>:{" "}
            <strong className="text-[#C22026]">
              {formatRupiah(dailyGrandTotal)}
            </strong>{" "}
            ({dailyGrandCount} trx lunas).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <label className="sr-only">Tanggal Rekonsiliasi</label>
            <input
              type="date"
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
              className="min-h-[46px] px-3.5 rounded-xl border-2 border-[#163F5B] bg-white text-xs font-extrabold text-[#163F5B]"
            />
          </div>
          <button
            onClick={handleExportCsv}
            className="min-h-[46px] px-4 rounded-xl bg-[#163F5B] text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor Rekonsiliasi CSV</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canEdit && (
          <div className="lg:col-span-4 bg-white border-2 border-[#163F5B] rounded-2xl p-5 h-fit">
            <div className="flex items-center gap-2 mb-4">
              <QrCode className="w-5 h-5 text-[#C22026]" />
              <h2 className="text-base font-extrabold text-[#163F5B]">
                Tambah Profil QRIS Baru
              </h2>
            </div>
            <form onSubmit={handleCreateQris} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Label QRIS *
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value.toUpperCase())}
                  placeholder="cth: QRIS-JOZO-05"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono font-bold focus:border-[#163F5B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Nama Merchant QRIS *
                </label>
                <input
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  placeholder="cth: JOZO JOLING - RUDI"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  NMID
                </label>
                <input
                  type="text"
                  value={nmid}
                  onChange={(e) => setNmid(e.target.value)}
                  placeholder="cth: ID1026000505"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono focus:border-[#163F5B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Mode QRIS
                </label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
                >
                  <option value="EMVCO_PAYLOAD">
                    EMVCo Dynamic-Injection (Nominal Otomatis)
                  </option>
                  <option value="IMAGE_STATIC">
                    Gambar / Foto QRIS Statis (Upload)
                  </option>
                </select>
              </div>
              {mode === "EMVCO_PAYLOAD" ? (
                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    String Payload QRIS (Opsional untuk simulasi)
                  </label>
                  <textarea
                    rows={3}
                    value={payload}
                    onChange={(e) => setPayload(e.target.value)}
                    placeholder="Tempel string QRIS EMVCo (000201...) atau kosongkan untuk auto-generate payload valid."
                    className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white font-mono text-xs focus:border-[#163F5B] focus:outline-none"
                  />
                </div>
              ) : (
                <div className="rounded-xl border-2 border-[#163F5B]/20 bg-[#F7F4ED] p-3 space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B]">
                    Upload Foto / Gambar QRIS Statis *
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-20 h-20 rounded-xl border-2 border-[#163F5B]/30 bg-white flex items-center justify-center overflow-hidden shrink-0">
                      {imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={imageUrl}
                          alt="Preview QRIS Statis"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <QrCode className="w-7 h-7 text-slate-300" />
                      )}
                    </div>
                    <label className="flex-1 min-h-[46px] px-3 rounded-xl border-2 border-dashed border-[#163F5B] bg-white flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#163F5B] cursor-pointer hover:bg-slate-50">
                      <Upload className="w-4 h-4 text-[#C22026]" />
                      <span>Upload Foto QRIS</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleQrisPhotoUpload(e, setImageUrl)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Atau tempel URL gambar QRIS..."
                    className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs focus:border-[#163F5B] focus:outline-none"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? "Menyimpan..." : "Simpan Profil QRIS"}</span>
              </button>
            </form>
          </div>
        )}

        <div
          className={`${
            canEdit ? "lg:col-span-8" : "lg:col-span-12"
          } grid grid-cols-1 md:grid-cols-2 gap-4 h-fit`}
        >
          {loading ? (
            <div className="md:col-span-2 rounded-2xl border-2 border-slate-200 p-8 text-center text-sm text-[#64748B]">
              Memuat daftar QRIS driver...
            </div>
          ) : (
            qrisList.map((q) => (
              <div
                key={q.id}
                className={`rounded-2xl border-2 bg-white p-4 flex flex-col justify-between gap-3 ${
                  q.isActive ? "border-[#163F5B]/25" : "border-slate-200 opacity-75"
                }`}
              >
                <div className="flex gap-3.5">
                  <div className="w-24 h-24 shrink-0 rounded-xl border-2 border-[#163F5B] bg-white p-1 flex items-center justify-center">
                    {qrPreviews[q.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrPreviews[q.id]}
                        alt={q.label}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <QrCode className="w-8 h-8 text-slate-300" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-[#163F5B] text-white font-mono text-[11px] font-bold">
                        {q.label}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditQris(q)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-[#163F5B]/40 text-[#163F5B] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#163F5B] hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                      )}
                    </div>
                    <h3 className="font-extrabold text-sm text-[#163F5B] mt-1 truncate">
                      {q.merchantName}
                    </h3>
                    <p className="text-[11px] font-mono text-[#64748B]">
                      NMID: {q.nmid || "-"} • {q.mode === "IMAGE_STATIC" ? "Statis Foto" : "EMVCo"}
                    </p>
                    <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[11px] font-bold text-[#163F5B]">
                          Hari dipilih ({q.dailyPaidCount ?? 0} trx)
                        </p>
                        <p className="text-base font-extrabold text-[#C22026]">
                          {formatRupiah(q.dailyPaidAmount ?? 0)}
                        </p>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 text-[11px] text-[#64748B]">
                        <span>Total Akumulasi ({q.totalPaidCount} trx)</span>
                        <span className="font-bold text-[#163F5B]">
                          {formatRupiah(q.totalPaidAmount)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Last Edit Audit Info */}
                <div className="rounded-lg bg-[#F7F4ED] px-3 py-2 text-[11px] text-[#64748B] flex items-start gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#163F5B] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[#163F5B]">Edit terakhir: </span>
                    {q.lastEditedAt ? (
                      <>
                        {q.lastEditedByName || "Admin"} ({formatDateTimeId(q.lastEditedAt)})
                        {q.lastEditNote ? ` — "${q.lastEditNote}"` : ""}
                      </>
                    ) : (
                      "Belum pernah diubah"
                    )}
                  </div>
                </div>

                {/* 1-to-1 Driver Binding */}
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3">
                  {q.driverProfile ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase text-emerald-700">
                          Terpasang Eksklusif ke Driver
                        </p>
                        <p className="text-xs font-extrabold text-[#163F5B] truncate">
                          {q.driverProfile.user.fullName} (
                          {q.driverProfile.driverCode})
                        </p>
                      </div>
                      {canEdit && (
                        <button
                          onClick={() => handleAssign(q.id, null)}
                          className="min-h-[38px] px-2.5 rounded-lg border border-red-200 text-[#C22026] text-xs font-bold inline-flex items-center gap-1 hover:bg-red-50 cursor-pointer shrink-0"
                        >
                          <Unlink className="w-3.5 h-3.5" /> Lepas
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-extrabold uppercase text-amber-700 flex items-center gap-1">
                        <Link2 className="w-3 h-3" /> Belum Terhubung ke Driver
                      </p>
                      {canEdit && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) handleAssign(q.id, e.target.value);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-lg border-2 border-[#163F5B]/30 bg-white text-xs font-bold text-[#163F5B]"
                        >
                          <option value="">-- Tautkan ke Driver --</option>
                          {drivers.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.user.fullName} ({d.driverCode})
                              {d.qrisProfile ? ` [Punya ${d.qrisProfile.label}]` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Audit Log Perubahan QRIS */}
      <div className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-5 h-5 text-[#C22026]" />
          <h3 className="text-sm font-extrabold uppercase text-[#163F5B]">
            Log Perubahan & Penautan QRIS Terakhir
          </h3>
        </div>
        {editLogs.length === 0 ? (
          <p className="text-xs text-[#64748B]">Belum ada log perubahan.</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {editLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs"
              >
                <div>
                  <span className="px-2 py-0.5 rounded bg-[#163F5B] text-white font-mono text-[10px] font-bold mr-2">
                    {log.action}
                  </span>
                  <span className="font-semibold text-[#0F293A]">
                    {log.details || "-"}
                  </span>
                </div>
                <span className="text-[11px] text-[#64748B] shrink-0">
                  {log.actorUser?.fullName || "Sistem"} • {formatDateTimeId(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Edit QRIS */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border-2 border-[#163F5B] rounded-2xl p-5 sm:p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#163F5B]">
                  Edit Profil QRIS — {editTarget.label}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Ganti gambar/payload QRIS, merchant name, atau status aktif.
                </p>
              </div>
              <button
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditQris} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Label QRIS *
                </label>
                <input
                  type="text"
                  required
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value.toUpperCase())}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Nama Merchant QRIS *
                </label>
                <input
                  type="text"
                  required
                  value={editMerchantName}
                  onChange={(e) => setEditMerchantName(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  NMID
                </label>
                <input
                  type="text"
                  value={editNmid}
                  onChange={(e) => setEditNmid(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Mode QRIS
                </label>
                <select
                  value={editMode}
                  onChange={(e) => setEditMode(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
                >
                  <option value="EMVCO_PAYLOAD">
                    EMVCo Dynamic-Injection (Nominal Otomatis)
                  </option>
                  <option value="IMAGE_STATIC">
                    Gambar / Foto QRIS Statis (Upload)
                  </option>
                </select>
              </div>

              {editMode === "EMVCO_PAYLOAD" ? (
                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    String Payload QRIS
                  </label>
                  <textarea
                    rows={3}
                    value={editPayload}
                    onChange={(e) => setEditPayload(e.target.value)}
                    placeholder="Kosongkan untuk generate ulang payload valid dari Merchant Name."
                    className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white font-mono text-xs"
                  />
                </div>
              ) : (
                <div className="rounded-xl border-2 border-[#163F5B]/20 bg-[#F7F4ED] p-3 space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B]">
                    Upload / Ganti Foto QRIS Statis *
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-20 h-20 rounded-xl border-2 border-[#163F5B]/30 bg-white flex items-center justify-center overflow-hidden shrink-0">
                      {editImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={editImageUrl}
                          alt="Preview QRIS Edit"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <QrCode className="w-7 h-7 text-slate-300" />
                      )}
                    </div>
                    <label className="flex-1 min-h-[46px] px-3 rounded-xl border-2 border-dashed border-[#163F5B] bg-white flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#163F5B] cursor-pointer">
                      <Upload className="w-4 h-4 text-[#C22026]" />
                      <span>Upload Foto QRIS Baru</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleQrisPhotoUpload(e, setEditImageUrl)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={editImageUrl}
                    onChange={(e) => setEditImageUrl(e.target.value)}
                    placeholder="Atau URL gambar QRIS..."
                    className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                  Catatan Alasan Edit (Log Audit)
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="cth: Ganti QRIS merchant bank baru"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-slate-300 bg-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#163F5B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#C22026]"
                />
                <span>Status QRIS Aktif Digunakan</span>
              </label>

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
                  className="flex-1 min-h-[48px] rounded-xl bg-[#163F5B] text-white font-extrabold cursor-pointer"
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
