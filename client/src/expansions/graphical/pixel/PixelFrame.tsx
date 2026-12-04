/** The chunky pixel border every Graphical view sits in, with an optional title bar. */
import type { ReactNode } from "react";
import { PIXEL_FONT } from "./PixelSvg";

export function PixelFrame({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`relative overflow-hidden border-[3px] border-white bg-[#222034] shadow-[4px_4px_0_#000] ${className ?? ""}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-white bg-[#222034] px-2 py-1.5 text-white" style={{ fontFamily: PIXEL_FONT, fontSize: 9, lineHeight: 1.6 }}>
          <span className="truncate text-[#fbf236]">{title}</span>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

/** A small pixel-styled button, for the expansion's own controls. */
export function PixelButton({ children, onClick, pressed, title }: { children: ReactNode; onClick?: () => void; pressed?: boolean; title?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} title={title}
      className={`border-2 border-white px-2 py-1 shadow-[2px_2px_0_#000] ${pressed ? "bg-[#fbf236] text-[#222034]" : "bg-[#3f3f74] text-white hover:bg-[#5b6ee1]"}`}
      style={{ fontFamily: PIXEL_FONT, fontSize: 8, lineHeight: 1.4 }}>
      {children}
    </button>
  );
}
