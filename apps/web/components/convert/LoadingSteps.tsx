/**
 * Loading Steps Component - Shows conversion progress with real-time streaming
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { 
  Github, 
  Package, 
  Terminal, 
  Check, 
  FileSearch,
  Layers,
  FileJson,
  AlertCircle,
  Braces,
} from 'lucide-react';
import type { StreamingStep } from '@/lib/convert-stream';

// Icon mapping for each step
const STEP_ICONS: Record<string, typeof Github> = {
  'fetch': Github,
  'classify': Layers,
  'readme': FileSearch,
  'openapi': FileJson,
  'code': Braces,
  'graphql': Braces,
  'mcp-introspect': Package,
  'generate': Terminal,
};

interface LoadingStepsProps {
  steps: StreamingStep[];
  /** Percent reported by the generator. null means it has not reported one yet. */
  progress: number | null;
  /** Tools the generator has found so far. */
  toolsFound?: number;
  onCancel?: () => void;
}

export default function LoadingSteps({
  steps,
  progress,
  toolsFound = 0,
  onCancel,
}: LoadingStepsProps) {
  const isIndeterminate = progress === null;
  const displayProgress = progress ?? 0;

  const visibleSteps = steps;

  return (
    <div className="max-w-xl mx-auto">
      <div className="rounded-2xl border border-neutral-800 p-8 bg-neutral-900/50 backdrop-blur-xl">
        {/* Header with animated progress ring */}
        <div className="text-center mb-8">
          <div className="relative inline-flex items-center justify-center w-20 h-20 mb-4">
            {/* Background ring */}
            <svg className="absolute inset-0 w-20 h-20 -rotate-90">
              <circle
                cx="40"
                cy="40"
                r="36"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
                className="text-neutral-800"
              />
              {isIndeterminate ? (
                <motion.circle
                  cx="40"
                  cy="40"
                  r="36"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                  className="text-white"
                  strokeDasharray="56 170"
                  style={{ transformOrigin: '40px 40px' }}
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
                />
              ) : (
                <motion.circle
                  cx="40"
                  cy="40"
                  r="36"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                  className="text-white"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: displayProgress / 100 }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  style={{
                    strokeDasharray: '226.19',
                    strokeDashoffset: 0,
                  }}
                />
              )}
            </svg>
            {/* Center content */}
            <div className="absolute inset-0 flex items-center justify-center">
              {isIndeterminate ? (
                <Github className="w-7 h-7 text-white" aria-hidden="true" />
              ) : (
                <span className="text-2xl font-bold text-white font-mono">{displayProgress}%</span>
              )}
            </div>
          </div>
          
          <h2 className="text-2xl font-bold text-white mb-2">Converting Repository</h2>
          <p className="text-neutral-400" aria-live="polite">
            {toolsFound > 0
              ? `${toolsFound} ${toolsFound === 1 ? 'tool' : 'tools'} found so far`
              : 'Reading the repository from GitHub'}
          </p>
        </div>

        {/* Progress bar */}
        <div className="mb-8">
          <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            {isIndeterminate ? (
              <motion.div
                className="h-full w-1/3 bg-gradient-to-r from-white to-neutral-400 rounded-full"
                animate={{ x: ['-100%', '300%'] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              />
            ) : (
              <motion.div
                className="h-full bg-gradient-to-r from-white to-neutral-400 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${displayProgress}%` }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                role="progressbar"
                aria-valuenow={displayProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              />
            )}
          </div>
        </div>

        {/* Steps list */}
        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
            {visibleSteps.map((step) => {
              const Icon = STEP_ICONS[step.id] || Package;
              const isActive = step.status === 'in-progress';
              const isCompleted = step.status === 'complete';
              const isError = step.status === 'error';

              return (
                <motion.div
                  key={step.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  layout
                  className={`flex items-center gap-4 p-4 rounded-xl border transition-all duration-300 ${
                    isActive
                      ? 'border-white/30 bg-white/5 shadow-lg shadow-white/5'
                      : isCompleted
                      ? 'border-green-500/20 bg-green-500/5'
                      : isError
                      ? 'border-red-500/30 bg-red-500/5'
                      : 'border-neutral-800/50 bg-transparent opacity-50'
                  }`}
                >
                  {/* Icon */}
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                    isCompleted
                      ? 'bg-green-500/20 border border-green-500/30'
                      : isError
                      ? 'bg-red-500/20 border border-red-500/30'
                      : isActive
                      ? 'bg-white/10 border border-white/20'
                      : 'bg-neutral-800/50 border border-neutral-700/50'
                  }`}>
                    {isCompleted ? (
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 300 }}
                      >
                        <Check className="w-5 h-5 text-green-400" />
                      </motion.div>
                    ) : isError ? (
                      <AlertCircle className="w-5 h-5 text-red-400" />
                    ) : isActive ? (
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                      >
                        <Icon className="w-5 h-5 text-white" />
                      </motion.div>
                    ) : (
                      <Icon className="w-5 h-5 text-neutral-500" />
                    )}
                  </div>

                  {/* Text content */}
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium transition-colors ${
                      isCompleted ? 'text-green-400' : 
                      isError ? 'text-red-400' :
                      isActive ? 'text-white' : 
                      'text-neutral-500'
                    }`}>
                      {step.label}
                    </div>
                    <div className={`text-sm truncate transition-colors ${
                      isActive ? 'text-neutral-400' : 'text-neutral-600'
                    }`}>
                      {(step.detail ?? step.description) || ''}
                    </div>
                  </div>

                  {/* Status indicator */}
                  {isActive && (
                    <motion.div
                      className="flex items-center gap-1"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      <motion.div
                        className="w-1.5 h-1.5 rounded-full bg-white"
                        animate={{ opacity: [1, 0.3, 1] }}
                        transition={{ duration: 1, repeat: Infinity }}
                      />
                      <motion.div
                        className="w-1.5 h-1.5 rounded-full bg-white"
                        animate={{ opacity: [0.3, 1, 0.3] }}
                        transition={{ duration: 1, repeat: Infinity }}
                      />
                      <motion.div
                        className="w-1.5 h-1.5 rounded-full bg-white"
                        animate={{ opacity: [1, 0.3, 1] }}
                        transition={{ duration: 1, repeat: Infinity, delay: 0.3 }}
                      />
                    </motion.div>
                  )}

                  {isCompleted && (
                    <span className="text-xs text-green-400/70 font-mono">✓</span>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        <div className="mt-6 pt-6 border-t border-neutral-800 flex items-center justify-between gap-4">
          <p className="text-xs text-neutral-500">
            Large repositories can take a minute: every file is read through the GitHub API.
          </p>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-shrink-0 px-3 py-1.5 text-xs rounded-lg border border-neutral-700 text-neutral-300 hover:bg-white/10 hover:border-neutral-500 active:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 transition-colors"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
