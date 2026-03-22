import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { AgentLine, AgentStatus } from '../hooks/useAgentStream'

const AGENT_COLORS: Record<string, { theme: string; badge: string; label: string }> = {
  manager:   { theme: '#a855f7', badge: 'bg-purple-500',  label: 'MANAGER' },
  architect: { theme: '#22c55e', badge: 'bg-green-500',   label: 'ARCHITECT' },
  defender:  { theme: '#06b6d4', badge: 'bg-cyan-500',    label: 'DEFENDER' },
  builder:   { theme: '#3b82f6', badge: 'bg-blue-500',    label: 'BUILDER' },
  inspector: { theme: '#8b5cf6', badge: 'bg-violet-500',  label: 'INSPECTOR' },
  destroyer: { theme: '#ef4444', badge: 'bg-red-500',     label: 'DESTROYER' },
  auditor:   { theme: '#f59e0b', badge: 'bg-amber-500',   label: 'AUDITOR' },
}

const STATUS_INDICATOR: Record<AgentStatus, { dot: string; text: string }> = {
  idle:    { dot: 'bg-gray-500',   text: 'IDLE' },
  running: { dot: 'bg-blue-400 animate-pulse', text: 'RUNNING' },
  done:    { dot: 'bg-green-400',  text: 'DONE' },
  error:   { dot: 'bg-red-400',    text: 'ERROR' },
}

interface AgentTerminalProps {
  agentName: string
  lines: AgentLine[]
  status: AgentStatus
}

export default function AgentTerminal({ agentName, lines, status }: AgentTerminalProps) {
  const termRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const writtenCount = useRef(0)

  const config = AGENT_COLORS[agentName] || AGENT_COLORS.manager
  const statusInfo = STATUS_INDICATOR[status]

  // Initialize terminal
  useEffect(() => {
    if (!termRef.current) return

    const fitAddon = new FitAddon()
    const terminal = new Terminal({
      theme: {
        background: '#0a0a0f',
        foreground: '#d1d5db',
        cursor: config.theme,
      },
      fontSize: 12,
      fontFamily: 'ui-monospace, Consolas, monospace',
      cursorBlink: false,
      disableStdin: true,
      scrollback: 5000,
    })

    terminal.loadAddon(fitAddon)
    terminal.open(termRef.current)

    // Delay fit() to ensure the container has dimensions
    const fitTimer = setTimeout(() => {
      try { fitAddon.fit() } catch { /* ignore if not ready */ }
    }, 50)

    terminalRef.current = terminal
    fitAddonRef.current = fitAddon
    writtenCount.current = 0

    const resizeHandler = () => {
      try { fitAddon.fit() } catch { /* ignore */ }
    }
    window.addEventListener('resize', resizeHandler)

    return () => {
      clearTimeout(fitTimer)
      window.removeEventListener('resize', resizeHandler)
      terminal.dispose()
      terminalRef.current = null
      fitAddonRef.current = null
    }
  }, [agentName, config.theme])

  // Write new lines to terminal
  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) return

    const newLines = lines.slice(writtenCount.current)
    for (const entry of newLines) {
      terminal.write(entry.line.replace(/\n/g, '\r\n'))
    }
    writtenCount.current = lines.length
  }, [lines])

  return (
    <div className="flex flex-col border border-gray-800 rounded-lg overflow-hidden h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-900 border-b border-gray-800">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${config.badge}`}
          />
          <span className="text-xs font-bold tracking-wider text-gray-300">
            {config.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
          <span className="text-[10px] text-gray-500 font-mono">{statusInfo.text}</span>
        </div>
      </div>
      {/* Terminal */}
      <div ref={termRef} className="flex-1 min-h-0 p-1" />
    </div>
  )
}
