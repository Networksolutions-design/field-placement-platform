import { useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Building2,
  ChevronDown,
  Compass,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Mail,
  User,
} from "lucide-react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Card } from "@/components/ui/Card";

// TODO: replace with an address someone actually monitors.
const SUPPORT_EMAIL = "mmaritumaini114@gmail.com";

interface FaqItem {
  id: string;
  question: string;
  answer: ReactNode;
}

interface FaqSection {
  id: string;
  title: string;
  Icon: ComponentType<{ className?: string }>;
  items: FaqItem[];
}

const linkClass = "text-teal-600 font-medium hover:underline";

const SECTIONS: FaqSection[] = [
  {
    id: "basics",
    title: "About the platform",
    Icon: Compass,
    items: [
      {
        id: "what-is",
        question: "What is this platform?",
        answer:
          "A directory that helps university students in Tanzania find verified companies offering field and industrial training. You discover companies and contact them directly. We don't assign placements, guarantee a placement, handle payments, or run messaging between students and companies.",
      },
      {
        id: "verified",
        question: "What does the verified badge mean?",
        answer:
          "An admin has reviewed the company's details before it was listed. It's a check on the listing, not a guarantee about the placement itself, so still read the requirements and confirm details with the company.",
      },
    ],
  },
  {
    id: "companies",
    title: "Finding companies",
    Icon: Building2,
    items: [
      {
        id: "which-companies",
        question: "Why am I only seeing some companies?",
        answer:
          "Explore starts with companies that accept your course and year of study. Use “Show all companies” at the top of Explore to see everyone.",
      },
      {
        id: "year-badge",
        question: "What does “Matches your year” mean?",
        answer:
          "The company has said it accepts students in your current year of study. You can still contact companies that don't match, but check their requirements first.",
      },
      {
        id: "change-studies",
        question: "How do I change my course or year?",
        answer: (
          <>
            Open{" "}
            <Link to="/student/onboarding" className={linkClass}>
              Update your studies
            </Link>
            , change the details and save. Your matches update straight away.
          </>
        ),
      },
    ],
  },
  {
    id: "applying",
    title: "Applying",
    Icon: FileText,
    items: [
      {
        id: "how-apply",
        question: "How do I apply to a company?",
        answer:
          "Open the company's page and check “Application method”. Some companies want a printed letter dropped off at their office. Others want a scanned copy sent by email or WhatsApp. The contact buttons and postal address are on the same page.",
      },
      {
        id: "applied-button",
        question: "What does “I Applied Here” do?",
        answer:
          "It records that you applied, so the company appears under “Companies I Applied To” on your profile. It doesn't send anything to the company. You still have to contact them yourself.",
      },
      {
        id: "sample-letter",
        question: "Is there a sample application letter?",
        answer:
          "Yes. On a company's page, open “View sample application letter”. It's filled in with your name, course and university. Review and edit it before sending.",
      },
      {
        id: "contact-university",
        question: "What does “Contact my university for more” do?",
        answer:
          "It opens WhatsApp to your university's industrial training coordinator. It's only available when your university has registered a coordinator number.",
      },
    ],
  },
  {
    id: "hub",
    title: "International and capacity building",
    Icon: Globe,
    items: [
      {
        id: "international",
        question: "What are international opportunities?",
        answer:
          "Scholarships, summits, fellowships and similar programmes. Each listing links to the organiser's website. Always confirm the details there, and never pay a fee to be considered for a scholarship. Bookmark a listing to save it, then use the “Saved” filter to find it again.",
      },
      {
        id: "capacity",
        question: "What is capacity building?",
        answer:
          "Online courses that can help you build skills for your placement. Courses disappear from the list automatically after their expiration date, so open one soon if you're interested.",
      },
    ],
  },
  {
    id: "account",
    title: "Your account",
    Icon: User,
    items: [
      {
        id: "no-email",
        question: "I didn't get the verification email",
        answer:
          "Check your spam or junk folder and mark the message as “Not spam”. On the “Check your email” page you can request another one. If you opened the link on a different device, come back to the app and log in.",
      },
      {
        id: "forgot-password",
        question: "I forgot my password",
        answer: (
          <>
            Self-service password reset isn't available yet. Email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
              {SUPPORT_EMAIL}
            </a>{" "}
            from your registered address and we'll help you get back in.
          </>
        ),
      },
      {
        id: "delete-account",
        question: "How do I delete my account?",
        answer: (
          <>
            Email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
              {SUPPORT_EMAIL}
            </a>{" "}
            from your registered address and we'll take care of it.
          </>
        ),
      },
      {
        id: "report",
        question: "How do I report a company?",
        answer:
          "Tap the flag icon at the top right of the company's page and tell us what's wrong. An admin reviews every report.",
      },
    ],
  },
];

function FaqRow({
  item,
  open,
  onToggle,
}: {
  item: FaqItem;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = `faq-panel-${item.id}`;
  const buttonId = `faq-button-${item.id}`;
  return (
    <div className="border-b border-gray-100 last:border-b-0">
      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-medium text-gray-900 hover:bg-gray-50 transition-colors"
        >
          <span>{item.question}</span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className="px-5 pb-4 text-sm text-gray-600 leading-relaxed"
      >
        {item.answer}
      </div>
    </div>
  );
}

export function Help() {
  // One answer open at a time keeps the page short on a phone.
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <StudentLayout>
      <div className="max-w-3xl mx-auto px-4 py-8 pb-28 sm:pb-12">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <HelpCircle className="w-6 h-6 text-teal-600" />
            Help Center
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Answers to the questions students ask most.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-8">
          {[
            { to: "/explore", label: "Companies", Icon: Building2 },
            { to: "/explore/international", label: "International", Icon: Globe },
            { to: "/explore/capacity", label: "Capacity", Icon: GraduationCap },
          ].map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-gray-100 bg-white px-2 text-xs sm:text-sm font-medium text-gray-600 shadow-sm hover:border-gray-200 hover:text-gray-800 transition-all"
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </div>

        <div className="space-y-6">
          {SECTIONS.map(({ id, title, Icon, items }) => (
            <section key={id} aria-labelledby={`section-${id}`}>
              <h2
                id={`section-${id}`}
                className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900"
              >
                <Icon className="w-4 h-4 text-teal-600" />
                {title}
              </h2>
              <Card className="overflow-hidden">
                {items.map((item) => (
                  <FaqRow
                    key={item.id}
                    item={item}
                    open={openId === item.id}
                    onToggle={() => setOpenId((cur) => (cur === item.id ? null : item.id))}
                  />
                ))}
              </Card>
            </section>
          ))}
        </div>

        <Card className="mt-8 p-5 flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-teal-50 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-teal-600" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Still need help?</h2>
            <p className="text-sm text-gray-600 mt-1">
              Email{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
                {SUPPORT_EMAIL}
              </a>{" "}
              from your registered address and tell us what you were trying to do.
            </p>
          </div>
        </Card>
      </div>
    </StudentLayout>
  );
}