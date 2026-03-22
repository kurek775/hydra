import { useCallback, useEffect, useRef, useState } from 'react'

export interface AgentLine {
  agent: string
  line: string
  timestamp: number
}

export type AgentStatus = 'idle' | 'running' | 'done' | 'error'

export interface UseAgentStreamReturn {
  lines: Record<string, AgentLine[]>
  status: Record<string, AgentStatus>
  error: string | null
  connected: boolean
  appUrl: string | null
}

const AGENTS = ['manager', 'architect', 'defender', 'builder', 'inspector', 'destroyer', 'auditor'] as const

const RECONNECT_BASE_MS = 1000
const RECONNECT_MAX_MS = 30000

export function useAgentStream(sessionId: string | null): UseAgentStreamReturn {
  const [lines, setLines] = useState<Record<string, AgentLine[]>>({})
  const [status, setStatus] = useState<Record<string, AgentStatus>>({})
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const [appUrl, setAppUrl] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectAttempt = useRef(0)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const resetState = useCallback(() => {
    const emptyLines: Record<string, AgentLine[]> = {}
    const emptyStatus: Record<string, AgentStatus> = {}
    for (const agent of AGENTS) {
      emptyLines[agent] = []
      emptyStatus[agent] = 'idle'
    }
    setLines(emptyLines)
    setStatus(emptyStatus)
    setError(null)
  }, [])

  useEffect(() => {
    if (!sessionId) {
      resetState()
      return
    }

    resetState()

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const host = window.location.host
      const url = `${protocol}//${host}/sessions/${sessionId}/stream`

      const ws = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        setConnected(true)
        setError(null)
        reconnectAttempt.current = 0
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          const agent = msg.agent as string

          // System messages
          if (agent === 'system') {
            if (msg.error) {
              setError(msg.error)
            }
            if (msg.app_url) {
              setAppUrl(msg.app_url)
            }
            // Detect agent start/finish from system messages
            const line = msg.line || ''
            const startMatch = line.match(/>>> Starting (\w+) agent/)
            if (startMatch) {
              setStatus(prev => ({ ...prev, [startMatch[1]]: 'running' }))
            }
            const doneMatch = line.match(/>>> Agent (\w+) finished/)
            if (doneMatch) {
              setStatus(prev => ({ ...prev, [doneMatch[1]]: 'done' }))
            }
            return
          }

          // Agent output line
          if (AGENTS.includes(agent as typeof AGENTS[number])) {
            const newLine: AgentLine = {
              agent,
              line: msg.line || '',
              timestamp: Date.now(),
            }
            setLines(prev => ({
              ...prev,
              [agent]: [...(prev[agent] || []), newLine],
            }))
          }
        } catch {
          // Ignore malformed messages
        }
      }

      ws.onclose = () => {
        setConnected(false)
        wsRef.current = null

        // Auto-reconnect with exponential backoff
        const delay = Math.min(
          RECONNECT_BASE_MS * Math.pow(2, reconnectAttempt.current),
          RECONNECT_MAX_MS
        )
        reconnectAttempt.current++
        reconnectTimer.current = setTimeout(connect, delay)
      }

      ws.onerror = () => {
        ws.close()
      }
    }

    connect()

    return () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current)
      }
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [sessionId, resetState])

  return { lines, status, error, connected, appUrl }
}
