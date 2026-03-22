import { useCallback, useEffect, useState } from 'react'

interface SessionSummary {
  session_id: string
  stage: string
  cycle: number
  started_at: string
  name?: string
  prompt?: string
}

interface SessionSidebarProps {
  activeSessionId: string | null
  onSelectSession: (id: string) => void
  onDeleteSession: (id: string) => void
}

const STAGE_BADGE: Record<string, string> = {
  complete: 'bg-green-500/20 text-green-400',
  error: 'bg-red-500/20 text-red-400',
  user_review: 'bg-amber-500/20 text-amber-400',
}

export default function SessionSidebar({ activeSessionId, onSelectSession, onDeleteSession }: SessionSidebarProps) {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [collapsed, setCollapsed] = useState(false)

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch('/sessions')
      if (res.ok) {
        setSessions(await res.json())
      }
    } catch {
      // Ignore fetch errors
    }
  }, [])

  useEffect(() => {
    fetchSessions()
    const interval = setInterval(fetchSessions, 10000)
    return () => clearInterval(interval)
  }, [fetchSessions])

  if (collapsed) {
    return (
      <div className="w-10 border-r border-gray-800 flex flex-col items-center pt-3">
        <button
          onClick={() => setCollapsed(false)}
          className="text-gray-500 hover:text-gray-300 text-xs"
          title="Expand sidebar"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    )
  }

  return (
    <div className="w-56 border-r border-gray-800 flex flex-col bg-gray-950">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-gray-800">
        <span className="text-xs font-bold tracking-wider text-gray-400 uppercase">Sessions</span>
        <button
          onClick={() => setCollapsed(true)}
          className="text-gray-600 hover:text-gray-300"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto">
        {sessions.length === 0 && (
          <div className="text-gray-600 text-xs p-3">No sessions yet</div>
        )}
        {sessions.map(s => {
          const isActive = s.session_id === activeSessionId
          const badgeClass = STAGE_BADGE[s.stage] || 'bg-blue-500/20 text-blue-400'
          return (
            <div
              key={s.session_id}
              className={`relative group w-full text-left px-3 py-2.5 border-b border-gray-900 transition-colors cursor-pointer ${
                isActive ? 'bg-gray-800/50' : 'hover:bg-gray-900'
              }`}
              onClick={() => onSelectSession(s.session_id)}
            >
              <button
                onClick={(e) => { e.stopPropagation(); onDeleteSession(s.session_id) }}
                className="absolute top-1.5 right-1.5 w-5 h-5 rounded flex items-center justify-center
                  text-gray-600 hover:text-red-400 hover:bg-red-900/30 opacity-0 group-hover:opacity-100 transition-all"
                title="Delete session"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
              <div className="text-xs text-gray-300 truncate font-medium pr-5">
                {s.name || s.prompt?.slice(0, 30) || s.session_id}
              </div>
              <div className="font-mono text-[10px] text-gray-600 truncate">
                {s.session_id}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${badgeClass}`}>
                  {s.stage}
                </span>
                <span className="text-[10px] text-gray-600">C{s.cycle}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
