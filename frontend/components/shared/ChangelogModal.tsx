"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { X } from "lucide-react"

interface ChangelogModalProps {
  isOpen: boolean
  onClose: () => void
}

type ChangelogNode =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] }
  | { type: "code"; text: string }
  | { type: "loading" }
  | { type: "error"; text: string }

function formatInlineText(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const regex = /\*(.*?)\*|_(.*?)_|~(.*?)~/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    if (match[1] !== undefined) {
      parts.push(<strong key={match.index}>{match[1]}</strong>)
    } else if (match[2] !== undefined) {
      parts.push(<em key={match.index}>{match[2]}</em>)
    } else if (match[3] !== undefined) {
      parts.push(<s key={match.index}>{match[3]}</s>)
    }
    lastIndex = regex.lastIndex
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }

  return parts.length > 0 ? parts : [text]
}

function parseChangelogText(text: string): ChangelogNode[] {
  const lines = text.split("\n")
  const nodes: ChangelogNode[] = []
  let currentList: string[] = []
  let inCodeBlock = false
  let codeBlockContent = ""

  const flushList = () => {
    if (currentList.length > 0) {
      nodes.push({ type: "list", items: [...currentList] })
      currentList = []
    }
  }

  for (const line of lines) {
    if (line.trim() === "```") {
      if (inCodeBlock) {
        nodes.push({ type: "code", text: codeBlockContent.trim() })
        codeBlockContent = ""
      }
      inCodeBlock = !inCodeBlock
      continue
    }

    if (inCodeBlock) {
      codeBlockContent += line + "\n"
      continue
    }

    if (!line.trim().startsWith("- ")) {
      flushList()
    }

    if (line.startsWith("### ")) {
      nodes.push({ type: "heading", text: line.substring(4) })
    } else if (line.trim().startsWith("- ")) {
      currentList.push(line.substring(2))
    } else if (line.trim() !== "") {
      nodes.push({ type: "paragraph", text: line })
    }
  }

  flushList()
  return nodes
}

function ChangelogContent({ nodes }: { nodes: ChangelogNode[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case "heading":
            return (
              <h3
                key={i}
                className="font-heading text-lg font-bold text-foreground mt-6 mb-3 pb-2 border-b border-border"
              >
                {node.text}
              </h3>
            )
          case "paragraph":
            return (
              <p key={i} className="text-foreground/80">
                {formatInlineText(node.text)}
              </p>
            )
          case "list":
            return (
              <ul key={i} className="list-disc pl-6 space-y-1">
                {node.items.map((item, j) => (
                  <li key={j} className="text-foreground/80">
                    {formatInlineText(item)}
                  </li>
                ))}
              </ul>
            )
          case "code":
            return (
              <pre
                key={i}
                className="bg-muted border border-border rounded-lg p-4 overflow-x-auto whitespace-pre-wrap break-words"
              >
                <code>{node.text}</code>
              </pre>
            )
          case "loading":
            return (
              <p key={i} className="text-center text-muted-foreground">
                Loading...
              </p>
            )
          case "error":
            return (
              <p key={i} className="text-destructive">
                {node.text}
              </p>
            )
          default:
            return null
        }
      })}
    </>
  )
}

export default function ChangelogModal({ isOpen, onClose }: ChangelogModalProps) {
  const [changelogNodes, setChangelogNodes] = useState<ChangelogNode[]>([])
  const [cachedNodes, setCachedNodes] = useState<ChangelogNode[] | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<Element | null>(null)

  const handleClose = useCallback(() => {
    onClose()
  }, [onClose])

  // Focus management
  useEffect(() => {
    if (isOpen) {
      triggerRef.current = document.activeElement
      // Delay to allow render
      requestAnimationFrame(() => {
        closeButtonRef.current?.focus()
      })
    } else if (triggerRef.current instanceof HTMLElement) {
      triggerRef.current.focus()
      triggerRef.current = null
    }
  }, [isOpen])

  // ESC key handler
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose()
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, handleClose])

  // Load changelog when modal opens
  useEffect(() => {
    if (!isOpen) return

    if (cachedNodes) {
      setChangelogNodes(cachedNodes)
      return
    }

    const loadChangelog = async () => {
    const changelogUrl = "/changelog.txt"
      setChangelogNodes([{ type: "loading" }])

      try {
        const response = await fetch(changelogUrl)
        if (!response.ok) {
          throw new Error(`Network response was not ok. Status: ${response.status}`)
        }
        const text = await response.text()
        const parsed = parseChangelogText(text)
        setCachedNodes(parsed)
        setChangelogNodes(parsed)
      } catch (error) {
        console.error("Failed to fetch changelog:", error)
        setChangelogNodes([
          {
            type: "error",
            text: "Could not load changelog from GitHub. Please ensure the file exists and the URL is correct.",
          },
        ])
      }
    }

    loadChangelog()
  }, [isOpen, cachedNodes])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
      onKeyDown={(e) => {
        // Focus trap: cycle focus within the modal
        if (e.key === "Tab") {
          const modal = e.currentTarget.querySelector('[role="document"]') as HTMLElement | null
          if (!modal) return
          const focusable = modal.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          )
          if (focusable.length === 0) return
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (e.shiftKey) {
            if (document.activeElement === first) {
              e.preventDefault()
              last.focus()
            }
          } else {
            if (document.activeElement === last) {
              e.preventDefault()
              first.focus()
            }
          }
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="changelog-modal-title"
    >
      <div role="document" className="glassmorphic-card w-full max-w-2xl max-h-[80vh] flex flex-col animate-fade-in-scale">
        <div className="flex justify-between items-center p-4 border-b border-border flex-shrink-0">
          <h2 id="changelog-modal-title" className="text-2xl font-bold font-heading text-foreground">Changelog</h2>
          <button
            ref={closeButtonRef}
            onClick={handleClose}
            className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors"
            aria-label="Close changelog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-4" id="changelog-content">
          <ChangelogContent nodes={changelogNodes} />
        </div>
      </div>
    </div>
  )
}
