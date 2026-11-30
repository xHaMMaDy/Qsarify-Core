import type { Metadata } from "next"
import Link from "next/link"
import { Cookie, ArrowLeft } from "lucide-react"

export const metadata: Metadata = {
  title: "Cookie Policy | QSARify",
  description:
    "QSARify Cookie Policy — how we use cookies and similar technologies on our QSAR drug discovery platform.",
}

const sections = [
  {
    title: "1. What Are Cookies",
    content: [
      {
        text: "Cookies are small text files stored on your device when you visit a website. They help the site remember your preferences, maintain your session, and understand how you use the service. QSARify uses cookies and similar technologies (such as local storage) to provide a secure, functional experience.",
      },
    ],
  },
  {
    title: "2. Cookies We Use",
    content: [
      {
        subtitle: "Essential Cookies",
        text: "These are strictly necessary for the Platform to function. They cannot be disabled.",
        list: [
          "Authentication session cookies — Maintain your login state securely via Supabase Auth",
          "CSRF protection tokens — Prevent cross-site request forgery attacks",
          "Flask session cookies — Maintain backend session continuity for ML operations",
          "Cookie consent preference — Remember your cookie consent choice",
        ],
      },
      {
        subtitle: "Functional Cookies",
        text: "These enhance your experience by remembering your preferences.",
        list: [
          "Theme preference — Remember your dark/light mode selection",
          "UI state — Preserve sidebar positions, table sort orders, and selected filters",
          "Recent selections — Remember your last used protein target, model type, or dataset",
        ],
      },
      {
        subtitle: "Analytics Cookies",
        text: "These help us understand how the Platform is used so we can improve it.",
        list: [
          "Page view tracking — Which features and pages are most used",
          "Feature usage — How researchers interact with modeling workflows",
          "Performance metrics — Page load times and error rates",
        ],
      },
    ],
  },
  {
    title: "3. Local Storage",
    content: [
      {
        text: "In addition to cookies, QSARify uses browser local storage for:",
        list: [
          "Supabase authentication tokens — Secure session persistence",
          "Temporary form data — Prevent data loss during long workflows",
          "Cached API responses — Reduce redundant network requests for ChEMBL data",
        ],
      },
      {
        text: "Local storage data remains on your device until explicitly cleared via browser settings or account sign-out.",
      },
    ],
  },
  {
    title: "4. Third-Party Cookies",
    content: [
      {
        text: "If you sign in via Google or GitHub OAuth, those providers may set their own cookies during the authentication flow. These are governed by their respective privacy policies:",
        list: [
          "Google Privacy Policy — policies.google.com/privacy",
          "GitHub Privacy Statement — docs.github.com/en/site-policy/privacy-policies",
        ],
      },
      {
        text: "QSARify does not use any third-party advertising or marketing cookies.",
      },
    ],
  },
  {
    title: "5. Managing Cookies",
    content: [
      {
        text: "You can control cookies through several methods:",
        list: [
          "Browser settings — Most browsers allow you to block or delete cookies. See your browser's help documentation for instructions",
          "Sign out — Signing out of QSARify clears authentication cookies and local storage tokens",
          "Clear site data — Use your browser's developer tools or settings to clear all QSARify data",
        ],
      },
      {
        text: "Note: Disabling essential cookies will prevent you from logging in and using core Platform features. Functional and analytics cookies can be disabled without affecting core functionality, but your experience may be less personalized.",
      },
    ],
  },
  {
    title: "6. Data Retention",
    content: [
      {
        text: "Cookie and local storage retention periods vary by type:",
        list: [
          "Session cookies — Expire when you close your browser or after inactivity timeout",
          "Authentication tokens — Valid for the duration set by Supabase (typically 1 hour, auto-refreshed)",
          "Preference cookies — Persist for up to 1 year",
          "Analytics data — Aggregated and anonymized within 90 days",
        ],
      },
    ],
  },
  {
    title: "7. Updates to This Policy",
    content: [
      {
        text: "We may update this Cookie Policy as we add new features or change our technology stack. Changes will be reflected on this page with an updated date. Material changes will be communicated via the Platform.",
      },
    ],
  },
  {
    title: "8. Contact Us",
    content: [
      {
        text: "If you have questions about our use of cookies, contact us at:",
        list: [
          "Email: privacy@qsarify.com",
          "Website: https://qsarify.com",
        ],
      },
    ],
  },
]

export default function CookiePolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-12 md:py-20">
      {/* Back link */}
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-stone-500 hover:text-white transition-colors mb-10 group"
      >
        <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
        Back to Home
      </Link>

      {/* Header */}
      <div className="mb-14">
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-rose-500/10 border border-rose-500/20 mb-6">
          <Cookie className="w-4 h-4 text-rose-400" />
          <span className="text-sm font-medium text-rose-300">Cookie Policy</span>
        </div>
        <h1 className="font-[family-name:var(--font-heading)] text-4xl md:text-5xl font-bold text-white mb-4">
          Cookie Policy
        </h1>
        <p className="text-stone-400 text-lg leading-relaxed max-w-2xl">
          This policy explains how QSARify uses cookies and similar technologies to
          provide a secure, personalized experience on our platform.
        </p>
        <p className="text-sm text-stone-600 mt-4">
          Last updated: April 11, 2026
        </p>
      </div>

      {/* Content */}
      <div className="space-y-10">
        {sections.map((section) => (
          <section
            key={section.title}
            className="rounded-2xl bg-stone-900/30 border border-stone-800/40 p-6 md:p-8"
          >
            <h2 className="font-[family-name:var(--font-heading)] text-xl md:text-2xl font-bold text-white mb-5">
              {section.title}
            </h2>
            <div className="space-y-5">
              {section.content.map((block, i) => (
                <div key={i}>
                  {"subtitle" in block && block.subtitle && (
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-rose-400 mb-2">
                      {block.subtitle}
                    </h3>
                  )}
                  {"text" in block && block.text && (
                    <p className="text-stone-400 leading-relaxed">{block.text}</p>
                  )}
                  {"list" in block && block.list && (
                    <ul className="mt-3 space-y-2">
                      {block.list.map((item, j) => (
                        <li key={j} className="flex items-start gap-3 text-stone-400">
                          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-rose-500/60 shrink-0" />
                          <span className="leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Related links */}
      <div className="mt-14 pt-8 border-t border-stone-800/40 flex flex-wrap gap-6">
        <Link
          href="/privacy-policy"
          className="text-sm text-stone-500 hover:text-rose-400 transition-colors"
        >
          Privacy Policy →
        </Link>
        <Link
          href="/terms-of-service"
          className="text-sm text-stone-500 hover:text-rose-400 transition-colors"
        >
          Terms of Service →
        </Link>
      </div>
    </div>
  )
}
