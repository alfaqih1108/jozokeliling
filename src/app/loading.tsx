export default function GlobalLoading() {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-[#163F5B]/20 border-t-[#C22026] animate-spin" />
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#163F5B]">
          Memuat Halaman...
        </p>
      </div>
    </div>
  );
}
