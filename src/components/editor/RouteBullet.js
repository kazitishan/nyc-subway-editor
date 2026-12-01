import Image from "next/image";
import { bulletFontScale, bulletImage, bulletTextColor } from "@/lib/bullets";

// A route bullet: the official MTA image while the line has its official
// color, otherwise a circle drawn in the line's color.
export default function RouteBullet({ label, hex, size = 20, className = "", dim = false }) {
  const style = { width: size, height: size, opacity: dim ? 0.4 : 1 };
  const src = bulletImage({ label, hex });
  if (src) {
    return (
      <Image
        src={src}
        alt={`${label} train`}
        width={size}
        height={size}
        className={`shrink-0 ${className}`}
        style={style}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={`${label} train`}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold leading-none tracking-tight ${className}`}
      style={{
        ...style,
        background: hex,
        color: bulletTextColor(hex),
        fontSize: size * bulletFontScale(label),
      }}
    >
      {label}
    </span>
  );
}
