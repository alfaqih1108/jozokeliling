import Image from "next/image";

export function JozoSparkle({
  className = "w-4 h-4",
  color = "#C22026",
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z"
        fill={color}
      />
    </svg>
  );
}

export function JozoLogo({
  size = "md",
  showSubtitle = true,
}: {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
}) {
  const imgSizes = {
    sm: 36,
    md: 44,
    lg: 64,
  };
  const dim = imgSizes[size];

  return (
    <div className="inline-flex items-center gap-3">
      <div
        className="relative shrink-0 overflow-hidden rounded-full border-2 border-[#163F5B] bg-white"
        style={{ width: dim, height: dim }}
      >
        <Image
          src="/brand/jozo-logo.jpg"
          alt="JOZO COFFEE ROASTER"
          width={dim}
          height={dim}
          className="object-cover w-full h-full"
          priority
        />
      </div>
      <div className="leading-tight">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-extrabold tracking-[0.14em] text-[#163F5B] ${
              size === "lg" ? "text-xl" : size === "md" ? "text-base" : "text-sm"
            }`}
          >
            JOZO
          </span>
          <JozoSparkle className="w-3.5 h-3.5" color="#C22026" />
        </div>
        {showSubtitle && (
          <p className="text-[10px] font-bold tracking-[0.2em] text-[#64748B] uppercase">
            COFFEE ROASTER • JOLING
          </p>
        )}
      </div>
    </div>
  );
}
