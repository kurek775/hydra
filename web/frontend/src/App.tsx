import { useCallback, useEffect, useState } from 'react'
import AgentTerminal from './components/AgentTerminal'
import PipelineStatus from './components/PipelineStatus'
import AuditReport from './components/AuditReport'
import PromptInput from './components/PromptInput'
import SessionSidebar from './components/SessionSidebar'
import { useAgentStream } from './hooks/useAgentStream'

interface SessionState {
  session_id: string
  stage: string
  cycle: number
  error: string | null
  name?: string
  prompt?: string
}

export default function App() {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [sessionState, setSessionState] = useState<SessionState | null>(null)
  const [pipelineRunning, setPipelineRunning] = useState(false)

  const { lines, status, error, connected, appUrl } = useAgentStream(activeSessionId)

  // Poll session state
  useEffect(() => {
    if (!activeSessionId) {
      setSessionState(null)
      return
    }

    async function poll() {
      try {
        const res = await fetch(`/sessions/${activeSessionId}`)
        if (res.ok) {
          const data = await res.json()
          setSessionState(data)
          setPipelineRunning(
            !['user_review', 'complete', 'error', 'needs_clarification'].includes(data.stage)
          )
        }
      } catch {
        // Ignore
      }
    }

    poll()
    const interval = setInterval(poll, 2000)
    return () => clearInterval(interval)
  }, [activeSessionId])

  const handleSubmitPrompt = useCallback(async (name: string, prompt: string) => {
    try {
      const res = await fetch('/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, name: name || undefined }),
      })
      if (res.ok) {
        const data = await res.json()
        setActiveSessionId(data.session_id)
        setPipelineRunning(true)
      }
    } catch (err) {
      console.error('Failed to create session:', err)
    }
  }, [])

  const handleNewCycle = useCallback(async () => {
    if (!activeSessionId) return
    try {
      const res = await fetch(`/sessions/${activeSessionId}/cycle`, { method: 'POST' })
      if (res.ok) {
        setPipelineRunning(true)
      }
    } catch (err) {
      console.error('Failed to trigger new cycle:', err)
    }
  }, [activeSessionId])

  const handleComplete = useCallback(async () => {
    if (!activeSessionId) return
    try {
      const res = await fetch(`/sessions/${activeSessionId}/complete`, { method: 'POST' })
      if (res.ok) {
        const data = await res.json()
        if (data.app_url) {
          window.open(data.app_url, '_blank')
        }
      }
    } catch (err) {
      console.error('Failed to complete session:', err)
    }
  }, [activeSessionId])

  const handleRetry = useCallback(async () => {
    if (!activeSessionId) return
    try {
      const res = await fetch(`/sessions/${activeSessionId}/retry`, { method: 'POST' })
      if (res.ok) {
        setPipelineRunning(true)
      }
    } catch (err) {
      console.error('Failed to retry session:', err)
    }
  }, [activeSessionId])

  const handleDeleteSession = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/sessions/${id}`, { method: 'DELETE' })
      if (res.ok) {
        if (activeSessionId === id) {
          setActiveSessionId(null)
          setSessionState(null)
        }
      }
    } catch (err) {
      console.error('Failed to delete session:', err)
    }
  }, [activeSessionId])

  const showReport = sessionState?.stage === 'user_review' || sessionState?.stage === 'complete'

  return (
    <div className="flex h-screen bg-gray-950 text-gray-100">
      {/* Session sidebar */}
      <SessionSidebar
        activeSessionId={activeSessionId}
        onSelectSession={setActiveSessionId}
        onDeleteSession={handleDeleteSession}
      />

      {/* Main content */}
      <div className="flex flex-1 min-w-0">
        {/* Left panel — prompt + status */}
        <div className="w-72 flex-shrink-0 border-r border-gray-800 p-4 flex flex-col gap-4 overflow-y-auto">
          {/* Logo */}
          <div className="flex items-center gap-2 mb-2">
            <h1 className="text-xl font-bold tracking-tight">
              <span className="text-purple-400">HYDRA</span>
            </h1>
            {connected && (
              <span className="w-1.5 h-1.5 rounded-full bg-green-400" title="Connected" />
            )}
          </div>

          {sessionState && (sessionState.name || sessionState.prompt) && (
            <div className="p-3 bg-gray-900 border border-gray-800 rounded-lg">
              {sessionState.name && (
                <div className="text-sm font-medium text-gray-200 mb-1">{sessionState.name}</div>
              )}
              {sessionState.prompt && (
                <div className="text-xs text-gray-400 leading-relaxed">{sessionState.prompt}</div>
              )}
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[10px] font-mono text-gray-600">{sessionState.session_id}</span>
                <span className="text-[10px] font-mono text-gray-600">cycle {sessionState.cycle}</span>
              </div>
            </div>
          )}

          <PromptInput
            onSubmit={handleSubmitPrompt}
            disabled={pipelineRunning}
          />

          {sessionState && (
            <PipelineStatus
              currentStage={sessionState.stage}
              cycle={sessionState.cycle}
            />
          )}

          {appUrl && (
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block px-4 py-3 bg-green-900/30 border border-green-700 rounded-lg
                text-sm text-green-300 hover:bg-green-900/50 transition-colors text-center"
            >
              Open Built App &rarr;
              <span className="block text-[10px] text-green-500 font-mono mt-0.5">{appUrl}</span>
            </a>
          )}

          {activeSessionId && (sessionState?.stage === 'complete' || sessionState?.stage === 'user_review') && (
            <a
              href={`/sessions/${activeSessionId}/download`}
              className="block px-4 py-2.5 bg-gray-800 border border-gray-700 rounded-lg
                text-sm text-gray-300 hover:bg-gray-700 transition-colors text-center"
            >
              Download App Files
            </a>
          )}

          {error && (
            <div className="mt-2 p-2 bg-red-900/30 border border-red-800 rounded text-xs text-red-300">
              {error}
            </div>
          )}

          {sessionState?.error && (
            <div className="mt-2 p-2 bg-red-900/30 border border-red-800 rounded text-xs text-red-300">
              <p>{sessionState.error}</p>
              {sessionState.stage === 'error' && (
                <button
                  onClick={handleRetry}
                  className="mt-2 w-full px-3 py-1.5 text-xs font-medium rounded
                    bg-red-700 hover:bg-red-600 text-white transition-colors"
                >
                  Retry Pipeline
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right panel — terminals + report */}
        <div className="flex-1 flex flex-col min-w-0 p-2 gap-1.5">
          {/* Row 1: Manager, Architect, Defender */}
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            <AgentTerminal agentName="manager" lines={lines.manager || []} status={status.manager || 'idle'} />
            <AgentTerminal agentName="architect" lines={lines.architect || []} status={status.architect || 'idle'} />
            <AgentTerminal agentName="defender" lines={lines.defender || []} status={status.defender || 'idle'} />
          </div>
          {/* Row 2: Builder, Inspector, Destroyer */}
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            <AgentTerminal agentName="builder" lines={lines.builder || []} status={status.builder || 'idle'} />
            <AgentTerminal agentName="inspector" lines={lines.inspector || []} status={status.inspector || 'idle'} />
            <AgentTerminal agentName="destroyer" lines={lines.destroyer || []} status={status.destroyer || 'idle'} />
          </div>
          {/* Row 3: Auditor + Report */}
          <div className={`grid gap-1.5 min-h-0 ${showReport ? 'grid-cols-2' : 'grid-cols-1'}`}
               style={{ height: showReport ? '35%' : '20%' }}>
            <AgentTerminal agentName="auditor" lines={lines.auditor || []} status={status.auditor || 'idle'} />
            <AuditReport
              sessionId={activeSessionId}
              onNewCycle={handleNewCycle}
              onComplete={handleComplete}
              visible={!!showReport}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
