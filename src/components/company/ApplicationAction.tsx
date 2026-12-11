import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Send,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { ApplyPlan } from "@/utils/applyLinks";

type CopyKey = "email" | "address";

interface ApplicationActionProps {
  plan: ApplyPlan;
  availableSlots: number;
  // Already-formatted mismatch message, or null when the student's year matches.
  yearNotice: string | null;
  hasApplied: boolean;
  busy: boolean;
  onMarkApplied: () => void | Promise<void>;
  onToast: (message: string, type?: "success" | "error" | "info") => void;
}

const focusRing =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2";
const primaryBtn = `inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 ${focusRing}`;
const outlineBtn = `inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-teal-600 bg-white px-4 text-sm font-semibold text-teal-700 transition-colors hover:bg-teal-50 ${focusRing}`;
const iconBtn = `inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-teal-600 bg-white text-teal-700 transition-colors hover:bg-teal-50 ${focusRing}`;
const quietLink = `inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-teal-600 hover:underline ${focusRing}`;

function badgeFor(plan: ApplyPlan): { label: string; variant: "teal" | "blue" | "gray" } {
  if (plan.kind === "office") return { label: "In person", variant: "blue" };
  if (plan.kind === "remote") {
    return { label: plan.generic ? "Contact" : "Email or WhatsApp", variant: "teal" };
  }
  return { label: "Details missing", variant: "gray" };
}

function instructionFor(plan: ApplyPlan): string {
  if (plan.kind === "office") {
    return "Hand in a printed copy of your application letter at the company's office. Bring your CV and a copy of your student ID too.";
  }
  if (plan.kind === "remote") {
    return plan.generic
      ? "Contact the company to ask how to apply."
      : "This company accepts applications by email or WhatsApp. Attach your scanned application letter, CV and student ID before you send.";
  }
  return "";
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

function NewTabHint() {
  return <span className="sr-only"> (opens in a new tab)</span>;
}

export function ApplicationAction({
  plan,
  availableSlots,
  yearNotice,
  hasApplied,
  busy,
  onMarkApplied,
  onToast,
}: ApplicationActionProps) {
  const reduceMotion = useReducedMotion();
  // "opened" means the student tapped a channel or copied something. It
  // reveals the prominent "Mark as applied" row. It never records anything.
  const [opened, setOpened] = useState(false);
  const [copiedKey, setCopiedKey] = useState<CopyKey | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  function markOpened() {
    setOpened(true);
  }

  async function copyToClipboard(text: string, key: CopyKey, label: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      console.error("ApplicationAction: clipboard write failed —", err);
      onToast("Couldn't copy. Please copy it manually.", "error");
      return;
    }
    setOpened(true);
    setCopiedKey(key);
    setAnnouncement(`${label} copied`);
    onToast(`${label} copied`, "success");
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
  }

  function renderBody(): ReactNode {
    const quiet = hasApplied;

    if (plan.kind === "remote") {
      const { email, mailtoUrl, whatsappUrl, generic } = plan;
      const hasBoth = Boolean(mailtoUrl && whatsappUrl);

      if (quiet) {
        return (
          <div className="mt-3 flex flex-wrap gap-x-4">
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp again
                <NewTabHint />
              </a>
            )}
            {mailtoUrl && (
              <a href={mailtoUrl} className={quietLink}>
                <Mail className="h-4 w-4" aria-hidden="true" /> Email again
              </a>
            )}
          </div>
        );
      }

      return (
        <div className={`mt-4 grid gap-3 ${hasBoth ? "sm:grid-cols-2" : ""}`}>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={markOpened}
              className={`${primaryBtn} w-full`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {generic ? "Message on WhatsApp" : "Apply via WhatsApp"}
              <NewTabHint />
            </a>
          )}
          {mailtoUrl && (
            <div className="flex gap-2">
              <a
                href={mailtoUrl}
                onClick={markOpened}
                className={`${hasBoth ? outlineBtn : primaryBtn} flex-1`}
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {generic ? "Send an email" : "Apply by email"}
              </a>
              {email && (
                <button
                  type="button"
                  onClick={() => void copyToClipboard(email, "email", "Email address")}
                  aria-label="Copy email address"
                  title="Copy email address"
                  className={iconBtn}
                >
                  {copiedKey === "email" ? (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      );
    }

    if (plan.kind === "office") {
      const { addressText, directionsUrl, telHref } = plan;

      if (quiet) {
        return (
          <div className="mt-3 flex flex-wrap gap-x-4">
            <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
              <Navigation className="h-4 w-4" aria-hidden="true" /> Directions again
              <NewTabHint />
            </a>
            {telHref && (
              <a href={telHref} className={quietLink}>
                <Phone className="h-4 w-4" aria-hidden="true" /> Call
              </a>
            )}
          </div>
        );
      }

      return (
        <>
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-gray-200 bg-white px-4 py-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Office address
              </p>
              <p className="mt-0.5 break-words text-sm font-medium text-gray-900">{addressText}</p>
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={markOpened}
              className={`${primaryBtn} w-full`}
            >
              <Navigation className="h-4 w-4" aria-hidden="true" /> Get directions
              <NewTabHint />
            </a>
            <button
              type="button"
              onClick={() => void copyToClipboard(addressText, "address", "Address")}
              className={`${outlineBtn} w-full`}
            >
              {copiedKey === "address" ? (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy address
                </>
              )}
            </button>
          </div>
          {telHref && (
            <a href={telHref} onClick={markOpened} className={`${quietLink} mt-2`}>
              <Phone className="h-4 w-4" aria-hidden="true" /> Call ahead to confirm office hours
            </a>
          )}
        </>
      );
    }

    // plan.kind === "unavailable"
    const { method, fallback } = plan;
    return (
      <div className="mt-4">
        <Notice>
          {method === "office"
            ? "This company hasn't shared a usable office address yet."
            : "This company hasn't shared an email or WhatsApp number yet."}
        </Notice>
        <div className="mt-2 flex flex-col items-start">
          {fallback.websiteUrl && (
            <a href={fallback.websiteUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
              <Globe className="h-4 w-4" aria-hidden="true" /> Visit their website
              <NewTabHint />
            </a>
          )}
          {fallback.telHref && (
            <a href={fallback.telHref} className={quietLink}>
              <Phone className="h-4 w-4" aria-hidden="true" /> Call the company
            </a>
          )}
        </div>
        <p className="mt-1 text-xs text-gray-500">
          Think this listing is wrong or incomplete? Tap the flag at the top of the page to tell us.
        </p>
      </div>
    );
  }

  const badge = badgeFor(plan);

  return (
    <section aria-labelledby="apply-heading" className="mt-5">
      <Card className="border-teal-100 bg-gradient-to-br from-teal-50 to-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-100 text-teal-700"
              aria-hidden="true"
            >
              <Send className="h-4 w-4" />
            </span>
            <h2 id="apply-heading" className="text-base font-semibold text-gray-900">
              How to apply
            </h2>
          </div>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>

        {hasApplied ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-green-800">
                You've marked this application as sent.
              </p>
              <p className="text-sm text-green-700">Need to follow up? Contact them again below.</p>
            </div>
          </div>
        ) : (
          <>
            {plan.kind !== "unavailable" && (
              <p className="mt-3 text-sm text-gray-600">{instructionFor(plan)}</p>
            )}
            {(yearNotice || availableSlots === 0) && (
              <div className="mt-3 space-y-2">
                {yearNotice && <Notice>{yearNotice}</Notice>}
                {availableSlots === 0 && (
                  <Notice>No positions are listed right now. You can still send an enquiry.</Notice>
                )}
              </div>
            )}
          </>
        )}

        {renderBody()}

        {!hasApplied && (
          <div aria-live="polite">
            {opened ? (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="mt-4 flex flex-col gap-3 rounded-xl border border-teal-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm text-gray-700">
                  Sent your application? Mark it so it shows on your profile.
                </p>
                <button
                  type="button"
                  onClick={() => void onMarkApplied()}
                  disabled={busy}
                  className={`inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:opacity-60 ${focusRing}`}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {busy ? "Saving…" : "Mark as applied"}
                </button>
              </motion.div>
            ) : (
              <button
                type="button"
                onClick={() => void onMarkApplied()}
                disabled={busy}
                className={`mt-3 min-h-[44px] rounded-lg text-left text-sm font-medium text-teal-700 hover:underline disabled:opacity-60 ${focusRing}`}
              >
                Already sent your application? Mark it as applied
              </button>
            )}
          </div>
        )}

        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </Card>
    </section>
  );
}