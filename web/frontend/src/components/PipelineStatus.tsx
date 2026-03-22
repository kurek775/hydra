interface PipelineStatusProps {
  currentStage: string
  cycle: number
}

interface StageInfo {
  id: string
  label: string
}

const STAGES: StageInfo[] = [
  { id: 'manager_intake', label: 'Manager (Intake)' },
  { id: 'architect', label: 'Architect' },
  { id: 'defender', label: 'Defender (Security Review)' },
  { id: 'manager_phases', label: 'Manager (Phase Split)' },
  { id: 'builder', label: 'Builder' },
  { id: 'inspector', label: 'Inspector (Code Review)' },
  { id: 'destroyer', label: 'Destroyer (Attack)' },
  { id: 'auditor', label: 'Auditor' },
  { id: 'manager_summary', label: 'Manager (Summary)' },
  { id: 'user_review', label: 'User Review' },
]

function getStageState(
  stageId: string,
  currentStage: string,
): 'done' | 'active' | 'pending' {
  const stageOrder = STAGES.map(s => s.id)
  const currentIdx = getActiveStageIndex(currentStage)
  const thisIdx = stageOrder.indexOf(stageId)

  if (thisIdx < currentIdx) return 'done'
  if (thisIdx === currentIdx) return 'active'
  return 'pending'
}

function getActiveStageIndex(stage: string): number {
  if (['intake', 'manager_running', 'needs_clarification'].includes(stage)) return 0
  if (['architect_ready', 'architect_running', 'architect_done', 'architect_revision'].includes(stage)) return 1
  if (['defender_review', 'defender_running', 'defender_done', 'plan_approved'].includes(stage)) return 2
  if (['manager_phasing', 'plan_phased'].includes(stage)) return 3
  if (['build_ready', 'builder_running', 'builder_done', 'builder_revision'].includes(stage)) return 4
  if (['inspector_review', 'inspector_running', 'inspector_done', 'code_approved'].includes(stage)) return 5
  if (['destroyer_running', 'destroy_ready'].includes(stage)) return 6
  if (['audit_ready', 'auditor_running', 'audit_done'].includes(stage)) return 7
  if (['manager_summarizing'].includes(stage)) return 8
  if (['user_review', 'complete'].includes(stage)) return 9
  return -1
}

export default function PipelineStatus({ currentStage, cycle }: PipelineStatusProps) {
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold tracking-wider text-gray-400 uppercase">Pipeline</h3>
        <span className="text-[10px] font-mono text-gray-500">CYCLE {cycle}</span>
      </div>
      <div className="space-y-0.5">
        {STAGES.map((stage) => {
          const state = getStageState(stage.id, currentStage)
          return (
            <div key={stage.id} className="flex items-center gap-2.5 py-1">
              <div className="flex-shrink-0">
                {state === 'done' && (
                  <div className="w-4 h-4 rounded-full bg-green-500/20 flex items-center justify-center">
                    <svg className="w-2.5 h-2.5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                )}
                {state === 'active' && (
                  <div className="w-4 h-4 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                  </div>
                )}
                {state === 'pending' && (
                  <div className="w-4 h-4 rounded-full bg-gray-800 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-gray-600" />
                  </div>
                )}
              </div>
              <span className={`text-xs ${
                state === 'done' ? 'text-gray-400' :
                state === 'active' ? 'text-white font-medium' :
                'text-gray-600'
              }`}>
                {stage.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
