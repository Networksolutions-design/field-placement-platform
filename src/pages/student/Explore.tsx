import { useMemo, useState, type ComponentProps } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { UniversityBrowseLayout } from "@/components/layout/UniversityBrowseLayout";
import { ExploreNav } from "@/components/explore/ExploreNav";
import { CompanyCard } from "@/components/company/CompanyCard";
import { useData, type Company as DataCompany } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { StaggerContainer } from "@/components/motion/StaggerContainer";
import { StaggerItem } from "@/components/motion/StaggerItem";
import { Skeleton } from "@/components/ui/Skeleton";

type Category =
  | "Valuation"
  | "Land Surveying"
  | "GIS & Mapping"
  | "Real Estate"
  | "Construction"
  | "Accounting"
  | "IT"
  | "Engineering";

const CATEGORIES: (Category | "All")[] = [
  "All",
  "Valuation",
  "Land Surveying",
  "GIS & Mapping",
  "Real Estate",
  "Construction",
  "Accounting",
  "IT",
  "Engineering",
];

export function Explore() {
  const { companies, recommendedCompanies, isPersonalised, loading } = useData();
  const { role, profile } = useAuth();

  const isUniversity = role === "university";

  // profile is the raw students row (snake_case).
  const rawYear = profile?.year_of_study;
  const studentYear = typeof rawYear === "string" && rawYear.trim() ? rawYear.trim() : null;

  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<Category | "All">("All");
  const [showAll, setShowAll] = useState(false);

  const baseList: DataCompany[] = isPersonalised && !showAll ? recommendedCompanies : companies;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseList.filter((c) => {
      const matchesSearch = q === "" || c.company_name.toLowerCase().includes(q);
      const matchesCategory = activeCategory === "All" || c.categories.includes(activeCategory);
      return matchesSearch && matchesCategory;
    });
  }, [baseList, search, activeCategory]);

  const Layout = isUniversity ? UniversityBrowseLayout : StudentLayout;
  const noFiltersApplied = search.trim() === "" && activeCategory === "All";

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Section switcher: students only. Universities can't open the
            International or Capacity pages. */}
        {!isUniversity && <ExploreNav />}

        {/* Heading */}
        <div className="mb-5 mt-2">
          <h1 className="text-2xl font-bold text-gray-900">Explore companies</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} {filtered.length === 1 ? "company" : "companies"} offering field placements
          </p>
        </div>

        {/* Progressive profiling toggle */}
        {isPersonalised && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-teal-50 border border-teal-100 px-4 py-3">
            <p className="text-sm text-teal-800">
              {showAll
                ? "Showing all companies."
                : `Showing ${recommendedCompanies.length} ${
                    recommendedCompanies.length === 1 ? "company that accepts" : "companies that accept"
                  } your course and year.`}
            </p>
            <button
              onClick={() => setShowAll((v) => !v)}
              className="shrink-0 text-sm font-medium text-teal-700 hover:underline"
            >
              {showAll ? "Show matches only" : "Show all companies"}
            </button>
          </div>
        )}

        {/* Sticky search + filters. Students sit 3.5rem lower to clear the
            sticky ExploreNav (4rem header + 3.5rem nav = 7.5rem). */}
        <div
          className={`sticky ${
            isUniversity ? "top-16" : "top-[7.5rem]"
          } z-20 -mx-4 px-4 py-3 bg-gray-50/95 backdrop-blur-sm`}
        >
          <div className="relative mb-3">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by company name..."
              className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide">
            {CATEGORIES.map((cat) => {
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
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mt-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-56 w-full" />
            ))}
          </div>
        ) : filtered.length > 0 ? (
          <StaggerContainer className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mt-4">
            {filtered.map((c) => {
              // CompanyCard expects the older camelCase Company shape.
              // DataContext only holds approved companies, so verified is always true.
              const cardCompany = {
                id: c.id,
                name: c.company_name,
                coverUrl: c.cover_url ?? "",
                logoUrl: c.logo_url ?? "",
                verified: true,
                logoColor: "#0d9488",
                category: (c.categories[0] ?? "Valuation") as Category,
              } as unknown as ComponentProps<typeof CompanyCard>["company"];

              const matchesYear =
                !isUniversity && studentYear !== null && c.eligible_years.includes(studentYear);

              return (
                <StaggerItem key={c.id}>
                  <CompanyCard company={cardCompany} matchesYear={matchesYear} />
                </StaggerItem>
              );
            })}
          </StaggerContainer>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <Search className="w-7 h-7 text-gray-400" />
            </div>
            <p className="text-gray-600 font-medium">
              {isPersonalised && !showAll && noFiltersApplied
                ? "No companies match your course and year yet"
                : "No companies found"}
            </p>
            <p className="text-sm text-gray-400 mt-1">
              {isPersonalised && !showAll && noFiltersApplied
                ? "New companies join regularly, and you can browse everyone in the meantime."
                : "Try a different search or category filter."}
            </p>
            {isPersonalised && !showAll && (
              <button
                onClick={() => setShowAll(true)}
                className="mt-4 text-sm font-medium text-teal-600 hover:underline"
              >
                Show all companies instead
              </button>
            )}
          </div>
        )}

        {!isUniversity && (
          <p className="mt-10 text-center text-sm text-gray-400">
            Need help?{" "}
            <Link to="/help" className="text-teal-600 font-medium hover:underline">
              Visit the Help Center
            </Link>
          </p>
        )}
      </div>
    </Layout>
  );
}