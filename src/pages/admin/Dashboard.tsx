import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AnimatedModal } from "@/components/motion/AnimatedModal";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { supabase } from "@/lib/supabase";
import {
  CheckCircle2,
  XCircle,
  Flag,
  Ban,
  Clock,
  MapPin,
  ChevronRight,
  Building2,
  CircleDot,
  ListChecks,
  Plus,
  X,
  FileText,
  RotateCcw,
  Save,
} from "lucide-react";

// ---------- Constants ----------

const DEFAULT_LETTER_TEMPLATE = `Dear Hiring Manager,\n\nMy name is {studentName}, a {course} student at {university}. I am writing to express my interest in a field placement opportunity at {companyName}, located at {companyAddress}.\n\nSincerely,\n{studentName}`;

const COMPANY_COLUMNS =
  "id, company_name, tagline, categories, address, contact_email, company_email, status, admin_viewed, registered_by_admin, logo_url, created_at";
const UNIVERSITY_COLUMNS =
  "id, university_name, acronym, university_type, tcu_registration_number, address, university_email, status, admin_viewed, logo_url, created_at";
const REPORT_COLUMNS = "id, company_id, reason, status, created_at";
const LOG_COLUMNS = "id, admin_email, action, target_name, notes, created_at";

const MAX_REJECTION_REASON = 500;
const MAX_CHECKLIST_LABEL = 200;
const MAX_CHECKLIST_ITEMS = 50;
const MAX_TEMPLATE_LENGTH = 5000;
const LOG_LIMIT = 20;

// ---------- Types (no `any`) ----------

type EntityType = "company" | "university";
type ActionKind = "approve" | "reject" | "suspend" | "restore";
type CompanyTab = "pending" | "approved" | "suspended" | "rejected"| "all";

interface AdminCompany {
  id: string;
  name: string;
  tagline: string | null;
  category: string;
  address: string;
  email: string;
  status: string;
  adminViewed: boolean;
  logoUrl: string | null;
  createdAt: string;
}

interface AdminUniversity {
  id: string;
  name: string;
  acronym: string | null;
  universityType: string;
  tcuRegistrationNumber: string;
  address: string;
  email: string;
  status: string;
  adminViewed: boolean;
}

interface ChecklistItem {
  id: string;
  label: string;
}

interface Report {
  id: string;
  companyId: string;
  reason: string;
  createdAt: string;
}

interface ActivityLog {
  id: string;
  action: string;
  targetName: string | null;
  adminEmail: string;
  notes: string | null;
  createdAt: string;
}

interface PendingAction {
  kind: ActionKind;
  entity: EntityType;
  id: string;
  name: string;
}

interface RawCompanyRow {
  id: string;
  company_name: string;
  tagline: string | null;
  categories: unknown;
  address: string;
  contact_email: string | null;
  company_email: string;
  status: string;
  admin_viewed: boolean;
  logo_url: string | null;
  created_at: string;
}

interface RawUniversityRow {
  id: string;
  university_name: string;
  acronym: string | null;
  university_type: string;
  tcu_registration_number: string;
  address: string;
  university_email: string;
  status: string;
  admin_viewed: boolean;
}

interface RawReportRow {
  id: string;
  company_id: string;
  reason: string;
  created_at: string;
}

interface RawLogRow {
  id: string;
  admin_email: string;
  action: string;
  target_name: string | null;
  notes: string | null;
  created_at: string;
}

// ---------- Pure helpers ----------

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function mapCompany(row: RawCompanyRow): AdminCompany {
  return {
    id: row.id,
    name: row.company_name,
    tagline: row.tagline,
    category: asStringArray(row.categories)[0] ?? "—",
    address: row.address,
    email: row.contact_email || row.company_email,
    status: row.status,
    adminViewed: row.admin_viewed,
    logoUrl: row.logo_url,
    createdAt: formatDate(row.created_at),
  };
}

function mapUniversity(row: RawUniversityRow): AdminUniversity {
  return {
    id: row.id,
    name: row.university_name,
    acronym: row.acronym,
    universityType: row.university_type,
    tcuRegistrationNumber: row.tcu_registration_number,
    address: row.address,
    email: row.university_email,
    status: row.status,
    adminViewed: row.admin_viewed,
  };
}

function parseChecklist(value: unknown): ChecklistItem[] {
  if (typeof value !== "object" || value === null) return [];
  const items = (value as Record<string, unknown>).items;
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

function parseTemplate(value: unknown): string {
  if (typeof value !== "object" || value === null) return "";
  const t = (value as Record<string, unknown>).template;
  return typeof t === "string" ? t : "";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown date" : d.toLocaleDateString();
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown time" : d.toLocaleString();
}

function statusBadgeVariant(status: string): "green" | "amber" | "red" | "gray" {
  if (status === "approved") return "green";
  if (status === "pending") return "amber";
  if (status === "rejected" || status === "suspended") return "red";
  return "gray";
}

const ACTION_COPY: Record<
  ActionKind,
  { title: string; body: string; confirm: string; danger: boolean }
> = {
  approve: {
    title: "Approve this listing?",
    body: "It will become visible to students immediately.",
    confirm: "Approve",
    danger: false,
  },
  reject: {
    title: "Reject this listing?",
    body: "Give a reason so the applicant knows what to fix.",
    confirm: "Confirm rejection",
    danger: true,
  },
  suspend: {
    title: "Suspend this listing?",
    body: "It will be removed from student browse results. You can restore it later.",
    confirm: "Suspend",
    danger: true,
  },
  restore: {
    title: "Restore this listing?",
    body: "It will become visible to students again.",
    confirm: "Restore",
    danger: false,
  },
};

export function AdminDashboard() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user } = useAuth();

  const isMountedRef = useRef(true);
  const [companies, setCompanies] = useState<AdminCompany[]>([]);
  const [universities, setUniversities] = useState<AdminUniversity[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([]);
  const [savedTemplate, setSavedTemplate] = useState(DEFAULT_LETTER_TEMPLATE);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [tab, setTab] = useState<CompanyTab>("pending");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionPending, setActionPending] = useState(false);

  const [checklistInput, setChecklistInput] = useState("");
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [letterDraft, setLetterDraft] = useState(DEFAULT_LETTER_TEMPLATE);
  const [savingLetter, setSavingLetter] = useState(false);

  // Reset on mount so React StrictMode's mount/unmount/mount cycle in dev
  // doesn't leave the flag stuck at false.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Loads everything the dashboard shows. Called on mount and again after
  // every write. This queries the tables directly and deliberately does NOT
  // use useData(), which only returns approved rows. The admin RLS policies
  // allow reading every status.
  const loadData = useCallback(async (isFirstLoad: boolean) => {
    if (isFirstLoad) setLoading(true);

    const [companiesRes, universitiesRes, reportsRes, logsRes, checklistRes, templateRes] =
      await Promise.all([
        supabase
          .from("companies")
          .select(COMPANY_COLUMNS)
          .order("created_at", { ascending: false }),
        supabase
          .from("universities")
          .select(UNIVERSITY_COLUMNS)
          .order("created_at", { ascending: false }),
        supabase
          .from("reports")
          .select(REPORT_COLUMNS)
          .eq("status", "open")
          .order("created_at", { ascending: false }),
        supabase
          .from("activity_logs")
          .select(LOG_COLUMNS)
          .order("created_at", { ascending: false })
          .limit(LOG_LIMIT),
        supabase.from("settings").select("value").eq("key", "approval_checklist").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "letter_template").maybeSingle(),
      ]);

    if (!isMountedRef.current) return;

    // Companies and universities are the core of this page, so a failure
    // there shows the error screen. The rest degrade to empty sections.
    if (companiesRes.error || universitiesRes.error) {
      console.error(
        "AdminDashboard: failed to load institutions —",
        companiesRes.error?.message ?? universitiesRes.error?.message,
      );
      setLoadError(true);
      setLoading(false);
      return;
    }
    setLoadError(false);
    setCompanies((companiesRes.data as RawCompanyRow[]).map(mapCompany));
    setUniversities((universitiesRes.data as RawUniversityRow[]).map(mapUniversity));

    if (reportsRes.error) {
      console.error("AdminDashboard: failed to load reports —", reportsRes.error.message);
      setReports([]);
    } else {
      setReports(
        (reportsRes.data as RawReportRow[]).map((r) => ({
          id: r.id,
          companyId: r.company_id,
          reason: r.reason,
          createdAt: formatDate(r.created_at),
        })),
      );
    }

    if (logsRes.error) {
      console.error("AdminDashboard: failed to load activity logs —", logsRes.error.message);
      setActivityLogs([]);
    } else {
      setActivityLogs(
        (logsRes.data as RawLogRow[]).map((l) => ({
          id: l.id,
          action: l.action,
          targetName: l.target_name,
          adminEmail: l.admin_email,
          notes: l.notes,
          createdAt: formatDateTime(l.created_at),
        })),
      );
    }

    if (checklistRes.error) {
      console.error("AdminDashboard: failed to load checklist —", checklistRes.error.message);
    } else {
      setChecklistItems(checklistRes.data ? parseChecklist(checklistRes.data.value) : []);
    }

    if (templateRes.error) {
      console.error("AdminDashboard: failed to load letter template —", templateRes.error.message);
    } else {
      const template = templateRes.data ? parseTemplate(templateRes.data.value) : "";
      const effective = template || DEFAULT_LETTER_TEMPLATE;
      setSavedTemplate(effective);
      // Only overwrite the draft on first load so a refetch after some other
      // action doesn't wipe edits the admin is in the middle of.
      if (isFirstLoad) setLetterDraft(effective);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  // ---------- Activity log + confirmed actions ----------

  async function logAction(
    action: string,
    entity: EntityType,
    targetId: string,
    targetName: string,
    notes?: string,
  ) {
    if (!user) return;
    const { error } = await supabase.from("activity_logs").insert({
      admin_id: user.id,
      admin_email: user.email ?? "unknown",
      action,
      target_id: targetId,
      target_type: entity,
      target_name: targetName,
      notes: notes ?? null,
    });
    // The state change already succeeded, so never undo it over a log failure.
    if (error) console.error("AdminDashboard: activity log failed —", error.message);
  }

  function openAction(kind: ActionKind, entity: EntityType, id: string, name: string) {
    setRejectReason("");
    setPendingAction({ kind, entity, id, name });
  }

  function closeAction() {
    if (actionPending) return;
    setPendingAction(null);
    setRejectReason("");
  }

  async function runPendingAction() {
    if (!pendingAction || !user || actionPending) return;
    const { kind, entity, id, name } = pendingAction;

    const reason = rejectReason.trim();
    if (kind === "reject" && !reason) return;

    const nowIso = new Date().toISOString();
    let updates: Record<string, string | boolean>;
    let logName: string;
    if (kind === "approve") {
      updates = { status: "approved", admin_viewed: true, approved_at: nowIso };
      logName = "approved";
    } else if (kind === "reject") {
      updates = { status: "rejected", rejection_reason: reason, admin_viewed: true };
      logName = "rejected";
    } else if (kind === "suspend") {
      updates = { status: "suspended" };
      logName = "suspended";
    } else {
      updates = { status: "approved", admin_viewed: true };
      logName = "restored";
    }

    setActionPending(true);
    const table = entity === "company" ? "companies" : "universities";
    // .select("id") makes a silently-blocked write (0 rows) detectable.
    const { data, error } = await supabase.from(table).update(updates).eq("id", id).select("id");
    if (!isMountedRef.current) return;
    setActionPending(false);

    if (error || !data || data.length === 0) {
      console.error(
        `AdminDashboard: ${logName} failed —`,
        error?.message ?? "no row matched (blocked by RLS or already removed)",
      );
      showToast("Action failed. Please try again.", "error");
      return;
    }

    await logAction(logName, entity, id, name, kind === "reject" ? reason : undefined);
    if (!isMountedRef.current) return;

    setPendingAction(null);
    setRejectReason("");
    showToast(`${name}: ${logName}`, "success");
    await loadData(false);
  }

  async function markViewed(entity: EntityType, id: string, alreadyViewed: boolean) {
    if (alreadyViewed) return;
    // Update local state first so the "New" tag clears immediately.
    if (entity === "company") {
      setCompanies((prev) => prev.map((c) => (c.id === id ? { ...c, adminViewed: true } : c)));
    } else {
      setUniversities((prev) => prev.map((u) => (u.id === id ? { ...u, adminViewed: true } : u)));
    }
    const table = entity === "company" ? "companies" : "universities";
    const { error } = await supabase.from(table).update({ admin_viewed: true }).eq("id", id);
    if (error) console.error(`AdminDashboard: mark ${entity} viewed failed —`, error.message);
  }

  async function dismissReport(reportId: string) {
    const { data, error } = await supabase
      .from("reports")
      .update({ status: "reviewed" })
      .eq("id", reportId)
      .select("id");
    if (error || !data || data.length === 0) {
      console.error(
        "AdminDashboard: dismiss report failed —",
        error?.message ?? "no row matched (blocked by RLS)",
      );
      showToast("Couldn't dismiss the report. Please try again.", "error");
      return;
    }
    await loadData(false);
  }

  // ---------- Settings writes (admin-only by RLS) ----------

  async function saveChecklist(items: ChecklistItem[]): Promise<boolean> {
    if (!user) return false;
    setSavingChecklist(true);
    const { data, error } = await supabase
      .from("settings")
      .upsert(
        { key: "approval_checklist", value: { items }, updated_by: user.id },
        { onConflict: "key" },
      )
      .select("key");
    if (!isMountedRef.current) return false;
    setSavingChecklist(false);

    if (error || !data || data.length === 0) {
      console.error(
        "AdminDashboard: checklist save failed —",
        error?.message ?? "no row written (blocked by RLS)",
      );
      showToast("Failed to save the checklist. Please try again.", "error");
      return false;
    }
    setChecklistItems(items);
    return true;
  }

  async function addChecklistItem() {
    const label = checklistInput.trim();
    if (!label) return;
    if (label.length > MAX_CHECKLIST_LABEL) {
      showToast(`Items must be ${MAX_CHECKLIST_LABEL} characters or fewer`, "error");
      return;
    }
    if (checklistItems.length >= MAX_CHECKLIST_ITEMS) {
      showToast(`The checklist is limited to ${MAX_CHECKLIST_ITEMS} items`, "error");
      return;
    }
    const ok = await saveChecklist([...checklistItems, { id: crypto.randomUUID(), label }]);
    if (ok) setChecklistInput("");
  }

  async function removeChecklistItem(itemId: string) {
    await saveChecklist(checklistItems.filter((item) => item.id !== itemId));
  }

  async function saveLetterTemplate(template: string): Promise<boolean> {
    if (!user) return false;
    if (template.length > MAX_TEMPLATE_LENGTH) {
      showToast(`The template must be ${MAX_TEMPLATE_LENGTH} characters or fewer`, "error");
      return false;
    }
    setSavingLetter(true);
    const { data, error } = await supabase
      .from("settings")
      .upsert(
        { key: "letter_template", value: { template }, updated_by: user.id },
        { onConflict: "key" },
      )
      .select("key");
    if (!isMountedRef.current) return false;
    setSavingLetter(false);

    if (error || !data || data.length === 0) {
      console.error(
        "AdminDashboard: letter template save failed —",
        error?.message ?? "no row written (blocked by RLS)",
      );
      showToast("Failed to save the template. Please try again.", "error");
      return false;
    }
    setSavedTemplate(template);
    return true;
  }

  async function handleSaveTemplate() {
    if (await saveLetterTemplate(letterDraft)) showToast("Template saved", "success");
  }

  async function handleResetTemplate() {
    setLetterDraft(DEFAULT_LETTER_TEMPLATE);
    if (await saveLetterTemplate(DEFAULT_LETTER_TEMPLATE)) {
      showToast("Template reset to default", "success");
    }
  }

  // ---------- Render ----------

  if (!user) return null; // RequireRole in App.tsx already gates this route

  if (loading) {
    return (
      <AdminLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500">Loading admin dashboard…</p>
        </div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-sm text-gray-500 mb-4">
            Couldn't load the dashboard. Please try again.
          </p>
          <Button size="sm" onClick={() => void loadData(true)}>
            Retry
          </Button>
        </div>
      </AdminLayout>
    );
  }

  const byStatus = (status: string) => companies.filter((c) => c.status === status);
  const pendingCompanies = byStatus("pending");
  const approvedCompanies = byStatus("approved");
  const suspendedCompanies = byStatus("suspended");
  const rejectedCompanies = byStatus("rejected");
  const pendingUniversities = universities.filter((u) => u.status === "pending");
  const approvedUniversities = universities.filter((u) => u.status === "approved");

  const newPendingCount =
    pendingCompanies.filter((c) => !c.adminViewed).length +
    pendingUniversities.filter((u) => !u.adminViewed).length;

  const totalInstitutions = companies.length + universities.length;
  const totalLive = approvedCompanies.length + approvedUniversities.length;
  const totalPending = pendingCompanies.length + pendingUniversities.length;

  const tabCounts: Record<CompanyTab, number> = {
    pending: pendingCompanies.length + pendingUniversities.length,
    approved: approvedCompanies.length,
    suspended: suspendedCompanies.length,
    rejected: rejectedCompanies.length,
    all: companies.length,
  };
  const tabCompanies: Record<CompanyTab, AdminCompany[]> = {
    pending: pendingCompanies,
    approved: approvedCompanies,
    suspended: suspendedCompanies,
    rejected: rejectedCompanies,
    all: companies,
  };
  const visibleCompanies = tabCompanies[tab];

  const letterDirty = letterDraft !== savedTemplate;
  const companyNameById = new Map(companies.map((c) => [c.id, c]));

  return (
    <AdminLayout>
      <div className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1 flex items-center gap-2">
          Admin Dashboard
          {newPendingCount > 0 && (
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-500 text-white text-xs font-semibold">
              {newPendingCount}
            </span>
          )}
        </h1>
        <p className="text-sm text-gray-500 mb-8">
          Review company and university approvals and manage reported profiles.
        </p>

        {/* Overview stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {[
            { label: "Total Institutions", value: totalInstitutions, color: "text-teal-600 bg-teal-50", Icon: Building2 },
            { label: "Live", value: totalLive, color: "text-green-600 bg-green-50", Icon: CheckCircle2 },
            { label: "Pending Review", value: totalPending, color: "text-amber-600 bg-amber-50", Icon: Clock },
            { label: "Open Reports", value: reports.length, color: "text-red-600 bg-red-50", Icon: Flag },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2 ${s.color}`}>
                <s.Icon className="w-4 h-4" />
              </div>
              <p className="text-2xl font-bold text-gray-900">{s.value}</p>
              <p className="text-xs text-gray-500">{s.label}</p>
            </Card>
          ))}
        </div>

        {/* Institutions by status */}
        <section className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Companies</h2>
            {/* TODO: "Add company" button returns when AddCompany.tsx and its
                Edge Function are rebuilt. The /admin/add-company route is
                removed, so a button here would lead nowhere. */}
          </div>

          <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mb-4 overflow-x-auto">
            {(["pending", "approved", "suspended", "rejected", "all"] as CompanyTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 whitespace-nowrap px-3 py-2 rounded-lg text-sm font-medium capitalize transition-all ${
                  tab === t ? "bg-white text-teal-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
                }`}
              >
                {t} ({tabCounts[t]})
              </button>
            ))}
          </div>

          {visibleCompanies.length === 0 && (tab !== "pending" || pendingUniversities.length === 0) ? (
            <Card className="p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-green-500 mx-auto mb-3" />
              <p className="text-sm text-gray-500">
               {tab === "pending"
  ? "No institutions waiting for approval. You're all caught up."
  : tab === "all"
    ? "No companies have registered yet."
    : `No ${tab} companies.`}
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {visibleCompanies.map((company) => (
                <Card
                  key={company.id}
                  className="p-5 hover:border-teal-200 hover:shadow-sm transition-all cursor-pointer"
                  onClick={() => {
                    void markViewed("company", company.id, company.adminViewed);
                    navigate(`/admin/company/${company.id}`);
                  }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1">
                      {company.logoUrl ? (
                        <img
                          src={company.logoUrl}
                          alt=""
                          className="w-11 h-11 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-bold shrink-0 bg-teal-600">
                          {company.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-gray-900">{company.name}</h3>
                          <Badge variant="teal">Company</Badge>
                          <Badge variant={statusBadgeVariant(company.status)}>{company.status}</Badge>
                          {!company.adminViewed && company.status === "pending" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600 uppercase tracking-wide">
                              <CircleDot className="w-2.5 h-2.5" /> New
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-500 mt-0.5">{company.tagline || "No tagline"}</p>
                        <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-gray-400">
                          <span>{company.category}</span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {company.address}
                          </span>
                          <span>{company.email}</span>
                          <span>Registered {company.createdAt}</span>
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {company.status === "pending" && (
                        <>
                          <Button size="sm" onClick={() => openAction("approve", "company", company.id, company.name)}>
                            <CheckCircle2 className="w-4 h-4" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => openAction("reject", "company", company.id, company.name)}
                          >
                            <XCircle className="w-4 h-4" /> Reject
                          </Button>
                        </>
                      )}
                      {company.status === "approved" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => openAction("suspend", "company", company.id, company.name)}
                        >
                          <Ban className="w-4 h-4" /> Suspend
                        </Button>
                      )}
                      {company.status === "suspended" && (
                        <Button size="sm" onClick={() => openAction("restore", "company", company.id, company.name)}>
                          <RotateCcw className="w-4 h-4" /> Restore
                        </Button>
                      )}
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </div>
                  </div>
                </Card>
              ))}

              {tab === "pending" &&
                pendingUniversities.map((uni) => (
                  <Card
                    key={uni.id}
                    className="p-5 hover:border-teal-200 hover:shadow-sm transition-all cursor-pointer"
                    onClick={() => void markViewed("university", uni.id, uni.adminViewed)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1">
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-bold shrink-0 bg-blue-600">
                          {(uni.acronym || uni.name).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-gray-900">{uni.name}</h3>
                            <Badge variant="blue">University</Badge>
                            <Badge variant="amber">pending</Badge>
                            {!uni.adminViewed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600 uppercase tracking-wide">
                                <CircleDot className="w-2.5 h-2.5" /> New
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-500 mt-0.5">
                            {uni.acronym ? `${uni.acronym} · ` : ""}
                            {uni.universityType} University
                          </p>
                          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-gray-400">
                            <span>{uni.tcuRegistrationNumber}</span>
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" /> {uni.address}
                            </span>
                            <span>{uni.email}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" onClick={() => openAction("approve", "university", uni.id, uni.name)}>
                          <CheckCircle2 className="w-4 h-4" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => openAction("reject", "university", uni.id, uni.name)}
                        >
                          <XCircle className="w-4 h-4" /> Reject
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
            </div>
          )}
        </section>

        {/* Approval checklist */}
        <section className="mb-10">
          <h2 className="text-lg font-semibold text-gray-900 mb-1 flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-teal-600" />
            Approval checklist
          </h2>
          <p className="text-sm text-gray-500 mb-4">
            Define what reviewers should verify before approving a company.
          </p>
          <Card className="p-5">
            {checklistItems.length > 0 && (
              <ul className="space-y-2 mb-4">
                {checklistItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg bg-gray-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />
                      <span className="text-sm text-gray-700 truncate">{item.label}</span>
                    </div>
                    <button
                      onClick={() => void removeChecklistItem(item.id)}
                      disabled={savingChecklist}
                      className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                      aria-label="Remove checklist item"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={checklistInput}
                maxLength={MAX_CHECKLIST_LABEL}
                onChange={(e) => setChecklistInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addChecklistItem();
                  }
                }}
                placeholder="Add a checklist item..."
                className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
              <Button
                size="sm"
                onClick={() => void addChecklistItem()}
                disabled={!checklistInput.trim() || savingChecklist}
              >
                <Plus className="w-4 h-4" /> Add Item
              </Button>
            </div>
          </Card>
        </section>

        {/* Application letter template */}
        <section className="mb-10">
          <h2 className="text-lg font-semibold text-gray-900 mb-1 flex items-center gap-2">
            <FileText className="w-5 h-5 text-teal-600" />
            Application letter template
          </h2>
          <p className="text-sm text-gray-500 mb-4">
            This is the default application letter shown to students. Use placeholders like{" "}
            <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">{"{companyName}"}</code>{" "}
            <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">{"{studentName}"}</code>, etc.
          </p>
          <Card className="p-5">
            <textarea
              value={letterDraft}
              maxLength={MAX_TEMPLATE_LENGTH}
              onChange={(e) => setLetterDraft(e.target.value)}
              rows={16}
              className="w-full text-sm font-serif leading-relaxed border border-gray-200 rounded-lg px-3 py-2.5 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent resize-y"
            />
            <div className="flex items-center justify-between gap-2 mt-4">
              <Button size="sm" variant="ghost" onClick={() => void handleResetTemplate()} disabled={savingLetter}>
                <RotateCcw className="w-4 h-4" /> Reset to default
              </Button>
              <Button
                size="sm"
                onClick={() => void handleSaveTemplate()}
                disabled={!letterDirty || savingLetter}
              >
                <Save className="w-4 h-4" /> {savingLetter ? "Saving..." : "Save Template"}
              </Button>
            </div>
          </Card>
        </section>

        {/* Reported profiles */}
        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Reported profiles</h2>
          {reports.length === 0 ? (
            <Card className="p-8 text-center">
              <Flag className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No open reports. Everything looks clean.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {reports.map((report) => {
                const company = companyNameById.get(report.companyId);
                return (
                  <Card key={report.id} className="p-5">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1">
                        <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
                          <Flag className="w-5 h-5 text-red-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-gray-900">
                              {company?.name ?? "Unknown company"}
                            </h3>
                            <Badge variant="red">Reported</Badge>
                          </div>
                          <p className="text-sm text-gray-600 mt-1">{report.reason}</p>
                          <p className="text-xs text-gray-400 mt-1.5">Reported on {report.createdAt}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button size="sm" variant="ghost" onClick={() => void dismissReport(report.id)}>
                          Dismiss
                        </Button>
                        {company && company.status !== "suspended" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => openAction("suspend", "company", company.id, company.name)}
                          >
                            <Ban className="w-4 h-4" /> Suspend
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* Activity logs */}
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent admin activity</h2>
          {activityLogs.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-sm text-gray-500">No activity recorded yet.</p>
            </Card>
          ) : (
            <Card className="divide-y divide-gray-100">
              {activityLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Badge variant="gray">{log.action}</Badge>
                    <span className="text-sm font-medium text-gray-700 truncate">
                      {log.targetName ?? "—"}
                    </span>
                  </div>
                  <div className="text-xs text-gray-400 shrink-0 text-right">
                    {log.adminEmail} · {log.createdAt}
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>

      {/* One confirmation modal for approve / reject / suspend / restore */}
      <AnimatedModal isOpen={pendingAction !== null} onClose={closeAction}>
        {pendingAction && (
          <div className="p-6 max-w-sm">
            <h3 className="font-semibold text-gray-900 mb-1">
              {ACTION_COPY[pendingAction.kind].title}
            </h3>
            <p className="text-sm font-medium text-gray-700 mb-1">{pendingAction.name}</p>
            <p className="text-sm text-gray-500 mb-4">{ACTION_COPY[pendingAction.kind].body}</p>

            {pendingAction.kind === "reject" && (
              <div className="mb-4">
                <Textarea
                  label="Reason for rejection"
                  name="rejectReason"
                  placeholder="e.g. Missing business registration document..."
                  rows={3}
                  maxLength={MAX_REJECTION_REASON}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={closeAction} disabled={actionPending}>
                Cancel
              </Button>
              <Button
                className={`flex-1 ${ACTION_COPY[pendingAction.kind].danger ? "bg-red-600 hover:bg-red-700" : ""}`}
                onClick={() => void runPendingAction()}
                disabled={
                  actionPending || (pendingAction.kind === "reject" && !rejectReason.trim())
                }
              >
                {actionPending ? "Working..." : ACTION_COPY[pendingAction.kind].confirm}
              </Button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </AdminLayout>
  );
}