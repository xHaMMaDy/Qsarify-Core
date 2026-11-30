import type { Metadata } from "next"
import Link from "next/link"
import { ScrollText, ArrowLeft } from "lucide-react"

export const metadata: Metadata = {
  title: "Terms of Service | QSARify",
  description:
    "QSARify Terms of Service — rules and guidelines for using our QSAR drug discovery platform.",
}

const sections = [
  {
    title: "1. Acceptance of Terms",
    content: [
      {
        text: 'By creating an account or using QSARify ("the Platform"), you agree to be bound by these Terms of Service. If you do not agree, do not use the Platform. These terms apply to all users, including researchers, administrators, and visitors.',
      },
    ],
  },
  {
    title: "2. Description of Service",
    content: [
      {
        text: "QSARify is a graphical Quantitative Structure-Activity Relationship (QSAR) modeling platform designed for Alzheimer's disease drug-discovery research. The Platform provides:",
        list: [
          "Automated bioactivity data collection from the ChEMBL database",
          "Molecular descriptor computation and feature engineering",
          "Machine learning model training and benchmarking",
          "Interactive screening predictions from SMILES input",
          "Model management and export capabilities",
        ],
      },
    ],
  },
  {
    title: "3. Account Responsibilities",
    content: [
      {
        text: "You are responsible for:",
        list: [
          "Providing accurate registration information (name, email, professional title)",
          "Maintaining the security of your account credentials",
          "All activity that occurs under your account",
          "Notifying us immediately of any unauthorized access",
        ],
      },
      {
        text: "We reserve the right to suspend or terminate accounts that violate these terms or engage in unauthorized activity.",
      },
    ],
  },
  {
    title: "4. Acceptable Use",
    content: [
      {
        subtitle: "You may",
        list: [
          "Use the Platform for legitimate academic and scientific research purposes",
          "Upload, analyze, and download molecular datasets for QSAR modeling",
          "Train, evaluate, and deploy prediction models",
          "Share public models with other platform users",
        ],
      },
      {
        subtitle: "You may not",
        list: [
          "Attempt to reverse-engineer, exploit, or compromise Platform security",
          "Use automated scripts or bots to scrape or overload the service",
          "Upload malicious content, malware, or intentionally corrupted data",
          "Misrepresent your identity or institutional affiliation",
          "Use the Platform for any unlawful purpose or to violate any applicable regulations",
          "Redistribute the Platform or its source code without authorization",
        ],
      },
    ],
  },
  {
    title: "5. Intellectual Property",
    content: [
      {
        subtitle: "Your Data",
        text: "You retain all rights to the molecular data you upload, the models you train, and the predictions you generate. QSARify does not claim ownership of your research outputs.",
      },
      {
        subtitle: "Platform IP",
        text: "The QSARify platform, including its codebase, design, algorithms, and documentation, is the intellectual property of QSARify and its contributors. The underlying ML pipeline and interface are protected by applicable copyright laws.",
      },
      {
        subtitle: "Third-Party Data",
        text: "Bioactivity data sourced from ChEMBL is subject to the EMBL-EBI Terms of Use. You are responsible for ensuring your use of public datasets complies with their respective licenses.",
      },
    ],
  },
  {
    title: "6. Research Disclaimer",
    content: [
      {
        text: "QSARify is a research tool, not a clinical decision-making system. Important considerations:",
        list: [
          "Predictions are computational estimates and must be validated experimentally",
          "Model performance metrics reflect training data quality and do not guarantee real-world accuracy",
          "The Platform is not intended for clinical diagnosis, patient treatment, or regulatory submissions",
          "Users are solely responsible for interpreting and applying results in their research context",
        ],
      },
    ],
  },
  {
    title: "7. Service Availability",
    content: [
      {
        text: 'The Platform is provided "as is" and "as available." We strive for high availability but do not guarantee uninterrupted service. We may modify, suspend, or discontinue features with reasonable notice. Scheduled maintenance windows will be communicated in advance when possible.',
      },
    ],
  },
  {
    title: "8. Limitation of Liability",
    content: [
      {
        text: "To the maximum extent permitted by applicable law, QSARify and its contributors shall not be liable for:",
        list: [
          "Loss of data, research results, or trained models due to system failures",
          "Inaccurate predictions or model outputs",
          "Decisions made based on Platform outputs",
          "Any indirect, incidental, or consequential damages arising from Platform use",
        ],
      },
    ],
  },
  {
    title: "9. Modifications to Terms",
    content: [
      {
        text: "We may revise these Terms of Service at any time. Material changes will be communicated via email or a prominent in-app notice at least 14 days before taking effect. Continued use after changes become effective constitutes acceptance.",
      },
    ],
  },
  {
    title: "10. Governing Law",
    content: [
      {
        text: "These terms are governed by applicable laws in the jurisdiction where QSARify operates. Any disputes will be resolved through good-faith negotiation before pursuing formal legal proceedings.",
      },
    ],
  },
  {
    title: "11. Contact",
    content: [
      {
        text: "For questions about these Terms of Service, contact us at:",
        list: [
          "Email: legal@qsarify.com",
          "Website: https://qsarify.com",
        ],
      },
    ],
  },
]

export default function TermsOfServicePage() {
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
          <ScrollText className="w-4 h-4 text-rose-400" />
          <span className="text-sm font-medium text-rose-300">Terms of Service</span>
        </div>
        <h1 className="font-[family-name:var(--font-heading)] text-4xl md:text-5xl font-bold text-white mb-4">
          Terms of Service
        </h1>
        <p className="text-stone-400 text-lg leading-relaxed max-w-2xl">
          Please read these terms carefully before using QSARify. By accessing the platform,
          you agree to be bound by these terms and conditions.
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
          href="/cookie-policy"
          className="text-sm text-stone-500 hover:text-rose-400 transition-colors"
        >
          Cookie Policy →
        </Link>
      </div>
    </div>
  )
}
