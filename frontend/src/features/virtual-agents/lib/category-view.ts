import { Pencil } from "lucide-react";
import { findCategory, tintStyles } from "@mock/agent-studio/categories";

/**
 * The logo, label and colours for an agent category, the same as Agent Studio's category dropdown.
 * No category, or one the user typed under Other, uses the Other logo (a pencil) on a neutral tile.
 */
export function categoryView(category: string | null) {
  const known = findCategory(category);
  if (known) return { Icon: known.icon, label: known.label, tile: tintStyles[known.tint].soft };
  return { Icon: Pencil, label: category?.trim() || "Other", tile: "bg-[#e6ece9] text-[#4a6558]" };
}
