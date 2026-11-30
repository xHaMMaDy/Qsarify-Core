"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import {
  Home,
  FlaskConical,
  Brain,
  Crosshair,
  Target,
  LayoutDashboard,
  ArrowRight,
  BookOpen,
  Keyboard,
} from "lucide-react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { GLOSSARY } from "@/components/shared/SciTerm"

interface CommandEntry {
  id: string
  label: string
  description?: string
  icon: React.ReactNode
  shortcut?: string
  action: () => void
  keywords?: string[]
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  // Close palette on route change
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Ctrl+K / Cmd+K handler
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  const runCommand = useCallback(
    (command: () => void) => {
      setOpen(false)
      command()
    },
    []
  )

  const navigationItems: CommandEntry[] = [
    {
      id: "nav-home",
      label: "Home",
      icon: <Home className="h-4 w-4" />,
      action: () => router.push("/"),
    },
    {
      id: "nav-data-collection",
      label: "Data Collection",
      description: "Fetch bioactivity data from ChEMBL",
      icon: <FlaskConical className="h-4 w-4" />,
      action: () => router.push("/DataCollection"),
    },
    {
      id: "nav-model-bench",
      label: "Model Bench",
      description: "Train and compare ML models",
      icon: <Brain className="h-4 w-4" />,
      action: () => router.push("/ModelBench"),
    },
    {
      id: "nav-model-playground",
      label: "Model Playground",
      description: "Experiment with trained models",
      icon: <Target className="h-4 w-4" />,
      action: () => router.push("/ModelPlayground"),
    },
    {
      id: "nav-ad-predict",
      label: "AD Predict",
      description: "Alzheimer's drug activity prediction",
      icon: <Crosshair className="h-4 w-4" />,
      action: () => router.push("/ADPredictModel"),
    },
    {
      id: "nav-dashboard",
      label: "Dashboard",
      description: "Your saved models and results",
      icon: <LayoutDashboard className="h-4 w-4" />,
      action: () => router.push("/dashboard"),
    },
  ]

  const actionItems: CommandEntry[] = [
    {
      id: "action-train",
      label: "Train Models",
      description: "Start a new model training session",
      icon: <Brain className="h-4 w-4" />,
      shortcut: "⌘B",
      action: () => router.push("/ModelBench"),
      keywords: ["train", "build", "machine learning"],
    },
    {
      id: "action-predict",
      label: "New Prediction",
      description: "Run an AD activity prediction",
      icon: <Crosshair className="h-4 w-4" />,
      shortcut: "⌘P",
      action: () => router.push("/ADPredictModel"),
      keywords: ["predict", "alzheimer", "drug"],
    },
    {
      id: "action-upload",
      label: "Upload Model",
      description: "Import a pre-trained model",
      icon: <ArrowRight className="h-4 w-4" />,
      action: () => router.push("/ModelPlayground"),
      keywords: ["upload", "import", "model"],
    },
  ]

  const glossaryItems: CommandEntry[] = Object.entries(GLOSSARY).map(
    ([term, definition]) => ({
      id: `help-${term}`,
      label: term,
      description: definition,
      icon: <BookOpen className="h-4 w-4" />,
      action: () => {},
      keywords: [term.toLowerCase(), ...definition.toLowerCase().split(/\s+/).slice(0, 8)],
    })
  )

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Type a command or search…" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        <CommandGroup heading="Navigate">
          {navigationItems.map((item) => (
            <CommandItem
              key={item.id}
              value={item.label}
              onSelect={() => runCommand(item.action)}
            >
              {item.icon}
              <div className="flex flex-col">
                <span>{item.label}</span>
                {item.description && (
                  <span className="text-xs text-muted-foreground">
                    {item.description}
                  </span>
                )}
              </div>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Actions">
          {actionItems.map((item) => (
            <CommandItem
              key={item.id}
              value={`${item.label} ${item.keywords?.join(" ") ?? ""}`}
              onSelect={() => runCommand(item.action)}
            >
              {item.icon}
              <div className="flex flex-col">
                <span>{item.label}</span>
                {item.description && (
                  <span className="text-xs text-muted-foreground">
                    {item.description}
                  </span>
                )}
              </div>
              {item.shortcut && (
                <CommandShortcut>{item.shortcut}</CommandShortcut>
              )}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Help — Glossary">
          {glossaryItems.map((item) => (
            <CommandItem
              key={item.id}
              value={`${item.label} ${item.description ?? ""}`}
              onSelect={() => runCommand(item.action)}
            >
              {item.icon}
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">{item.label}</span>
                <span className="text-xs text-muted-foreground line-clamp-2">
                  {item.description}
                </span>
              </div>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>

      <div className="flex items-center justify-between border-t border-border px-3 py-2">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Keyboard className="h-3 w-3" />
            Navigate
          </span>
          <span>↵ Select</span>
          <span>esc Close</span>
        </div>
      </div>
    </CommandDialog>
  )
}
