"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Truck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import {
  formatDateTimeId,
  formatRupiah,
  getOperationalDateWib,
} from "@/lib/format";
import { IDENTITY_FIELD_CATALOG } from "@/lib/permissions";

interface RoleItem {
  id: string;
  code: string;
  name: string;
  permissions: string[];
  requiredIdentityFields: string[];
}

interface CartItem {
  id: string;
  cartCode: string;
  cartName: string;
  condition: string;
  driverProfile: { id: string; driverCode: string } | null;
}

interface UserRow {
  id: string;
  username: string;
  managedPassword: string | null;
  fullName: string;
  nik: string | null;
  phone: string | null;
  address: string | null;
  joinDate: string | null;
  status: string;
  role: { id: string; code: string; name: string };
  driverProfile: {
    id: string;
    driverCode: string;
    assignedArea: string | null;
    dailyTarget: number;
    cart: { id: string; cartCode: string; cartName: string } | null;
    qrisProfile: { id: string; label: string; merchantName: string } | null;
  } | null;
  latestShift: {
    status: string;
    startedAt: string;
    endedAt: string | null;
  } | null;
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALL_CHARS = UPPER + LOWER + DIGITS;

function randomIndex(max: number): number {
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Generates an unambiguous 10-character random password (uppercase + lowercase + digits).
 */
function generateRandomPassword10(): string {
  const chars: string[] = [
    UPPER[randomIndex(UPPER.length)],
    LOWER[randomIndex(LOWER.length)],
    DIGITS[randomIndex(DIGITS.length)],
  ];
  while (chars.length < 10) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

function suggestUniqueUsername(
  fullName: string,
  roleCode: string,
  existingUsers: UserRow[]
): string {
  const used = new Set(existingUsers.map((u) => u.username.toLowerCase()));
  const parts = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const base =
    parts.length >= 2
      ? `${parts[0]}.${parts[1]}`
      : parts.length === 1
      ? parts[0]
      : roleCode.toLowerCase();

  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}${n}`)) {
    n += 1;
  }
  return `${base}${n}`;
}

export function HrdDriversClient({
  currentRoleCode,
}: {
  currentRoleCode: string;
}) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [carts, setCarts] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Create form state
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [username, setUsername] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState(() => generateRandomPassword10());
  const [fullName, setFullName] = useState("");
  const [nik, setNik] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [joinDate, setJoinDate] = useState(() => getOperationalDateWib());
  const [driverCode, setDriverCode] = useState("");
  const [cartId, setCartId] = useState("");
  const [assignedArea, setAssignedArea] = useState("");
  const [dailyTarget, setDailyTarget] = useState("500000");

  // Quick Reset / Ganti Password modal
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [newResetPwd, setNewResetPwd] = useState("");
  const [forceChangeOnNextLogin, setForceChangeOnNextLogin] = useState(false);

  // Edit user & driver modal (includes Username & Password editor)
  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(true);
  const [editFullName, setEditFullName] = useState("");
  const [editNik, setEditNik] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editJoinDate, setEditJoinDate] = useState("");
  const [editRoleId, setEditRoleId] = useState("");
  const [editDriverCode, setEditDriverCode] = useState("");
  const [editCartId, setEditCartId] = useState("");
  const [editArea, setEditArea] = useState("");
  const [editTargetSales, setEditTargetSales] = useState("500000");
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const fetchHrdBundle = useCallback(async () => {
    const [uRes, rRes, cRes] = await Promise.all([
      fetch("/api/hrd/users", { cache: "no-store" }),
      fetch("/api/hrd/roles", { cache: "no-store" }),
      fetch("/api/hrd/carts", { cache: "no-store" }),
    ]);
    const [uData, rData, cData] = await Promise.all([
      uRes.json(),
      rRes.json(),
      cRes.json(),
    ]);
    return {
      users: (uData.users || []) as UserRow[],
      roles: (rData.roles || []) as RoleItem[],
      carts: (cData.carts || []) as CartItem[],
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchHrdBundle();
      setUsers(bundle.users);
      setRoles(bundle.roles);
      setSelectedRoleId((prev) => {
        if (prev || bundle.roles.length === 0) return prev;
        const defaultDriver = bundle.roles.find((r) => r.code === "DRIVER");
        return defaultDriver?.id || bundle.roles[0].id;
      });
      setCarts(bundle.carts);
    } finally {
      setLoading(false);
    }
  }, [fetchHrdBundle]);

  useEffect(() => {
    let active = true;
    fetchHrdBundle()
      .then((bundle) => {
        if (!active) return;
        setUsers(bundle.users);
        setRoles(bundle.roles);
        setSelectedRoleId((prev) => {
          if (prev || bundle.roles.length === 0) return prev;
          const defaultDriver = bundle.roles.find((r) => r.code === "DRIVER");
          return defaultDriver?.id || bundle.roles[0].id;
        });
        setCarts(bundle.carts);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchHrdBundle]);

  function showToastMsg(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  }

  async function copyCredentials(u: UserRow) {
    const text = u.managedPassword
      ? `Akun JOZO (${u.fullName})\nUsername: ${u.username}\nPassword: ${u.managedPassword}`
      : `Username: ${u.username}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(u.id);
      setTimeout(() => setCopiedId(null), 2000);
      showToastMsg(`Kredensial @${u.username} berhasil disalin.`);
    } catch {
      showToastMsg("Gagal menyalin ke clipboard.");
    }
  }

  async function handleGenerateDriverId() {
    const res = await fetch("/api/hrd/generate-driver-id", {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      setDriverCode(data.driverCode);
    }
  }

  const selectedRole = roles.find((r) => r.id === selectedRoleId);
  const requiredFields = selectedRole?.requiredIdentityFields ?? [];
  const isFieldRequired = (key: string) => requiredFields.includes(key);
  const isDriverLikeRole =
    selectedRole?.code === "DRIVER" ||
    selectedRole?.permissions.includes("pos:access") ||
    isFieldRequired("cartId");

  function openCreateModal() {
    setFormError(null);
    setFullName("");
    setUsername("");
    setUsernameTouched(false);
    setPassword(generateRandomPassword10());
    setNik("");
    setPhone("");
    setAddress("");
    setDriverCode("");
    setCartId("");
    setAssignedArea("");
    setModalOpen(true);
    handleGenerateDriverId();
  }

  function handleFullNameChange(val: string) {
    setFullName(val);
    if (!usernameTouched) {
      setUsername(
        val.trim()
          ? suggestUniqueUsername(val, selectedRole?.code || "user", users)
          : ""
      );
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/hrd/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          fullName,
          nik: nik || null,
          phone: phone || null,
          address: address || null,
          joinDate,
          roleId: selectedRoleId,
          mustChangePassword: false,
          driverCode: isDriverLikeRole ? driverCode : null,
          cartId: cartId || null,
          assignedArea: assignedArea || null,
          dailyTarget: Number(dailyTarget) || 500000,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Gagal membuat akun.");
        return;
      }

      setModalOpen(false);
      if (data.user?.id) {
        setRevealedIds((prev) => ({ ...prev, [data.user.id]: true }));
      }
      showToastMsg(
        `Akun @${data.user?.username} dibuat dengan password: ${data.user?.managedPassword}`
      );
      await loadAll();
    } catch {
      setFormError("Terjadi kesalahan jaringan.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStatus(user: UserRow) {
    const nextStatus = user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const res = await fetch(`/api/hrd/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      showToastMsg(
        `Status ${user.fullName} diubah menjadi ${
          nextStatus === "ACTIVE" ? "AKTIF" : "NON-AKTIF"
        }.`
      );
      await loadAll();
    } else {
      const data = await res.json();
      showToastMsg(data.error || "Gagal mengubah status.");
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    const res = await fetch(`/api/hrd/users/${resetTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        password: newResetPwd,
        mustChangePassword: forceChangeOnNextLogin,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      const targetId = resetTarget.id;
      setRevealedIds((prev) => ({ ...prev, [targetId]: true }));
      showToastMsg(
        `Password @${resetTarget.username} berhasil diperbarui menjadi: ${newResetPwd}`
      );
      setResetTarget(null);
      await loadAll();
    } else {
      showToastMsg(data.error || "Gagal memperbarui password.");
    }
  }

  function openEditModal(user: UserRow) {
    setEditTarget(user);
    setEditUsername(user.username);
    setEditPassword(user.managedPassword || generateRandomPassword10());
    setShowEditPassword(true);
    setEditFullName(user.fullName);
    setEditNik(user.nik || "");
    setEditPhone(user.phone || "");
    setEditAddress(user.address || "");
    setEditJoinDate(
      user.joinDate ? new Date(user.joinDate).toISOString().slice(0, 10) : ""
    );
    setEditRoleId(user.role.id);
    setEditDriverCode(user.driverProfile?.driverCode || "");
    setEditCartId(user.driverProfile?.cart?.id || "");
    setEditArea(user.driverProfile?.assignedArea || "");
    setEditTargetSales(String(user.driverProfile?.dailyTarget ?? 500000));
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/hrd/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: editUsername,
          password: editPassword.trim() ? editPassword.trim() : undefined,
          mustChangePassword: false,
          fullName: editFullName,
          nik: editNik || null,
          phone: editPhone || null,
          address: editAddress || null,
          joinDate: editJoinDate || undefined,
          roleId: editRoleId,
          driverCode: editTarget.driverProfile ? editDriverCode : undefined,
          cartId: editTarget.driverProfile ? editCartId || null : undefined,
          assignedArea: editTarget.driverProfile ? editArea || null : undefined,
          dailyTarget: editTarget.driverProfile
            ? Number(editTargetSales) || 500000
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Gagal menyimpan perubahan akun.");
        return;
      }
      setEditTarget(null);
      showToastMsg(`Data & kredensial akun ${editFullName} berhasil diperbarui.`);
      await loadAll();
    } catch {
      setEditError("Terjadi kesalahan jaringan.");
    } finally {
      setEditSaving(false);
    }
  }

  const availableCarts = carts.filter((c) => !c.driverProfile);

  const filteredUsers = users.filter((u) => {
    const matchRole = roleFilter === "ALL" || u.role.code === roleFilter;
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.driverProfile?.driverCode ?? "").toLowerCase().includes(q) ||
      (u.driverProfile?.cart?.cartCode ?? "").toLowerCase().includes(q);
    return matchRole && matchSearch;
  });

  const assignableRoles = roles.filter(
    (r) => currentRoleCode === "SUPER_ADMIN" || r.code !== "SUPER_ADMIN"
  );

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl border-2 border-[#163F5B] bg-[#F7F4ED] px-4 py-3 text-sm font-bold text-[#163F5B]">
          {toast}
        </div>
      )}

      {/* Top Action & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border-2 border-[#163F5B] rounded-2xl p-4">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, ID Driver, ID Gerobak..."
              className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border-2 border-slate-200 bg-white text-sm font-medium focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="min-h-[46px] px-3.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold text-[#163F5B] focus:border-[#163F5B] focus:outline-none"
          >
            <option value="ALL">Semua Role</option>
            {roles.map((r) => (
              <option key={r.id} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={openCreateModal}
          className="min-h-[48px] px-5 rounded-xl bg-[#C22026] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#a61b20] active:scale-[0.98] transition-all cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Tambah Akun & Driver</span>
        </button>
      </div>

      {/* Responsive Cards */}
      {loading ? (
        <div className="rounded-2xl border-2 border-slate-200 p-10 text-center text-sm font-semibold text-[#64748B]">
          Memuat data karyawan & driver...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredUsers.map((u) => {
            const canManageThisUser =
              currentRoleCode === "SUPER_ADMIN" || u.role.code !== "SUPER_ADMIN";
            const isRevealed = Boolean(revealedIds[u.id]);

            return (
              <div
                key={u.id}
                className="rounded-2xl border-2 border-[#163F5B]/20 hover:border-[#163F5B] bg-white p-4 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-base text-[#163F5B]">
                        {u.fullName}
                      </h3>
                      <p className="text-xs font-mono text-[#64748B]">
                        @{u.username} {u.phone ? `• ${u.phone}` : ""}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        u.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {u.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2.5 py-1 rounded-lg bg-[#163F5B] text-white text-[11px] font-bold">
                      {u.role.name}
                    </span>
                    {u.driverProfile && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#F7F4ED] border border-[#163F5B]/20 text-[#163F5B] text-[11px] font-mono font-bold">
                        {u.driverProfile.driverCode}
                      </span>
                    )}
                    {u.driverProfile?.cart && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                        <Truck className="w-3 h-3" />
                        {u.driverProfile.cart.cartCode}
                      </span>
                    )}
                  </div>

                  {/* Credential Box (Username + 10-Char Password View & Copy) */}
                  {canManageThisUser && (
                    <div className="rounded-xl border border-[#163F5B]/20 bg-[#F8FAFC] px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#64748B] font-semibold">
                          Username:
                        </span>
                        <span className="font-mono font-extrabold text-[#163F5B]">
                          {u.username}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#64748B] font-semibold">
                          Password:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-extrabold text-[#C22026] tracking-wide">
                            {u.managedPassword
                              ? isRevealed
                                ? u.managedPassword
                                : "••••••••••"
                              : "Belum diset"}
                          </span>
                          {u.managedPassword && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedIds((prev) => ({
                                  ...prev,
                                  [u.id]: !prev[u.id],
                                }))
                              }
                              title={
                                isRevealed
                                  ? "Sembunyikan password"
                                  : "Lihat password"
                              }
                              className="p-1 rounded-md hover:bg-slate-200/70 text-[#163F5B] cursor-pointer"
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyCredentials(u)}
                            title="Salin username & password"
                            className="p-1 rounded-md hover:bg-slate-200/70 text-[#163F5B] cursor-pointer"
                          >
                            {copiedId === u.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="text-xs text-[#64748B] space-y-1 pt-1 border-t border-slate-100">
                    {u.nik && (
                      <p>
                        NIK:{" "}
                        <span className="font-mono text-[#0F293A]">{u.nik}</span>
                      </p>
                    )}
                    {u.driverProfile && (
                      <>
                        <p>
                          QRIS:{" "}
                          <span className="font-bold text-[#163F5B]">
                            {u.driverProfile.qrisProfile?.label ||
                              "Belum Ditautkan"}
                          </span>
                        </p>
                        <p>
                          Target Harian:{" "}
                          <span className="font-bold text-[#0F293A]">
                            {formatRupiah(u.driverProfile.dailyTarget)}
                          </span>
                        </p>
                      </>
                    )}
                    {u.latestShift && (
                      <p>
                        Shift Terakhir:{" "}
                        <span
                          className={`font-bold ${
                            u.latestShift.status === "OPEN"
                              ? "text-emerald-700"
                              : "text-[#64748B]"
                          }`}
                        >
                          {u.latestShift.status}
                        </span>{" "}
                        ({formatDateTimeId(u.latestShift.startedAt)})
                      </p>
                    )}
                  </div>
                </div>

                {canManageThisUser && (
                  <div className="flex gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => openEditModal(u)}
                      className="min-h-[44px] px-3 rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#163F5B] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => handleToggleStatus(u)}
                      className={`flex-1 min-h-[44px] px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        u.status === "ACTIVE"
                          ? "border-red-200 text-[#C22026] hover:bg-red-50"
                          : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {u.status === "ACTIVE" ? (
                        <>
                          <UserX className="w-4 h-4" /> Nonaktif
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-4 h-4" /> Aktifkan
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setResetTarget(u);
                        setNewResetPwd(generateRandomPassword10());
                        setForceChangeOnNextLogin(false);
                      }}
                      className="min-h-[44px] px-3 rounded-xl border-2 border-[#163F5B]/30 text-[#163F5B] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:border-[#163F5B] cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" /> Password
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah Akun & Driver (Auto-Generate Username + 10-Char Password) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border-2 border-[#163F5B] rounded-2xl p-5 sm:p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#163F5B]">
                  Onboarding Akun & Identitas Karyawan
                </h2>
                <p className="text-xs text-[#64748B]">
                  Username & password acak 10 karakter ter-generate otomatis dan siap diedit kapan saja.
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-semibold text-[#C22026]">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Pilih Role Operasional *
                  </label>
                  <select
                    value={selectedRoleId}
                    onChange={(e) => {
                      const nextRoleId = e.target.value;
                      setSelectedRoleId(nextRoleId);
                      const nextRole = roles.find((r) => r.id === nextRoleId);
                      if (!usernameTouched && fullName.trim()) {
                        setUsername(
                          suggestUniqueUsername(
                            fullName,
                            nextRole?.code || "user",
                            users
                          )
                        );
                      }
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#163F5B] bg-white font-bold text-[#163F5B]"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                  {selectedRole && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="text-[11px] font-bold text-[#64748B] mr-1">
                        Identitas wajib role ini:
                      </span>
                      {selectedRole.requiredIdentityFields.map((f) => {
                        const label =
                          IDENTITY_FIELD_CATALOG.find((c) => c.key === f)
                            ?.label || f;
                        return (
                          <span
                            key={f}
                            className="px-2 py-0.5 rounded-md bg-[#F7F4ED] text-[#163F5B] text-[10px] font-bold"
                          >
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => handleFullNameChange(e.target.value)}
                    placeholder="Ketik nama lengkap (otomatis membuat username)"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                {/* Auto-Generated Credentials Box */}
                <div className="sm:col-span-2 rounded-xl border-2 border-[#163F5B]/30 bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase text-[#163F5B] inline-flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#C22026]" />
                      Kredensial Login Otomatis (Dapat Diedit)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Username Login *
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) => {
                            setUsernameTouched(true);
                            setUsername(e.target.value.toLowerCase().trim());
                          }}
                          placeholder="cth: budi.santoso"
                          className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-slate-300 bg-white font-mono text-sm font-bold text-[#163F5B] focus:border-[#163F5B] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setUsernameTouched(false);
                            setUsername(
                              suggestUniqueUsername(
                                fullName || selectedRole?.code || "user",
                                selectedRole?.code || "user",
                                users
                              )
                            );
                          }}
                          title="Generate username otomatis"
                          className="min-h-[44px] px-2.5 rounded-xl border border-[#163F5B]/40 bg-white text-[#163F5B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#F7F4ED]"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Auto
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Password Random (10 Karakter) *
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-slate-300 bg-white font-mono text-sm font-extrabold text-[#C22026] focus:border-[#163F5B] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setPassword(generateRandomPassword10())}
                          title="Acak password 10 karakter"
                          className="min-h-[44px] px-2.5 rounded-xl bg-[#163F5B] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#0F293A]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Acak
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    NIK / No. KTP {isFieldRequired("nik") ? "*" : ""}
                  </label>
                  <input
                    type="text"
                    required={isFieldRequired("nik")}
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    placeholder="16 digit NIK"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    No. HP / WhatsApp {isFieldRequired("phone") ? "*" : ""}
                  </label>
                  <input
                    type="text"
                    required={isFieldRequired("phone")}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Tanggal Bergabung {isFieldRequired("joinDate") ? "*" : ""}
                  </label>
                  <input
                    type="date"
                    required={isFieldRequired("joinDate")}
                    value={joinDate}
                    onChange={(e) => setJoinDate(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Alamat Domisili {isFieldRequired("address") ? "*" : ""}
                  </label>
                  <input
                    type="text"
                    required={isFieldRequired("address")}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Alamat lengkap saat ini"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>
              </div>

              {isDriverLikeRole && (
                <div className="rounded-xl border-2 border-[#163F5B]/30 bg-[#F7F4ED] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-[#163F5B]">
                    <BadgeCheck className="w-4 h-4 text-[#C22026]" />
                    <span>Identitas Lapangan: ID Driver & ID Gerobak</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        ID Driver (Auto-Generate) *
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={driverCode}
                          onChange={(e) =>
                            setDriverCode(e.target.value.toUpperCase())
                          }
                          placeholder="JLG-DRV-004"
                          className="flex-1 min-h-[46px] px-3 rounded-xl border-2 border-[#163F5B]/40 bg-white font-mono font-bold text-[#163F5B]"
                        />
                        <button
                          type="button"
                          onClick={handleGenerateDriverId}
                          className="min-h-[46px] px-3 rounded-xl bg-[#163F5B] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Generate
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        ID Gerobak {isFieldRequired("cartId") ? "*" : ""}
                      </label>
                      <select
                        required={isFieldRequired("cartId")}
                        value={cartId}
                        onChange={(e) => setCartId(e.target.value)}
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#163F5B]/40 bg-white font-bold text-[#163F5B]"
                      >
                        <option value="">-- Pilih ID Gerobak --</option>
                        {availableCarts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.cartCode} — {c.cartName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Area Operasional{" "}
                        {isFieldRequired("assignedArea") ? "*" : ""}
                      </label>
                      <input
                        type="text"
                        required={isFieldRequired("assignedArea")}
                        value={assignedArea}
                        onChange={(e) => setAssignedArea(e.target.value)}
                        placeholder="cth: SCBD - Sudirman"
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Target Penjualan Harian (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={50000}
                        value={dailyTarget}
                        onChange={(e) => setDailyTarget(e.target.value)}
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 min-h-[48px] rounded-xl border-2 border-slate-300 font-bold text-[#64748B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{submitting ? "Menyimpan..." : "Simpan Akun"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Akun, Username & Password */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border-2 border-[#163F5B] rounded-2xl p-5 sm:p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#163F5B]">
                  Edit Akun & Password — @{editTarget.username}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Perbarui username, password, identitas karyawan, atau ID Gerobak.
                </p>
              </div>
              <button
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="mb-4 rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-semibold text-[#C22026]">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Editable Username & Password Section */}
              <div className="rounded-xl border-2 border-[#163F5B]/30 bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#163F5B]">
                  <KeyRound className="w-4 h-4 text-[#C22026]" />
                  <span>Kredensial Login (Username & Password)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#163F5B] mb-1">
                      Username Login *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={editUsername}
                      onChange={(e) =>
                        setEditUsername(e.target.value.toLowerCase().trim())
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border-2 border-slate-300 bg-white font-mono text-sm font-bold text-[#163F5B] focus:border-[#163F5B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#163F5B] mb-1">
                      Password Akun *
                    </label>
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type={showEditPassword ? "text" : "password"}
                          required
                          minLength={6}
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          className="w-full min-h-[44px] pl-3 pr-9 rounded-xl border-2 border-slate-300 bg-white font-mono text-sm font-extrabold text-[#C22026] focus:border-[#163F5B] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#163F5B] cursor-pointer"
                        >
                          {showEditPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditPassword(generateRandomPassword10());
                          setShowEditPassword(true);
                        }}
                        title="Generate password acak 10 karakter"
                        className="min-h-[44px] px-2.5 rounded-xl bg-[#163F5B] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#0F293A]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> 10 Karakter
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Role Operasional
                  </label>
                  <select
                    value={editRoleId}
                    onChange={(e) => setEditRoleId(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#163F5B] bg-white font-bold text-[#163F5B]"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    NIK / No. KTP
                  </label>
                  <input
                    type="text"
                    value={editNik}
                    onChange={(e) => setEditNik(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    No. HP / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Tanggal Bergabung
                  </label>
                  <input
                    type="date"
                    value={editJoinDate}
                    onChange={(e) => setEditJoinDate(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
                    Alamat Domisili
                  </label>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
                  />
                </div>
              </div>

              {editTarget.driverProfile && (
                <div className="rounded-xl border-2 border-[#163F5B]/30 bg-[#F7F4ED] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-[#163F5B]">
                    <BadgeCheck className="w-4 h-4 text-[#C22026]" />
                    <span>Identitas Driver & Gerobak</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        ID Driver
                      </label>
                      <input
                        type="text"
                        required
                        value={editDriverCode}
                        onChange={(e) =>
                          setEditDriverCode(e.target.value.toUpperCase())
                        }
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#163F5B]/40 bg-white font-mono font-bold text-[#163F5B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        ID Gerobak
                      </label>
                      <select
                        value={editCartId}
                        onChange={(e) => setEditCartId(e.target.value)}
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#163F5B]/40 bg-white font-bold text-[#163F5B]"
                      >
                        <option value="">-- Lepas Gerobak --</option>
                        {carts
                          .filter(
                            (c) =>
                              !c.driverProfile ||
                              c.id === editTarget.driverProfile?.cart?.id
                          )
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.cartCode} — {c.cartName}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Area Operasional
                      </label>
                      <input
                        type="text"
                        value={editArea}
                        onChange={(e) => setEditArea(e.target.value)}
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#163F5B] mb-1">
                        Target Penjualan Harian (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={50000}
                        value={editTargetSales}
                        onChange={(e) => setEditTargetSales(e.target.value)}
                        className="w-full min-h-[46px] px-3 rounded-xl border-2 border-slate-300 bg-white font-bold"
                      />
                    </div>
                  </div>
                </div>
              )}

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

      {/* Modal Ubah / Generate Password Cepat */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F293A]/50 p-4">
          <div className="w-full max-w-md bg-white border-2 border-[#163F5B] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#163F5B]">
                Edit / Generate Password
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Atur password baru untuk <strong>{resetTarget.fullName}</strong>{" "}
                (@{resetTarget.username}).
              </p>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newResetPwd}
                  onChange={(e) => setNewResetPwd(e.target.value)}
                  className="flex-1 min-h-[48px] px-4 rounded-xl border-2 border-[#163F5B] font-mono font-extrabold text-[#C22026]"
                />
                <button
                  type="button"
                  onClick={() => setNewResetPwd(generateRandomPassword10())}
                  className="min-h-[48px] px-3.5 rounded-xl bg-[#163F5B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" /> Acak 10
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceChangeOnNextLogin}
                  onChange={(e) => setForceChangeOnNextLogin(e.target.checked)}
                  className="accent-[#163F5B] w-4 h-4"
                />
                <span>Wajibkan user mengganti password sendiri saat login</span>
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="flex-1 min-h-[48px] rounded-xl border-2 border-slate-300 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold cursor-pointer"
                >
                  Simpan Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
