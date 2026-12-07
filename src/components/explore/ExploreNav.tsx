import type { ComponentType } from "react";
import { NavLink } from "react-router-dom";
import { Building2, Globe, GraduationCap } from "lucide-react";

interface NavTab {
  to: string;
  label: string;
  end: boolean; // `end` stops "Companies" lighting up on /explore/international
  Icon: ComponentType<{ className?: string }>;
}

const TABS: NavTab[] = [
  { to: "/explore", label: "Companies", end: true, Icon: Building2 },
  { to: "/explore/international", label: "International", end: false, Icon: Globe },
  { to: "/explore/capacity", label: "Capacity", end: false, Icon: GraduationCap },
];

// Sticky at top-16 with a fixed h-14. Pages that stack a second sticky bar
// underneath (search and filters) offset it by 4rem + 3.5rem = top-[7.5rem].
// If you change this height, change that offset too.
export function ExploreNav() {
  return (
    <nav
      aria-label="Explore sections"
      className="sticky top-16 z-30 -mx-4 h-14 px-4 flex items-center bg-gray-50/95 backdrop-blur-sm"
    >
      <ul className="grid grid-cols-3 gap-2 w-full">
        {TABS.map(({ to, label, end, Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs sm:text-sm font-medium shadow-sm transition-all ${
                  isActive
                    ? "bg-teal-600 border-teal-600 text-white"
                    : "bg-white border-gray-100 text-gray-600 hover:border-gray-200 hover:text-gray-800"
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}