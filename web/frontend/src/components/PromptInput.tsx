import { useState, useCallback, type KeyboardEvent } from 'react'

interface PromptInputProps {
  onSubmit: (name: string, prompt: string) => void
  disabled: boolean
}

export default function PromptInput({ onSubmit, disabled }: PromptInputProps) {
  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')

  const handleSubmit = useCallback(() => {
    const trimmed = prompt.trim()
    if (!trimmed || disabled) return
    onSubmit(name.trim(), trimmed)
    setName('')
    setPrompt('')
  }, [name, prompt, disabled, onSubmit])

  const handleKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      handleSubmit()
    }
  }, [handleSubmit])

  return (
    <div className="space-y-2">
      <label className="text-xs font-bold tracking-wider text-gray-400 uppercase block">
        Session Name
      </label>
      <input
        type="text"
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="e.g. My Todo App"
        disabled={disabled}
        className="w-full px-3 py-2 text-sm bg-gray-900 border border-gray-700 rounded-lg
          text-gray-200 placeholder-gray-600
          focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500
          disabled:opacity-50 disabled:cursor-not-allowed"
      />
      <label className="text-xs font-bold tracking-wider text-gray-400 uppercase block">
        Prompt
      </label>
      <textarea
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Describe what you want to build..."
        disabled={disabled}
        rows={5}
        className="w-full px-3 py-2 text-sm bg-gray-900 border border-gray-700 rounded-lg
          text-gray-200 placeholder-gray-600 resize-none
          focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500
          disabled:opacity-50 disabled:cursor-not-allowed"
      />
      <button
        onClick={handleSubmit}
        disabled={disabled || !prompt.trim()}
        className="w-full px-4 py-2.5 text-sm font-medium rounded-lg
          bg-purple-600 hover:bg-purple-500 text-white
          disabled:opacity-40 disabled:cursor-not-allowed
          transition-colors flex items-center justify-center gap-2"
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
        Run Pipeline
      </button>
      <p className="text-[10px] text-gray-600 text-center">Ctrl+Enter to submit</p>
    </div>
  )
}
