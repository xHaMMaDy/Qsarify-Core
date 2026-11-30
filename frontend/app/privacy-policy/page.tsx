import type { Metadata } from "next"
import Link from "next/link"
import { Shield, ArrowLeft } from "lucide-react"

export const metadata: Metadata = {
  title: "Privacy Policy | QSARify",
  description:
    "QSARify Privacy Policy — how we collect, use, and protect your data on our QSAR drug discovery platform.",
}

const sections = [
  {
    title: "1. Information We Collect",
    content: [
      {
        subtitle: "Account Information",
        text: "When you create an account, we collect your name, email address, professional title, and authentication credentials. If you sign in via Google or GitHub, we receive your public profile information from those providers.",
      },
      {
        subtitle: "Usage Data",
        text: "We automatically collect information about how you interact with the platform, including pages visited, features used, models trained, predictions made, and timestamps of activity.",
      },
      {
        subtitle: "Molecular & Research Data",
        text: "Data you upload or generate on QSARify — including SMILES strings, molecular descriptors, ChEMBL query results, trained model parameters, and prediction outputs — is stored to enable platform functionality.",
      },
    ],
  },
  {
    title: "2. How We Use Your Information",
    content: [
      {
        text: "We use collected information to:",
        list: [
          "Provide and maintain the QSARify platform and its QSAR modeling services",
          "Authenticate your identity and manage your account",
          "Process molecular data, train models, and generate bioactivity predictions",
          "Improve platform performance, stability, and user experience",
          "Send essential service communications (account verification, security alerts)",
          "Comply with legal obligations",
        ],
      },
    ],
  },
  {
    title: "3. Data Storage & Security",
    content: [
      {
        text: "Your account data is stored securely using Supabase (PostgreSQL) with Row Level Security (RLS) policies ensuring users can only access their own data. Molecular datasets and model files are stored on secured servers. All data transmission uses TLS encryption. We implement industry-standard security practices including parameterized queries, input validation, and secure session management.",
      },
    ],
  },
  {
    title: "4. Third-Party Services",
    content: [
      {
        text: "QSARify integrates with the following third-party services:",
        list: [
          "Supabase — Authentication and database hosting",
          "ChEMBL API (EMBL-EBI) — Public bioactivity data retrieval",
          "Google OAuth / GitHub OAuth — Optional social sign-in",
          "RDKit — Molecular descriptor computation (processed server-side)",
        ],
      },
      {
        text: "We do not sell, rent, or share your personal data with third parties for marketing purposes. Data shared with third-party services is limited to what is necessary for platform functionality.",
      },
    ],
  },
  {
    title: "5. Data Retention",
    content: [
      {
        text: "We retain your account data for as long as your account is active. Research data (datasets, models, predictions) is retained until you delete it or close your account. When an account-deletion request is scheduled, associated application data is retained for 180 days for recovery and operational compliance, then permanently purged. Anonymized, aggregated usage statistics may be retained indefinitely to improve the platform.",
      },
    ],
  },
  {
    title: "6. Your Rights",
    content: [
      {
        text: "Depending on your jurisdiction, you may have the right to:",
        list: [
          "Access the personal data we hold about you",
          "Request correction of inaccurate data",
          "Request deletion of your data",
          "Export your data in a portable format",
          "Object to or restrict certain processing",
          "Withdraw consent where processing is consent-based",
        ],
      },
      {
        text: 'To exercise these rights, contact us at the email listed below. We will respond within 30 days.',
      },
    ],
  },
  {
    title: "7. Children's Privacy",
    content: [
      {
        text: "QSARify is designed for academic researchers and bioinformaticians. We do not knowingly collect data from individuals under 16. If we become aware of such data, we will delete it promptly.",
      },
    ],
  },
  {
    title: "8. Changes to This Policy",
    content: [
      {
        text: "We may update this Privacy Policy periodically. Material changes will be communicated via email or a prominent notice on the platform. Continued use after changes constitutes acceptance of the revised policy.",
      },
    ],
  },
  {
    title: "9. Contact Us",
    content: [
      {
        text: "If you have questions about this Privacy Policy or your data, contact us at:",
        list: [
          "Email: privacy@qsarify.com",
          "Website: https://qsarify.com",
        ],
      },
    ],
  },
]

export default function PrivacyPolicyPage() {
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
          <Shield className="w-4 h-4 text-rose-400" />
          <span className="text-sm font-medium text-rose-300">Privacy Policy</span>
        </div>
        <h1 className="font-[family-name:var(--font-heading)] text-4xl md:text-5xl font-bold text-white mb-4">
          Privacy Policy
        </h1>
        <p className="text-stone-400 text-lg leading-relaxed max-w-2xl">
          Your privacy matters to us. This policy explains how QSARify collects, uses, and
          protects your information when you use our QSAR drug discovery platform.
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
          href="/terms-of-service"
          className="text-sm text-stone-500 hover:text-rose-400 transition-colors"
        >
          Terms of Service →
        </Link>
        <Link
          href="/cookie-policy"
          className="text-sm text-stone-500 hover:text-rose-400 transition-colors"
        >
          Cookie Policy →
        </Link>
      </div>
    </div>
  )
}
