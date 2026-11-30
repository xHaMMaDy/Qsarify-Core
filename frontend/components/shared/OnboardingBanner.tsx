"use client";

import { useState, useEffect } from "react";
import { X, FlaskConical, Brain, Crosshair } from "lucide-react";
import Link from "next/link";

const STORAGE_KEY = "qsarify-onboarding-dismissed";

const steps = [
  {
    icon: FlaskConical,
    step: "1",
    title: "Collect Data",
    description: "Fetch bioactivity data from ChEMBL for Alzheimer's drug targets",
    href: "/DataCollection",
  },
  {
    icon: Brain,
    step: "2",
    title: "Train Models",
    description: "Build and compare QSAR models with automated ML pipelines",
    href: "/ModelBench",
  },
  {
    icon: Crosshair,
    step: "3",
    title: "Predict Activity",
    description: "Test new compounds against trained models or our pre-built AD predictor",
    href: "/ADPredictModel",
  },
];

export function OnboardingBanner() {
  const [dismissed, setDismissed] = useState(true); // default hidden to avoid flash

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) setDismissed(false);
  }, []);

  if (dismissed) return null;

  const handleDismiss = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setDismissed(true);
  };

  return (
    <div className="relative mx-auto max-w-5xl rounded-xl border border-primary/20 bg-card p-6 shadow-sm">
      <button
        onClick={handleDismiss}
        className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        aria-label="Dismiss onboarding guide"
      >
        <X className="h-4 w-4" />
      </button>

      <p className="mb-4 text-sm font-medium text-foreground">
        New to QSARify? Follow these 3 steps to discover Alzheimer&#39;s drug candidates:
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        {steps.map(({ icon: Icon, step, title, description, href }) => (
          <Link
            key={step}
            href={href}
            className="group flex items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary/30 hover:bg-accent/50"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">
                Step {step}: {title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
