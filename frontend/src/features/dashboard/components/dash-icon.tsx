import {
  BellRing, Bot, CalendarCheck, CircleAlert, CircleHelp, Filter, IndianRupee, Info, Languages, Phone, PhoneIncoming, Target, TriangleAlert, Trophy, Users, Zap,
  type LucideIcon, type LucideProps,
} from "lucide-react";

// Dashboard data refers to icons by name; this map resolves them to lucide-react components.
const icons: Record<string, LucideIcon> = {
  BellRing, Bot, CalendarCheck, CircleAlert, Filter, IndianRupee, Info, Languages, Phone, PhoneIncoming, Target, TriangleAlert, Trophy, Users, Zap,
};

export function DashIcon({ name, size = 18, ...rest }: { name: string; size?: number } & Omit<LucideProps, "ref">) {
  const Cmp = icons[name] ?? CircleHelp;
  return <Cmp size={size} strokeWidth={1.9} aria-hidden="true" {...rest} />;
}
