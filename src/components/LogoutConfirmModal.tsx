"use client";

import React from "react";
import { LogOut, X } from "lucide-react";

export function LogoutConfirmModal({
  open,
  loading,
  userName,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  loading?: boolean;
  userName?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F293A]/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm bg-white border-2 border-[#163F5B] rounded-2xl shadow-[6px_6px_0px_0px_#163F5B] p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="w-12 h-12 rounded-2xl bg-[#C22026]/10 border border-[#C22026]/30 text-[#C22026] flex items-center justify-center shrink-0">
            <LogOut className="w-6 h-6" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Tutup popup"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 text-[#163F5B] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <h3 className="text-lg font-extrabold text-[#163F5B]">
            Keluar dari Akun Ini?
          </h3>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            {userName
              ? `Apakah Anda yakin ingin keluar dari akun ${userName}?`
              : "Apakah Anda yakin ingin keluar dari akun ini?"}{" "}
            Anda perlu login ulang dengan username, password, dan CAPTCHA untuk masuk kembali.
          </p>
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="flex-1 min-h-[48px] rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] font-extrabold text-sm cursor-pointer hover:bg-[#F7F4ED]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold text-sm cursor-pointer hover:bg-[#a61b20] active:scale-[0.98]"
          >
            {loading ? "Keluar..." : "Ya, Keluar"}
          </button>
        </div>
      </div>
    </div>
  );
}
