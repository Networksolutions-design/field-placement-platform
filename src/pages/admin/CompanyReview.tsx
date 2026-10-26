import { useEffect, useState, type ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatedModal } from "@/components/motion/AnimatedModal";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MapPin,
  Mail,
  MessageCircle,
  Globe,
  Phone,
  Building2,
  GraduationCap,
  ListChecks,
  AlertTriangle,
  FileText,
  Linkedin,
  Twitter,
  Instagram,
  Facebook,
  Trash2,
} from "lucide-react";

interface Socials {
  linkedin: string | null;
  instagram: string | null;
  x: string | null;
  facebook: string | null;
}

interface Coordinates {
  lat: number;
  lng: number;
}

interface ChecklistItem {
  id: string;
  label: string;
}

interface CompanyView {
  id: string;
  name: string;
  tagline: string | null;
  categories: string[];
  description: string | null;
  address: string;
  poBox: string | null;
  phone: string | null;
  whatsapp: string | null;
  contactEmail: string;
  companyEmail: string;
  website: string | null;
  socials: Socials;
  coordinates: Coordinates | null;
  eligibleYears: string[];
  preferredProgrammes: string[];
  extraRequirements: string | null;
  applicationMethod: string;
  availableSlots: number;
  logoUrl: string | null;
  coverUrl: string | null;
  status: string;
  authorisedRepConfirmed: boolean;
  registeredByAdmin: boolean;
  adminViewed: boolean;
}

interface RawCompanyRow {
  id: string;
  company_name: string;
  tagline: string | null;
  categories: unknown;
  description: string | null;
  address: string;
  po_box: string | null;
  phone: string | null;
  whatsapp: string | null;
  contact_email: string;
  company_email: string;
  website: string | null;
  socials: unknown;
  coordinates: unknown;
  eligible_years: unknown;
  preferred_programmes: unknown;
  extra_requirements: string | null;
  application_method: string;
  available_slots: number;
  logo_url: string | null;
  cover_url: string | null;
  status: string;
  authorised_rep_confirmed: boolean;
  registered_by_admin: boolean;
  admin_viewed: boolean;
}

const COMPANY_COLUMNS =
  "id, company_name, tagline, categories, description, address, po_box, phone, whatsapp, contact_email, company_email, website, socials, coordinates, eligible_years, preferred_programmes, extra_requirements, application_method, available_slots, logo_url, cover_url, status, authorised_rep_confirmed, registered_by_admin, admin_viewed";

const MAX_REJECTION_REASON = 500;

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

function asCoordinates(value: unknown): Coordinates | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  return typeof v.lat === "number" && typeof v.lng === "number"
    ? { lat: v.lat, lng: v.lng }
    : null;
}

function mapCompanyRow(row: RawCompanyRow): CompanyView {
  return {
    id: row.id,
    name: row.company_name,
    tagline: row.tagline,
    categories: asStringArray(row.categories),
    description: row.description,
    address: row.address,
    poBox: row.po_box,
    phone: row.phone,
    whatsapp: row.whatsapp,
    contactEmail: row.contact_email,
    companyEmail: row.company_email,
    website: row.website,
    socials: asSocials(row.socials),
    coordinates: asCoordinates(row.coordinates),
    eligibleYears: asStringArray(row.eligible_years),
    preferredProgrammes: asStringArray(row.preferred_programmes),
    extraRequirements: row.extra_requirements,
    applicationMethod: row.application_method,
    availableSlots: row.available_slots,
    logoUrl: row.logo_url,
    coverUrl: row.cover_url,
    status: row.status,
    authorisedRepConfirmed: row.authorised_rep_confirmed,
    registeredByAdmin: row.registered_by_admin,
    adminViewed: row.admin_viewed,
  };
}

function toSafeHttpUrl(input: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withProtocol = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    return url.protocol === "http:" || url.protocol === "https:"
      ? withProtocol
      : null;
  } catch {
    return null;
  }
}

function statusBadgeVariant(status: string): "teal" | "amber" | "red" | "gray" {
  if (status === "approved") return "teal";
  if (status === "pending") return "amber";
  if (status === "rejected" || status === "suspended") return "red";
  return "gray";
}

function statusLabel(status: string): string {
  if (status === "approved") return "Approved";
  if (status === "pending") return "Pending";
  if (status === "rejected") return "Rejected";
  if (status === "suspended") return "Suspended";
  return status;
}

interface RawSettingsValue {
  items?: unknown;
}

function parseChecklist(value: unknown): ChecklistItem[] {
  if (typeof value !== "object" || value === null) return [];
  const items = (value as RawSettingsValue).items;
  if (!Array.isArray(items)) return [];
  const result: ChecklistItem[] = [];
  for (const raw of items) {
    if (typeof raw !== "object" || raw === null) continue;
    const obj = raw as Record<string, unknown>;
    if (typeof obj.id === "string" && typeof obj.label === "string") {
      result.push({ id: obj.id, label: obj.label });
    }
  }
  return result;
}

export function AdminCompanyReview() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [company, setCompany] = useState<CompanyView | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);

  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showSuspendConfirm, setShowSuspendConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [actionPending, setActionPending] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoadingCompany(true);
    setLoadError(false);

    async function loadCompany(companyId: string) {
      const { data, error } = await supabase
        .from("companies")
        .select(COMPANY_COLUMNS)
        .eq("id", companyId)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("AdminCompanyReview: failed to load company —", error.message);
        setLoadError(true);
      } else if (data) {
        setCompany(mapCompanyRow(data as RawCompanyRow));
      }
      setLoadingCompany(false);
    }

    loadCompany(id);
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    async function loadChecklist() {
      const { data, error } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "approval_checklist")
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("AdminCompanyReview: failed to load checklist —", error.message);
        setChecklist([]);
        return;
      }
      setChecklist(data ? parseChecklist(data.value) : []);
    }

    loadChecklist();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadingCompany) {
    return (
      <AdminLayout>
        <div className="max-w-4xl mx-auto px-4 py-16 text-center">
          <p className="text-sm text-gray-500">Loading…</p>
        </div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout>
        <div className="max-w-4xl mx-auto px-4 py-16 text-center">
          <p className="text-sm text-gray-500 mb-4">
            Couldn't load this company. Please refresh and try again.
          </p>
          <Button size="sm" onClick={() => navigate("/admin/dashboard")}>
            Back to dashboard
          </Button>
        </div>
      </AdminLayout>
    );
  }

  if (!company || !id) {
    return (
      <AdminLayout>
        <div className="max-w-4xl mx-auto px-4 py-16 text-center">
          <p className="text-sm text-gray-500 mb-4">Company not found.</p>
          <Button size="sm" onClick={() => navigate("/admin/dashboard")}>
            Back to dashboard
          </Button>
        </div>
      </AdminLayout>
    );
  }

  // Capture non-null values for use inside async closures below,
  // since TypeScript drops narrowing inside nested functions.
  const currentCompany = company;
  const currentId = id;

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    currentCompany.address,
  )}`;
  const whatsappUrl = currentCompany.whatsapp
    ? `https://wa.me/${currentCompany.whatsapp}`
    : null;
  const emailAddress = currentCompany.contactEmail || currentCompany.companyEmail;
  const emailUrl = emailAddress ? `mailto:${emailAddress}` : null;
  const websiteUrl = toSafeHttpUrl(currentCompany.website);
  const linkedinUrl = toSafeHttpUrl(currentCompany.socials.linkedin);
  const instagramUrl = toSafeHttpUrl(currentCompany.socials.instagram);
  const twitterUrl = toSafeHttpUrl(currentCompany.socials.x);
  const facebookUrl = toSafeHttpUrl(currentCompany.socials.facebook);
  const hasSocials = Boolean(
    linkedinUrl || instagramUrl || twitterUrl || facebookUrl,
  );

  const allChecked =
    checklist.length > 0 && checklist.every((item) => checked[item.id]);

  async function logAction(action: string, targetName: string, notes?: string) {
    if (!user || !currentId) return;
    const { error } = await supabase.from("activity_logs").insert({
      admin_id: user.id,
      admin_email: user.email ?? "unknown",
      action,
      target_id: currentId,
      target_type: "company",
      target_name: targetName,
      notes: notes ?? null,
    });
    if (error) {
      console.error("AdminCompanyReview: activity log failed —", error.message);
    }
  }

  async function runUpdate(
    updates: Record<string, unknown>,
    action: string,
    notes?: string,
  ): Promise<boolean> {
    setActionPending(true);
    const { data, error } = await supabase
      .from("companies")
      .update(updates)
      .eq("id", currentId)
      .select("id");
    setActionPending(false);

    if (error || !data || data.length === 0) {
      console.error(
        `AdminCompanyReview: ${action} failed —`,
        error?.message ?? "no row matched (blocked by RLS or already removed)",
      );
      return false;
    }

    await logAction(action, currentCompany.name, notes);
    return true;
  }

  async function handleApprove() {
    const ok = await runUpdate(
      {
        status: "approved",
        admin_viewed: true,
        approved_at: new Date().toISOString(),
      },
      "approved",
    );
    setShowApproveConfirm(false);
    if (ok) navigate("/admin/dashboard");
  }

  async function handleReject() {
    const reason = rejectReason.trim();
    if (!reason) return;
    const ok = await runUpdate(
      { status: "rejected", rejection_reason: reason, admin_viewed: true },
      "rejected",
      reason,
    );
    if (ok) navigate("/admin/dashboard");
  }

  async function handleSuspend() {
    const ok = await runUpdate({ status: "suspended" }, "suspended");
    setShowSuspendConfirm(false);
    if (ok) navigate("/admin/dashboard");
  }

  async function handleDelete() {
    setActionPending(true);
    const { data, error } = await supabase
      .from("companies")
      .delete()
      .eq("id", currentId)
      .select("id");
    setActionPending(false);
    setShowDeleteConfirm(false);

    if (error || !data || data.length === 0) {
      console.error(
        "AdminCompanyReview: delete failed —",
        error?.message ?? "no row matched (blocked by RLS or already removed)",
      );
      return;
    }

    await logAction("deleted", currentCompany.name);
    navigate("/admin/dashboard");
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate("/admin/dashboard")}
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-4"
        >
          <ArrowLeft className="w-4 h-4" /> Back to dashboard
        </button>

        <div className="flex items-start gap-4 mb-6">
          {currentCompany.logoUrl ? (
            <img
              src={currentCompany.logoUrl}
              alt=""
              className="w-14 h-14 rounded-xl object-cover shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl flex items-center justify-center text-white text-xl font-bold shrink-0 bg-teal-600">
              {currentCompany.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900">
                {currentCompany.name}
              </h1>
              <Badge variant={statusBadgeVariant(currentCompany.status)}>
                {statusLabel(currentCompany.status)}
              </Badge>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {currentCompany.tagline || "Not set"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline">
              <MapPin className="w-4 h-4" /> Go to Location
            </Button>
          </a>
          {whatsappUrl && (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline">
                <MessageCircle className="w-4 h-4" /> WhatsApp
              </Button>
            </a>
          )}
          {emailUrl && (
            <a href={emailUrl}>
              <Button size="sm" variant="outline">
                <Mail className="w-4 h-4" /> Email
              </Button>
            </a>
          )}
          {websiteUrl && (
            <a href={websiteUrl} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline">
                <Globe className="w-4 h-4" /> Website
              </Button>
            </a>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-600" />
                Company overview
              </h2>
              <p className="text-sm text-gray-600 leading-relaxed mb-4">
                {currentCompany.description || "Not set"}
              </p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Detail
                  label="Categories"
                  value={
                    currentCompany.categories.length > 0
                      ? currentCompany.categories.join(", ")
                      : "Not set"
                  }
                />
                <Detail
                  label="Authorised rep confirmed"
                  value={currentCompany.authorisedRepConfirmed ? "Yes" : "No"}
                />
                <Detail
                  label="Registered by admin"
                  value={currentCompany.registeredByAdmin ? "Yes" : "No"}
                />
                <Detail
                  label="Positions available"
                  value={String(currentCompany.availableSlots)}
                />
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-600" />
                Location & contact
              </h2>
              <div className="space-y-2 text-sm">
                <ContactRow
                  icon={MapPin}
                  label="Address"
                  value={currentCompany.address}
                />
                <ContactRow
                  icon={Mail}
                  label="P.O. Box"
                  value={currentCompany.poBox ?? "Not set"}
                />
                <ContactRow
                  icon={Phone}
                  label="Phone"
                  value={currentCompany.phone ?? "Not set"}
                />
                <ContactRow
                  icon={MessageCircle}
                  label="WhatsApp"
                  value={currentCompany.whatsapp ?? "Not set"}
                  href={whatsappUrl ?? undefined}
                />
                <ContactRow
                  icon={Mail}
                  label="Contact Email"
                  value={emailAddress || "Not set"}
                  href={emailUrl ?? undefined}
                />
                <ContactRow
                  icon={Globe}
                  label="Website"
                  value={currentCompany.website ?? "Not set"}
                  href={websiteUrl ?? undefined}
                />
                <ContactRow
                  icon={MapPin}
                  label="Coordinates"
                  value={
                    currentCompany.coordinates
                      ? `${currentCompany.coordinates.lat}, ${currentCompany.coordinates.lng}`
                      : "Not set"
                  }
                />
              </div>
            </Card>

            {hasSocials && (
              <Card className="p-6">
                <h2 className="text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-teal-600" />
                  Social media links
                </h2>
                <div className="flex flex-wrap gap-3">
                  {linkedinUrl && <SocialLink href={linkedinUrl} Icon={Linkedin} />}
                  {twitterUrl && <SocialLink href={twitterUrl} Icon={Twitter} />}
                  {instagramUrl && (
                    <SocialLink href={instagramUrl} Icon={Instagram} />
                  )}
                  {facebookUrl && (
                    <SocialLink href={facebookUrl} Icon={Facebook} />
                  )}
                </div>
              </Card>
            )}

            <Card className="p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-teal-600" />
                Placement criteria
              </h2>
              <div className="mb-4">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                  Eligible years
                </p>
                <div className="flex flex-wrap gap-2">
                  {currentCompany.eligibleYears.length > 0 ? (
                    currentCompany.eligibleYears.map((y) => (
                      <Badge key={y} variant="teal">
                        {y}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-gray-400">Not set</span>
                  )}
                </div>
              </div>
              <div className="mb-4">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                  Preferred programmes
                </p>
                <div className="flex flex-wrap gap-2">
                  {currentCompany.preferredProgrammes.length > 0 ? (
                    currentCompany.preferredProgrammes.map((p) => (
                      <Badge key={p} variant="gray">
                        {p}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-gray-400">Not set</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                  Extra requirements
                </p>
                <p className="text-sm text-gray-600">
                  {currentCompany.extraRequirements || "Not set"}
                </p>
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-600" />
                Application method
              </h2>
              <p className="text-sm text-gray-700">
                {currentCompany.applicationMethod === "email_whatsapp"
                  ? "Email or WhatsApp a scanned copy"
                  : currentCompany.applicationMethod === "office_visit"
                    ? "Drop off a hard-copy letter at our office"
                    : "Not specified"}
              </p>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-gray-900 mb-1 flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-teal-600" />
                Review checklist
              </h2>
              <p className="text-xs text-gray-500 mb-4">
                Tick off each item as you verify it for this company.
              </p>
              {checklist.length === 0 ? (
                <p className="text-sm text-gray-400 py-4 text-center">
                  No checklist items defined.
                </p>
              ) : (
                <ul className="space-y-1">
                  {checklist.map((item) => (
                    <li key={item.id}>
                      <label className="flex items-start gap-3 py-2 px-2 rounded-lg hover:bg-gray-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!checked[item.id]}
                          onChange={(e) =>
                            setChecked((prev) => ({
                              ...prev,
                              [item.id]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="text-sm text-gray-700">{item.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {checklist.length > 0 && (
                <p className="text-xs text-gray-400 mt-3 pt-3 border-t border-gray-100">
                  {allChecked
                    ? "All items confirmed."
                    : `${checklist.filter((i) => !checked[i.id]).length} item(s) remaining.`}
                </p>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-gray-900 mb-4">
                Decision
              </h2>
              {!rejecting ? (
                <div className="space-y-2">
                  <Button
                    className="w-full"
                    disabled={actionPending}
                    onClick={() => {
                      if (allChecked) {
                        handleApprove();
                      } else {
                        setShowApproveConfirm(true);
                      }
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" /> Approve company
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full text-red-600 border-red-200 hover:bg-red-50"
                    disabled={actionPending}
                    onClick={() => setRejecting(true)}
                  >
                    <XCircle className="w-4 h-4" /> Reject
                  </Button>

                  {currentCompany.status === "approved" && (
                    <Button
                      variant="outline"
                      className="w-full text-amber-600 border-amber-200 hover:bg-amber-50"
                      disabled={actionPending}
                      onClick={() => setShowSuspendConfirm(true)}
                    >
                      <AlertTriangle className="w-4 h-4" /> Suspend / Unapprove
                    </Button>
                  )}

                  <Button
                    variant="outline"
                    className="w-full text-gray-600 border-gray-200 hover:bg-gray-50"
                    disabled={actionPending}
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    <Trash2 className="w-4 h-4" /> Delete Company
                  </Button>
                </div>
              ) : (
                <div className="animate-[fadeIn_0.2s_ease-out]">
                  <Textarea
                    label="Reason for rejection"
                    name="rejectReason"
                    placeholder="e.g. Missing business registration document..."
                    rows={3}
                    maxLength={MAX_REJECTION_REASON}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                  />
                  <div className="flex gap-2 mt-3">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="flex-1"
                      disabled={actionPending}
                      onClick={() => {
                        setRejecting(false);
                        setRejectReason("");
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1 bg-red-600 hover:bg-red-700"
                      onClick={handleReject}
                      disabled={actionPending || !rejectReason.trim()}
                    >
                      Confirm
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      {/* Approve confirmation modal */}
      <AnimatedModal
        isOpen={showApproveConfirm}
        onClose={() => setShowApproveConfirm(false)}
      >
        <div className="p-6">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">Approve anyway?</h3>
              <p className="text-sm text-gray-500">
                Not all checklist items are confirmed. Approve anyway?
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              disabled={actionPending}
              onClick={() => setShowApproveConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1"
              onClick={handleApprove}
              disabled={actionPending}
            >
              Approve anyway
            </Button>
          </div>
        </div>
      </AnimatedModal>

      {/* Suspend confirmation modal */}
      <AnimatedModal
        isOpen={showSuspendConfirm}
        onClose={() => setShowSuspendConfirm(false)}
      >
        <div className="p-6">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">
                Suspend company?
              </h3>
              <p className="text-sm text-gray-500">
                This will remove the company from student browse results. You
                can re-approve later.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              disabled={actionPending}
              onClick={() => setShowSuspendConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-amber-600 hover:bg-amber-700"
              onClick={handleSuspend}
              disabled={actionPending}
            >
              Suspend
            </Button>
          </div>
        </div>
      </AnimatedModal>

      {/* Delete confirmation modal */}
      <AnimatedModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
      >
        <div className="p-6">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">
                Delete company permanently?
              </h3>
              <p className="text-sm text-gray-500">
                This action cannot be undone. The company profile and any
                associated data will be removed.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              disabled={actionPending}
              onClick={() => setShowDeleteConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-red-600 hover:bg-red-700"
              onClick={handleDelete}
              disabled={actionPending}
            >
              Delete
            </Button>
          </div>
        </div>
      </AnimatedModal>
    </AdminLayout>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-medium text-gray-700">{value}</p>
    </div>
  );
}

function ContactRow({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  href?: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
      <div className="min-w-0">
        <span className="text-xs text-gray-400 mr-1.5">{label}:</span>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-teal-600 font-medium break-words hover:underline"
          >
            {value}
          </a>
        ) : (
          <span className="text-sm text-gray-700 break-words">{value}</span>
        )}
      </div>
    </div>
  );
}

function SocialLink({
  href,
  Icon,
}: {
  href: string;
  Icon: ComponentType<{ className?: string }>;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-teal-50 hover:text-teal-700 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </a>
  );
}