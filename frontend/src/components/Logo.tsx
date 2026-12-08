import Link from "next/link";

type LogoProps = {
  size?: number; // mark size in px
  showText?: boolean; // show "ClinicBot" next to the mark
  light?: boolean; // true on dark backgrounds (white text)
  href?: string; // where clicking the logo goes
  subtitle?: string; // small line under the name
  bubble?: string; // mark colour
};

export default function Logo({
  size = 44,
  showText = true,
  light = false,
  href = "/",
  subtitle,
  bubble = "#0E9F6E",
}: LogoProps) {
  return (
    <Link
      href={href}
      aria-label="ClinicBot home"
      className="inline-flex items-center gap-3"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        role="img"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="3" width="60" height="46" rx="16" fill={bubble} />
        <path d="M14 44 L9 61 L31 46 Z" fill={bubble} />
        <polyline
          points="12,26 22,26 28,13 36,38 42,26 52,26"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showText && (
        <span className="flex flex-col leading-tight">
          <span
            className={`text-xl font-extrabold tracking-tight ${
              light ? "text-white" : "text-[#0C3B5A]"
            }`}
          >
            ClinicBot
          </span>
          {subtitle && (
            <span
              className={`mt-0.5 text-xs ${
                light ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </Link>
  );
}
