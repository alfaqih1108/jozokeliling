"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { IDENTITY_FIELD_CATALOG, PERMISSION_CATALOG } from "@/lib/permissions";

interface RoleData {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: string[];
  requiredIdentityFields: string[];
  isSystemRole: boolean;
  userCount: number;
}

export function HrdRolesClient() {
  const [roles, setRoles] = useState<RoleData[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>(["pos:access"]);
  const [selectedIdentity, setSelectedIdentity] = useState<string[]>([
    "fullName",
    "nik",
    "phone",
  ]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const fetchRolesData = useCallback(async () => {
    const res = await fetch("/api/hrd/roles", { cache: "no-store" });
    const data = await res.json();
    return (data.roles || []) as RoleData[];
  }, []);

  const loadRoles = useCallback(async () => {
    setLoading(true);
    try {
      setRoles(await fetchRolesData());
    } finally {
      setLoading(false);
    }
  }, [fetchRolesData]);

  useEffect(() => {
    let active = true;
    fetchRolesData()
      .then((items) => {
        if (active) setRoles(items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchRolesData]);

  function toggleItem(list: string[], setList: (v: string[]) => void, key: string) {
    setList(list.includes(key) ? list.filter((i) => i !== key) : [...list, key]);
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/hrd/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code || name.toUpperCase().replace(/[^A-Z0-9]+/g, "_"),
          name,
          description,
          permissions: selectedPerms,
          requiredIdentityFields: selectedIdentity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Gagal menambah role.");
        return;
      }
      setName("");
      setCode("");
      setDescription("");
      setMessage(`Role "${data.role.name}" berhasil ditambahkan.`);
      await loadRoles();
    } finally {
      setSaving(false);
    }
  }

  const allowedPermissionsForHrd = PERMISSION_CATALOG.filter(
    (p) => p.key !== "users:manage" && p.key !== "qris:manage"
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Form Tambah Role Sesuai Kebutuhan Identitas */}
      <div className="lg:col-span-5 bg-white border-2 border-[#163F5B] rounded-2xl p-5 h-fit">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-[#C22026]" />
          <h2 className="text-base font-extrabold text-[#163F5B]">
            Tambah Role Operasional Baru
          </h2>
        </div>

        {message && (
          <div className="mb-4 rounded-xl border border-[#163F5B] bg-[#F7F4ED] px-3.5 py-2.5 text-xs font-bold text-[#163F5B]">
            {message}
          </div>
        )}

        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Nama Role *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="cth: Driver Cadangan / Barista Roastery"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Kode Role
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Otomatis jika dikosongkan (cth: DRIVER_PART_TIME)"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono text-sm focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Deskripsi Tugas
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan tanggung jawab role ini"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-2">
              Kebutuhan Data Identitas Wajib
            </label>
            <div className="grid grid-cols-2 gap-2">
              {IDENTITY_FIELD_CATALOG.map((field) => {
                const checked = selectedIdentity.includes(field.key);
                return (
                  <button
                    type="button"
                    key={field.key}
                    onClick={() =>
                      toggleItem(selectedIdentity, setSelectedIdentity, field.key)
                    }
                    className={`min-h-[42px] px-3 rounded-xl border-2 text-left text-xs font-bold transition-all cursor-pointer ${
                      checked
                        ? "border-[#163F5B] bg-[#163F5B] text-white"
                        : "border-slate-200 bg-white text-[#0F293A]"
                    }`}
                  >
                    {field.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-2">
              Hak Akses Modul
            </label>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {allowedPermissionsForHrd.map((perm) => {
                const checked = selectedPerms.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer ${
                      checked
                        ? "border-[#163F5B] bg-[#F7F4ED]"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        toggleItem(selectedPerms, setSelectedPerms, perm.key)
                      }
                      className="mt-0.5 accent-[#C22026] w-4 h-4"
                    />
                    <div>
                      <p className="text-xs font-extrabold text-[#163F5B]">
                        {perm.label}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {perm.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Tambah Role Baru"}</span>
          </button>
        </form>
      </div>

      {/* Daftar Role Terdaftar */}
      <div className="lg:col-span-7 space-y-3">
        {loading ? (
          <div className="rounded-2xl border-2 border-slate-200 p-8 text-center text-sm text-[#64748B]">
            Memuat daftar role...
          </div>
        ) : (
          roles.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base text-[#163F5B]">
                      {r.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-[#F7F4ED] text-[#163F5B] font-mono text-[11px] font-bold">
                      {r.code}
                    </span>
                  </div>
                  {r.description && (
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {r.description}
                    </p>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#163F5B]/10 text-[#163F5B] text-xs font-bold shrink-0">
                  {r.userCount} Akun
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="text-[11px] font-bold text-[#64748B]">
                  Identitas Wajib:
                </span>
                {r.requiredIdentityFields.map((f) => (
                  <span
                    key={f}
                    className="px-2 py-0.5 rounded-md border border-slate-200 text-[11px] font-semibold text-[#0F293A]"
                  >
                    {IDENTITY_FIELD_CATALOG.find((c) => c.key === f)?.label || f}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <span className="text-[11px] font-bold text-[#64748B]">
                  Akses:
                </span>
                {r.permissions.map((p) => (
                  <span
                    key={p}
                    className="px-2 py-0.5 rounded-md bg-[#163F5B]/10 text-[#163F5B] text-[11px] font-bold"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
