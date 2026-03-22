import { useCallback, useEffect, useState } from 'react'
import { marked } from 'marked'

interface AuditReportProps {
  sessionId: string | null
  onNewCycle: () => void
  onComplete: () => void
  visible: boolean
}

const SEVERITY_CLASSES: Record<string, string> = {
  CRITICAL: 'bg-red-600 text-white',
  HIGH: 'bg-orange-500 text-white',
  MEDIUM: 'bg-yellow-400 text-black',
  LOW: 'bg-blue-400 text-white',
  INFO: 'bg-gray-500 text-white',
  INFORMATIONAL: 'bg-gray-500 text-white',
}

function addSeverityBadges(html: string): string {
  for (const [severity, classes] of Object.entries(SEVERITY_CLASSES)) {
    const pattern = new RegExp(`\\b(${severity})\\b`, 'g')
    html = html.replace(
      pattern,
      `<span class="inline-block px-1.5 py-0.5 text-[10px] font-bold rounded ${classes}">${severity}</span>`
    )
  }
  return html
}

export default function AuditReport({ sessionId, onNewCycle, onComplete, visible }: AuditReportProps) {
  const [html, setHtml] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)

  const fetchReport = useCallback(async () => {
    if (!sessionId) return
    setLoading(true)
    setNotFound(false)
    try {
      const res = await fetch(`/sessions/${sessionId}/report`)
      if (res.status === 404) {
        setNotFound(true)
        setHtml('')
        return
      }
      const md = await res.text()
      const rendered = await marked.parse(md)
      setHtml(addSeverityBadges(rendered))
    } catch {
      setNotFound(true)
    } finally {
      setLoading(false)
    }
  }, [sessionId])

  useEffect(() => {
    if (visible && sessionId) {
      fetchReport()
    }
  }, [visible, sessionId, fetchReport])

  if (!visible) return null

  return (
    <div className="flex flex-col h-full border border-gray-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-900 border-b border-gray-800">
        <span className="text-xs font-bold tracking-wider text-gray-300 uppercase">
          Audit Report
        </span>
        <button
          onClick={fetchReport}
          className="text-[10px] text-gray-500 hover:text-gray-300 font-mono"
        >
          REFRESH
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading && (
          <div className="text-gray-500 text-sm">Loading report...</div>
        )}
        {notFound && !loading && (
          <div className="text-gray-600 text-sm">No report available yet.</div>
        )}
        {html && !loading && (
          <div
            className="prose prose-invert prose-sm max-w-none
              prose-headings:text-gray-200 prose-p:text-gray-400
              prose-td:text-gray-400 prose-th:text-gray-300
              prose-code:text-amber-300 prose-pre:bg-gray-900"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </div>

      {/* Action buttons */}
      {html && !loading && (
        <div className="flex gap-2 p-3 border-t border-gray-800 bg-gray-900">
          <button
            onClick={onComplete}
            className="flex-1 px-3 py-2 text-sm rounded bg-green-600 hover:bg-green-500 text-white font-medium transition-colors"
          >
            Accept
          </button>
          <button
            onClick={onNewCycle}
            className="flex-1 px-3 py-2 text-sm rounded bg-amber-600 hover:bg-amber-500 text-white font-medium transition-colors"
          >
            New Cycle
          </button>
        </div>
      )}
    </div>
  )
}
