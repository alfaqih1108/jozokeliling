"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { JozoLogo } from "@/components/JozoLogo";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi password baru tidak cocok.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengganti password.");
        return;
      }
      try {
        sessionStorage.setItem("jozo_driver_greeting", "1");
      } catch {
        // ignore storage restrictions
      }
      router.push(data.redirectTo || "/");
      router.refresh();
    } catch {
      setError("Koneksi gagal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-white jozo-grid-bg flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-white border-2 border-[#163F5B] rounded-2xl shadow-[6px_6px_0px_0px_#163F5B] p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <JozoLogo size="md" />
          <h1 className="text-xl font-extrabold text-[#163F5B] mt-4">
            Perbarui Password Akun
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Demi keamanan operasional, ganti password awal Anda sebelum melanjutkan.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-semibold text-[#C22026]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Password Saat Ini
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[48px] px-4 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Password Baru (Min. 6 Karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[48px] px-4 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Ulangi Password Baru
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[48px] px-4 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-[#C22026] text-white font-extrabold text-base active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Simpan Password Baru"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
