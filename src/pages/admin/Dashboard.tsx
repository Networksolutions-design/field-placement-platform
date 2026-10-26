import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CompanyLayout } from "@/components/layout/CompanyLayout";
import { AnimatedModal } from "@/components/motion/AnimatedModal";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { supabase } from "@/lib/supabase";
import { getProfileCompletion } from "@/utils/companyProfile";
import { ProfileCompletionBanner } from "@/components/company/ProfileCompletionBanner";
import {
  Eye,
  Bookmark,
  Send,
  Pencil,
  ExternalLink,
  LogOut,
  Ban,
  Save,
  Clock,
  AlertTriangle,
} from "lucide-react";

interface Socials {
  linkedin: string | null;
  instagram: string | null;
  x: string | null;
  facebook: string | null;
}

interface CompanyRowView {
  id: string;
  companyName: string;
  tagline: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  poBox: string | null;
  city: string | null;
  region: string | null;
  website: string | null;
  socials: Socials;
  preferredProgrammes: string[];
  extraRequirements: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  availableSlots: number;
  status: string;
}

interface RawCompanyRow {
  id: string;
  company_name: string;
  tagline: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  po_box: string | null;
  city: string | null;
  region: string | null;
  website: string | null;
  socials: unknown;
  preferred_programmes: unknown;
  extra_requirements: string | null;
  logo_url: string | null;
  cover_url: string | null;
  available_slots: number;
  status: string;
}

interface StatsView {
  totalViews: number;
  totalSaves: number;
  totalApplied: number;
}

interface RawStatsRow {
  total_views: number;
  total_saves: number;
  total_applied: number;
}

const COMPANY_COLUMNS =
  "id, company_name, tagline, description, phone, whatsapp, po_box, city, region, website, socials, preferred_programmes, extra_requirements, logo_url, cover_url, available_slots, status";

const MAX_SLOTS = 1000;

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function asSocials(value: unknown): Socials {
  const empty: Socials = {
    linkedin: null,
    instagram: null,
    x: null,
    facebook: null,
  };
  if (typeof value !== "object" || value === null) return empty;
  const v = value as Record<string, unknown>;
  return {
    linkedin: typeof v.linkedin === "string" ? v.linkedin : null,
    instagram: typeof v.instagram === "string" ? v.instagram : null,
    x: typeof v.x === "string" ? v.x : null,
    facebook: typeof v.facebook === "string" ? v.facebook : null,
  };
}

function mapCompanyRow(row: RawCompanyRow): CompanyRowView {
  return {
    id: row.id,
    companyName: row.company_name,
    tagline: row.tagline,
    description: row.description,
    phone: row.phone,
    whatsapp: row.whatsapp,
    poBox: row.po_box,
    city: row.city,
    region: row.region,
    website: row.website,
    socials: asSocials(row.socials),
    preferredProgrammes: asStringArray(row.preferred_programmes),
    extraRequirements: row.extra_requirements,
    logoUrl: row.logo_url,
    coverUrl: row.cover_url,
    availableSlots: row.available_slots,
    status: row.status,
  };
}

// Adapter for getProfileCompletion(), which expects:
//   - a `socials` object (linkedin/instagram/x/facebook)
//   - key `extraRequirements` (not `additionalRequirements`)
function toCompanyFormShape(c: CompanyRowView) {
  return {
    tagline: c.tagline ?? "",
    description: c.description ?? "",
    phone: c.phone ?? "",
    whatsapp: c.whatsapp ?? "",
    poBox: c.poBox ?? "",
    city: c.city ?? "",
    region: c.region ?? "",
    website: c.website ?? "",
    socials: {
      linkedin: c.socials.linkedin ?? "",
      instagram: c.socials.instagram ?? "",
      x: c.socials.x ?? "",
      facebook: c.socials.facebook ?? "",
    },
    preferredProgrammes: c.preferredProgrammes,
    extraRequirements: c.extraRequirements ?? "",
    logoUrl: c.logoUrl ?? "",
    coverUrl: c.coverUrl ?? "",
  };
}

function statusBadgeVariant(status: string): "teal" | "amber" | "gray" {
  if (status === "approved") return "teal";
  if (status === "pending") return "amber";
  return "gray";
}

function statusLabel(status: string): string {
  if (status === "approved") return "Live";
  if (status === "pending") return "Pending";
  if (status === "suspended") return "Inactive (suspended)";
  if (status === "rejected") return "Inactive (rejected)";
  return status;
}

export function CompanyDashboard() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user, signOut } = useAuth();
  const userId = user?.id ?? null;

  const [company, setCompany] = useState<CompanyRowView | null>(null);
  const [stats, setStats] = useState<StatsView | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [slotsDraft, setSlotsDraft] = useState("");
  const [savingSlots, setSavingSlots] = useState(false);
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoadingCompany(true);
    setLoadError(false);

    async function loadAll(id: string) {
      const [companyRes, statsRes] = await Promise.all([
        supabase
          .from("companies")
          .select(COMPANY_COLUMNS)
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("company_stats")
          .select("total_views, total_saves, total_applied")
          .eq("company_id", id)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      if (companyRes.error) {
        console.error(
          "CompanyDashboard: failed to load company —",
          companyRes.error.message,
        );
        setLoadError(true);
      } else if (companyRes.data) {
        const mapped = mapCompanyRow(companyRes.data as RawCompanyRow);
        setCompany(mapped);
        setSlotsDraft(String(mapped.availableSlots));
      }

      if (statsRes.error) {
        console.error(
          "CompanyDashboard: failed to load stats —",
          statsRes.error.message,
        );
      } else if (statsRes.data) {
        const row = statsRes.data as RawStatsRow;
        setStats({
          totalViews: row.total_views,
          totalSaves: row.total_saves,
          totalApplied: row.total_applied,
        });
      } else {
        setStats({ totalViews: 0, totalSaves: 0, totalApplied: 0 });
      }

      setLoadingCompany(false);
    }

    loadAll(userId);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function handleSaveSlots() {
    if (!userId || !company) return;
    const trimmed = slotsDraft.trim();
    if (!/^\d+$/.test(trimmed)) {
      showToast("Enter a whole number", "error");
      return;
    }
    const n = Number(trimmed);
    if (n < 0 || n > MAX_SLOTS) {
      showToast(`Must be between 0 and ${MAX_SLOTS}`, "error");
      return;
    }

    setSavingSlots(true);
    const { data, error } = await supabase
      .from("companies")
      .update({ available_slots: n })
      .eq("id", userId)
      .select("id");
    setSavingSlots(false);

    if (error || !data || data.length === 0) {
      console.error(
        "CompanyDashboard: slots update failed —",
        error?.message ?? "no row matched (blocked by RLS)",
      );
      showToast("Failed to save. Please try again.", "error");
      return;
    }

    setCompany({ ...company, availableSlots: n });
    showToast("Positions available updated", "success");
  }

  async function handleDeactivate() {
    if (!userId || !company) return;
    setDeactivating(true);
    const { data, error } = await supabase
      .from("companies")
      .update({ status: "suspended" })
      .eq("id", userId)
      .select("id");
    setDeactivating(false);
    setShowDeactivateConfirm(false);

    if (error || !data || data.length === 0) {
      console.error(
        "CompanyDashboard: deactivate failed —",
        error?.message ?? "no row matched (blocked by RLS or trigger)",
      );
      showToast(
        "Failed to deactivate. This is only possible while your profile is Live.",
        "error",
      );
      return;
    }

    setCompany({ ...company, status: "suspended" });
    showToast("Your profile has been deactivated", "success");
  }

  async function handleLogout() {
    try {
      await signOut();
      navigate("/");
    } catch {
      showToast("Logout failed", "error");
    }
  }

  if (loadingCompany) {
    return (
      <CompanyLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500">Loading your dashboard…</p>
        </div>
      </CompanyLayout>
    );
  }

  if (loadError) {
    return (
      <CompanyLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-sm text-gray-500 mb-4">
            Couldn't load your profile. Please refresh and try again.
          </p>
        </div>
      </CompanyLayout>
    );
  }

  if (!company) {
    return (
      <CompanyLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-sm text-gray-500">No company profile found.</p>
        </div>
      </CompanyLayout>
    );
  }

  const { percent, missing } = getProfileCompletion(toCompanyFormShape(company));
  const initial = company.companyName.charAt(0).toUpperCase() || "C";

  return (
    <CompanyLayout>
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            {company.logoUrl ? (
              <img
                src={company.logoUrl}
                alt=""
                className="w-14 h-14 rounded-xl object-cover shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl flex items-center justify-center text-white text-xl font-bold shrink-0 bg-teal-600">
                {initial}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-gray-900">
                  {company.companyName}
                </h1>
                <Badge variant={statusBadgeVariant(company.status)}>
                  {statusLabel(company.status)}
                </Badge>
              </div>
              <p className="text-sm text-gray-500 mt-0.5">
                {company.tagline || "No tagline set"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigate("/institution/register?tab=company&edit=company")
              }
            >
              <Pencil className="w-4 h-4" /> Edit Profile
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/company/${company.id}`)}
            >
              <ExternalLink className="w-4 h-4" /> View Profile
            </Button>
          </div>
        </div>

        {/* Pending banner */}
        {company.status === "pending" && (
          <Card className="p-4 bg-amber-50 border-amber-100 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-800">
                Your profile is awaiting admin review
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                You'll be notified once it's approved and visible to students.
              </p>
            </div>
          </Card>
        )}

        {/* Inactive banner */}
        {(company.status === "suspended" || company.status === "rejected") && (
          <Card className="p-4 bg-gray-50 border-gray-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-gray-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-gray-700">
                Your profile is not currently visible to students
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {company.status === "suspended"
                  ? "You deactivated this listing. Contact support if you'd like it reactivated."
                  : "This listing was rejected. Contact support for details."}
              </p>
            </div>
          </Card>
        )}

        {/* Profile completion */}
        <ProfileCompletionBanner
          percent={percent}
          missing={missing}
          onCompleteProfile={() => navigate("/company/profile/complete")}
        />

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          <Card className="p-4">
            <div className="w-9 h-9 rounded-lg bg-teal-50 flex items-center justify-center mb-2">
              <Eye className="w-4 h-4 text-teal-600" />
            </div>
            <p className="text-2xl font-bold text-gray-900">
              {stats?.totalViews ?? 0}
            </p>
            <p className="text-xs text-gray-500">Profile views</p>
          </Card>
          <Card className="p-4">
            <div className="w-9 h-9 rounded-lg bg-teal-50 flex items-center justify-center mb-2">
              <Bookmark className="w-4 h-4 text-teal-600" />
            </div>
            <p className="text-2xl font-bold text-gray-900">
              {stats?.totalSaves ?? 0}
            </p>
            <p className="text-xs text-gray-500">Saved by students</p>
          </Card>
          <Card className="p-4">
            <div className="w-9 h-9 rounded-lg bg-teal-50 flex items-center justify-center mb-2">
              <Send className="w-4 h-4 text-teal-600" />
            </div>
            <p className="text-2xl font-bold text-gray-900">
              {stats?.totalApplied ?? 0}
            </p>
            <p className="text-xs text-gray-500">Applied marks</p>
          </Card>
        </div>

        {/* Positions available */}
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-3">
            Positions available
          </h2>
          <div className="flex items-end gap-3">
            <Input
              label="Number of open positions"
              type="number"
              min={0}
              max={MAX_SLOTS}
              value={slotsDraft}
              onChange={(e) => setSlotsDraft(e.target.value)}
            />
            <Button size="sm" onClick={handleSaveSlots} disabled={savingSlots}>
              <Save className="w-4 h-4" />{" "}
              {savingSlots ? "Saving..." : "Save"}
            </Button>
          </div>
        </Card>

        {/* Deactivate + logout */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          {company.status === "approved" && (
            <Button
              variant="outline"
              className="flex-1 text-red-600 border-red-200 hover:bg-red-50"
              onClick={() => setShowDeactivateConfirm(true)}
            >
              <Ban className="w-4 h-4" /> Deactivate Profile
            </Button>
          )}
          <Button
            variant="outline"
            className="flex-1 text-gray-600 border-gray-200 hover:bg-gray-50"
            onClick={handleLogout}
          >
            <LogOut className="w-4 h-4" /> Log Out
          </Button>
        </div>
      </div>

      <AnimatedModal
        isOpen={showDeactivateConfirm}
        onClose={() => setShowDeactivateConfirm(false)}
      >
        <div className="p-6 max-w-sm">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">
                Deactivate your profile?
              </h3>
              <p className="text-sm text-gray-500">
                Students won't be able to find your company while it's
                deactivated. You can contact support to be reactivated later.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              onClick={() => setShowDeactivateConfirm(false)}
              disabled={deactivating}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-red-600 hover:bg-red-700"
              onClick={handleDeactivate}
              disabled={deactivating}
            >
              {deactivating ? "Deactivating..." : "Deactivate"}
            </Button>
          </div>
        </div>
      </AnimatedModal>
    </CompanyLayout>
  );
}