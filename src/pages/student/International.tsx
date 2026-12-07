import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  Calendar,
  ExternalLink,
  Info,
  MapPin,
  Search,
  Wallet,
} from "lucide-react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { ExploreNav } from "@/components/explore/ExploreNav";
import { SafeExternalLink } from "@/components/ui/SafeExternalLink";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { StaggerContainer } from "@/components/motion/StaggerContainer";
import { StaggerItem } from "@/components/motion/StaggerItem";
import { useApp } from "@/context/AppContext";
import { useData } from "@/context/DataContext";
import { OPPORTUNITY_TYPES, type InternationalOpportunity, type OpportunityType } from "@/types";
import { daysUntil, formatISODate } from "@/utils/dates";

const TYPE_LABELS: Record<OpportunityType, string> = {
  scholarship: "Scholarship",
  summit: "Summit",
  fellowship: "Fellowship",
  internship: "Internship",
  conference: "Conference",
  exchange: "Exchange",
  other: "Other",
};

const DESCRIPTION_PREVIEW = 180;
const ELIGIBILITY_PREVIEW = 140;

function preview(text: string | null, max: number): string {
  if (!text) return "";
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

type DeadlineState = "open" | "soon" | "rolling" | "closed";

interface DeadlineInfo {
  state: DeadlineState;
  label: string;
  sortKey: number;
}

// Open and closing-soon first (soonest deadline first), then no-deadline
// listings, then closed ones (most recently closed first).
function getDeadlineInfo(deadline: string | null): DeadlineInfo {
  if (!deadline) return { state: "rolling", label: "No fixed deadline", sortKey: 100_000 };
  const days = daysUntil(deadline);
  if (days === null) return { state: "rolling", label: "Check the website", sortKey: 100_000 };
  if (days < 0) {
    return { state: "closed", label: `Closed ${formatISODate(deadline)}`, sortKey: 200_000 - days };
  }
  if (days === 0) return { state: "soon", label: "Closes today", sortKey: 0 };
  if (days <= 14) {
    return { state: "soon", label: `Closes in ${days} day${days === 1 ? "" : "s"}`, sortKey: days };
  }
  return { state: "open", label: `Deadline ${formatISODate(deadline)}`, sortKey: days };
}

const DEADLINE_VARIANT: Record<DeadlineState, "teal" | "amber" | "blue" | "gray"> = {
  open: "teal",
  soon: "amber",
  rolling: "blue",
  closed: "gray",
};

interface DecoratedOpportunity {
  item: InternationalOpportunity;
  deadline: DeadlineInfo;
}

export function International() {
  const { showToast } = useApp();
  const {
    internationalOpportunities,
    savedOpportunityIds,
    toggleSavedOpportunity,
    hubLoading,
    hubError,
  } = useData();

  const [search, setSearch] = useState("");
  const [activeType, setActiveType] = useState<OpportunityType | "All">("All");
  const [savedOnly, setSavedOnly] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const decorated = useMemo<DecoratedOpportunity[]>(
    () =>
      internationalOpportunities
        .map((item) => ({ item, deadline: getDeadlineInfo(item.deadline) }))
        .sort((a, b) => a.deadline.sortKey - b.deadline.sortKey),
    [internationalOpportunities],
  );

  // Only offer type chips that actually have listings.
  const availableTypes = useMemo(
    () =>
      OPPORTUNITY_TYPES.filter((t) =>
        internationalOpportunities.some((o) => o.opportunity_type === t),
      ),
    [internationalOpportunities],
  );

  const savedSet = useMemo(() => new Set(savedOpportunityIds), [savedOpportunityIds]);
  const savedCount = internationalOpportunities.filter((o) => savedSet.has(o.id)).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return decorated.filter(({ item }) => {
      if (savedOnly && !savedSet.has(item.id)) return false;
      if (activeType !== "All" && item.opportunity_type !== activeType) return false;
      if (q === "") return true;
      return [item.title, item.organization, item.country ?? "", item.description ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [decorated, search, activeType, savedOnly, savedSet]);

  async function handleToggle(id: string) {
    if (busyIds.has(id)) return;
    setBusyIds((prev) => new Set(prev).add(id));
    const result = await toggleSavedOpportunity(id);
    setBusyIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (result === "saved") showToast("Saved to your list", "success");
    else if (result === "removed") showToast("Removed from your saved list", "info");
    else showToast("Couldn't update that. Please try again.", "error");
  }

  function clearFilters() {
    setSearch("");
    setActiveType("All");
    setSavedOnly(false);
  }

  const hasFilters = search.trim() !== "" || activeType !== "All" || savedOnly;

  return (
    <StudentLayout>
      <div className="max-w-6xl mx-auto px-4 py-6">
        <ExploreNav />

        <div className="mb-4 mt-2">
          <h1 className="text-2xl font-bold text-gray-900">International opportunities</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Scholarships, summits, fellowships and more from around the world.
          </p>
        </div>

        <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">
          <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800">
            Each listing links to the organiser's own website. Confirm the details there before
            you apply, and never pay a fee to be considered for a scholarship.
          </p>
        </div>

        {/* Sticky search + filters (below the sticky ExploreNav) */}
        <div className="sticky top-[7.5rem] z-20 -mx-4 px-4 py-3 bg-gray-50/95 backdrop-blur-sm">
          <div className="relative mb-3">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, organisation or country..."
              className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide">
            {(["All", ...availableTypes] as (OpportunityType | "All")[]).map((t) => {
              const active = activeType === t;
              return (
                <button
                  key={t}
                  onClick={() => setActiveType(t)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                    active
                      ? "bg-teal-600 text-white shadow-sm"
                      : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300 hover:text-gray-800"
                  }`}
                >
                  {t === "All" ? "All" : TYPE_LABELS[t]}
                </button>
              );
            })}
            <button
              onClick={() => setSavedOnly((v) => !v)}
              aria-pressed={savedOnly}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                savedOnly
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300 hover:text-gray-800"
              }`}
            >
              <BookmarkCheck className="w-4 h-4" />
              Saved ({savedCount})
            </button>
          </div>
        </div>

        {/* Content */}
        {hubLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-56 w-full" />
            ))}
          </div>
        ) : hubError ? (
          <Card className="mt-6 p-8 text-center">
            <p className="text-gray-700 font-medium">We couldn't load opportunities</p>
            <p className="text-sm text-gray-500 mt-1">Check your connection and try again.</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 text-sm font-medium text-teal-600 hover:underline"
            >
              Reload the page
            </button>
          </Card>
        ) : internationalOpportunities.length === 0 ? (
          <Card className="mt-6 p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-7 h-7 text-teal-600" />
            </div>
            <p className="text-gray-800 font-medium">No opportunities yet</p>
            <p className="text-sm text-gray-500 mt-1">Check back soon for new opportunities!</p>
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="mt-6 p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4">
              <Search className="w-7 h-7 text-gray-400" />
            </div>
            <p className="text-gray-700 font-medium">
              {savedOnly && !search.trim() && activeType === "All"
                ? "You haven't saved any opportunities yet"
                : "No opportunities match your filters"}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              {savedOnly && !search.trim() && activeType === "All"
                ? "Tap the bookmark on a listing to keep it here."
                : "Try a different search or type."}
            </p>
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
            {filtered.map(({ item, deadline }) => {
              const saved = savedSet.has(item.id);
              const busy = busyIds.has(item.id);
              const closed = deadline.state === "closed";
              return (
                <StaggerItem key={item.id}>
                  <Card className={`p-5 ${closed ? "opacity-75" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <Badge variant="blue">{TYPE_LABELS[item.opportunity_type]}</Badge>
                          <Badge variant={DEADLINE_VARIANT[deadline.state]}>{deadline.label}</Badge>
                        </div>
                        <h2 className="font-semibold text-gray-900 leading-snug">{item.title}</h2>
                        <p className="text-sm text-gray-500 mt-0.5">{item.organization}</p>
                      </div>
                      <button
                        onClick={() => void handleToggle(item.id)}
                        disabled={busy}
                        aria-pressed={saved}
                        aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
                        className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors disabled:opacity-60 ${
                          saved
                            ? "bg-teal-600 text-white hover:bg-teal-700"
                            : "bg-gray-100 text-gray-500 hover:bg-teal-50 hover:text-teal-600"
                        }`}
                      >
                        {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                      </button>
                    </div>

                    {(item.country || item.funding) && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
                        {item.country && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-gray-400" />
                            {item.country}
                          </span>
                        )}
                        {item.funding && (
                          <span className="inline-flex items-center gap-1.5">
                            <Wallet className="w-4 h-4 text-gray-400" />
                            {item.funding}
                          </span>
                        )}
                      </div>
                    )}

                    {item.description && (
                      <p className="mt-3 text-sm text-gray-600 leading-relaxed">
                        {preview(item.description, DESCRIPTION_PREVIEW)}
                      </p>
                    )}

                    {item.eligibility && (
                      <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                        <span className="font-medium text-gray-700">Who can apply: </span>
                        {preview(item.eligibility, ELIGIBILITY_PREVIEW)}
                      </p>
                    )}

                    <div className="mt-4">
                      <SafeExternalLink
                        href={item.link_url}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 px-3.5 py-2 text-sm font-medium text-teal-600 hover:bg-teal-50 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                        View details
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