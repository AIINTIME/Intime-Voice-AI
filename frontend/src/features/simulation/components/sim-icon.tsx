import { Banknote, Briefcase, CircleHelp, GraduationCap, Heart, HeartPulse, Headset, House, IndianRupee, Landmark, Puzzle, UserRound, type LucideIcon } from "lucide-react";

// Data files reference icons by name; this map is the single place that resolves them.
const icons: Record<string, LucideIcon> = {
  Banknote,
  Briefcase,
  GraduationCap,
  Heart,
  HeartPulse,
  Headset,
  House,
  IndianRupee,
  Landmark,
  Puzzle,
  UserRound,
};

export function SimIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Cmp = icons[name] ?? CircleHelp;
  return <Cmp size={size} strokeWidth={1.9} aria-hidden="true" />;
}
