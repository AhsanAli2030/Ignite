import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// STUDIO's type scale adds font sizes (globals.css @theme: --text-meta, --text-display*). Without
// this, tailwind-merge reads `text-meta` as a colour and drops it beside `text-muted-foreground`.
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["meta", "display-sm", "display", "display-lg"] }] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
