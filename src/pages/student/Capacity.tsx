import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Award, BookOpen, Clock, ExternalLink, Search } from "lucide-react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { ExploreNav } from "@/components/explore/ExploreNav";
import { SafeExternalLink } from "@/components/ui/SafeExternalLink";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { StaggerContainer } from "@/components/motion/StaggerContainer";
import { StaggerItem } from "@/components/motion/StaggerItem";
import { useData } from "@/context/DataContext";
import type { CostType, CourseLevel } from "@/types";
import { daysUntil, formatISODate, todayISO } from "@/utils/dates";

const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  all: "All levels",
};

const COST_LABELS: Record<CostType, string> = {
  free: "Free",
  paid: "Paid",
  freemium: "Free + paid options",
};

const COST_VARIANT: Record<CostType, "green" | "amber" | "blue"> = {
  free: "green",
  paid: "amber",
  freemium: "blue",
};

const DESCRIPTION_PREVIEW = 180;

function preview(text: string | null, max: number): string {
  if (!text) return "";
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

function getExpiryInfo(expiration: string | null): { label: string | null; urgent: boolean } {
  if (!expiration) return { label: null, urgent: false };
  const days = daysUntil(expiration);
  if (days === null) return { label: null, urgent: false };
  if (days === 0) return { label: "Available until today", urgent: true };
  if (days <= 14) return { label: `Expires in ${days} day${days === 1 ? "" : "s"}`, urgent: true };
  return { label: `Available until ${formatISODate(expiration)}`, urgent: false };
}

export function Capacity() {
  const { capacityCourses, hubLoading, hubError } = useData();

  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [freeOnly, setFreeOnly] = useState(false);

  // Auto-expiration. DataContext already asks the database for unexpired
  // courses, but it fetches once, so a tab left open past midnight would keep
  // showing a course that has since expired. Filtering again at render time
  // closes that gap. A course is available through its expiration date.
  const today = todayISO();
  const courses = useMemo(
    () => capacityCourses.filter((c) => c.expiration_date === null || c.expiration_date >= today),
    [capacityCourses, today],
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(courses.map((c) => c.category).filter((c): c is string => Boolean(c))),
      ).sort(),
    [courses],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (freeOnly && c.cost_type !== "free") return false;
      if (activeCategory !== "All" && c.category !== activeCategory) return false;
      if (q === "") return true;
      return [c.title, c.provider, c.category ?? "", c.description ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [courses, search, activeCategory, freeOnly]);

  const hasFilters = search.trim() !== "" || activeCategory !== "All" || freeOnly;

  function clearFilters() {
    setSearch("");
    setActiveCategory("All");
    setFreeOnly(false);
  }

  return (
    <StudentLayout>
      <div className="max-w-6xl mx-auto px-4 py-6">
        <ExploreNav />

        <div className="mb-4 mt-2">
          <h1 className="text-2xl font-bold text-gray-900">Capacity building</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Online courses to build skills before and during your field placement. Courses
            disappear from this list automatically once they expire.
          </p>
        </div>

        <div className="sticky top-[7.5rem] z-20 -mx-4 px-4 py-3 bg-gray-50/95 backdrop-blur-sm">
          <div className="relative mb-3">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by course, provider or topic..."
              className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide">
            {["All", ...categories].map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                    active
                      ? "bg-teal-600 text-white shadow-sm"
                      : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300 hover:text-gray-800"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
            <button
              onClick={() => setFreeOnly((v) => !v)}
              aria-pressed={freeOnly}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                freeOnly
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300 hover:text-gray-800"
              }`}
            >
              Free only
            </button>
          </div>
        </div>

        {hubLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-56 w-full" />
            ))}
          </div>
        ) : hubError ? (
          <Card className="mt-6 p-8 text-center">
            <p className="text-gray-700 font-medium">We couldn't load courses</p>
            <p className="text-sm text-gray-500 mt-1">Check your connection and try again.</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 text-sm font-medium text-teal-600 hover:underline"
            >
              Reload the page
            </button>
          </Card>
        ) : courses.length === 0 ? (
          <Card className="mt-6 p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center mx-auto mb-4">
              <BookOpen className="w-7 h-7 text-teal-600" />
            </div>
            <p className="text-gray-800 font-medium">No courses right now</p>
            <p className="text-sm text-gray-500 mt-1">Check back soon for new opportunities!</p>
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="mt-6 p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4">
              <Search className="w-7 h-7 text-gray-400" />
            </div>
            <p className="text-gray-700 font-medium">No courses match your filters</p>
            <p className="text-sm text-gray-500 mt-1">Try a different search or topic.</p>
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="mt-4 text-sm font-medium text-teal-600 hover:underline"
              >
                Clear filters
              </button>
            )}
          </Card>
        ) : (
          <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {filtered.map((c) => {
              const expiry = getExpiryInfo(c.expiration_date);
              return (
                <StaggerItem key={c.id}>
                  <Card className="p-5">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <Badge variant={COST_VARIANT[c.cost_type]}>{COST_LABELS[c.cost_type]}</Badge>
                      <Badge variant="blue">{LEVEL_LABELS[c.level]}</Badge>
                      {c.category && <Badge variant="gray">{c.category}</Badge>}
                    </div>
                    <h2 className="font-semibold text-gray-900 leading-snug">{c.title}</h2>
                    <p className="text-sm text-gray-500 mt-0.5">{c.provider}</p>

                    {(c.duration || c.offers_certificate) && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
                        {c.duration && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-gray-400" />
                            {c.duration}
                          </span>
                        )}
                        {c.offers_certificate && (
                          <span className="inline-flex items-center gap-1.5">
                            <Award className="w-4 h-4 text-gray-400" />
                            Certificate available
                          </span>
                        )}
                      </div>
                    )}

                    {c.description && (
                      <p className="mt-3 text-sm text-gray-600 leading-relaxed">
                        {preview(c.description, DESCRIPTION_PREVIEW)}
                      </p>
                    )}

                    {expiry.label && (
                      <p
                        className={`mt-3 text-xs font-medium ${
                          expiry.urgent ? "text-amber-700" : "text-gray-400"
                        }`}
                      >
                        {expiry.label}
                      </p>
                    )}

                    <div className="mt-4">
                      <SafeExternalLink
                        href={c.link_url}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 px-3.5 py-2 text-sm font-medium text-teal-600 hover:bg-teal-50 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                        Start learning
                      </SafeExternalLink>
                    </div>
                  </Card>
                </StaggerItem>
              );
            })}
          </StaggerContainer>
        )}

        <p className="mt-10 text-center text-sm text-gray-400">
          Need help?{" "}
          <Link to="/help" className="text-teal-600 font-medium hover:underline">
            Visit the Help Center
          </Link>
        </p>
      </div>
    </StudentLayout>
  );
}