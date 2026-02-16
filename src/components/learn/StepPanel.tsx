import { useMemo, useEffect, useCallback, useState, useRef } from 'react';
import { CheckCircle2, Lightbulb, Play, Eye, EyeOff, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLearnStore } from '@/store/learnStore';
import { getStepContext } from '@/data/learningPaths';
import { useEditorStore } from '@/store/editorStore';

interface StepPanelProps {
  onRunQuery: () => void;
}

export function StepPanel({ onRunQuery }: StepPanelProps) {
  const {
    activeStepId,
    exitLearnMode,
    savedEditorContent,
    setStepQuery,
    revealHint,
    checkAnswer,
    isCheckingAnswer,
    feedbackByStep,
    stepProgress,
    goToNextStep,
  } = useLearnStore();
  const content = useEditorStore((s) => s.content);
  const setContent = useEditorStore((s) => s.setContent);
  const [revealedSolutionStepId, setRevealedSolutionStepId] = useState<string | null>(null);
  const completionToastStepRef = useRef<string | null>(null);

  const context = useMemo(() => {
    if (!activeStepId) return null;
    return getStepContext(activeStepId);
  }, [activeStepId]);

  const handleExit = useCallback(() => {
    if (activeStepId) {
      setStepQuery(activeStepId, content);
    }
    if (typeof savedEditorContent === 'string') {
      setContent(savedEditorContent);
    }
    exitLearnMode();
  }, [activeStepId, content, setStepQuery, savedEditorContent, setContent, exitLearnMode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleExit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleExit]);

  const currentStepId = context?.step.id ?? null;
  const hasNextStep = context
    ? context.stepIndex < context.module.steps.length - 1 || context.moduleIndex < context.path.modules.length - 1
    : false;

  useEffect(() => {
    if (!activeStepId || !currentStepId || activeStepId !== currentStepId) return;
    const activeFeedback = feedbackByStep[activeStepId];
    if (activeFeedback?.kind !== 'success') return;

    if (hasNextStep) {
      const timer = window.setTimeout(() => {
        goToNextStep(activeStepId);
      }, 1500);
      return () => window.clearTimeout(timer);
    }

    if (completionToastStepRef.current !== activeStepId) {
      completionToastStepRef.current = activeStepId;
      toast.success('Path completed. Great work.');
    }
  }, [activeStepId, currentStepId, feedbackByStep, goToNextStep, hasNextStep]);

  if (!context) return null;

  const { path, module, step, stepIndex } = context;
  const hintsUsed = stepProgress[step.id]?.hintsUsed ?? 0;
  const feedback = feedbackByStep[step.id];
  const remainingHints = Math.max(step.hints.length - hintsUsed, 0);
  const showSolution = revealedSolutionStepId === step.id;

  return (
    <div className="flex-shrink-0 max-h-[200px] overflow-hidden border-b border-gray-200 dark:border-gray-800 bg-blue-50/60 dark:bg-blue-900/10">
      <div className="px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {path.title} &gt; {module.title} &gt; Step {stepIndex + 1} of {module.steps.length}
            </div>
            <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">{step.title}</h3>
          </div>
          <button
            onClick={handleExit}
            className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400"
            aria-label="Exit learning mode"
            title="Exit learning mode"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 max-h-12 overflow-y-auto pr-1 text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
          {step.instructions}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => checkAnswer(step.id, content)}
            disabled={isCheckingAnswer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-green-600 text-white hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isCheckingAnswer ? 'Checking...' : 'Check Answer (Ctrl+Enter)'}
          </button>
          <button
            onClick={onRunQuery}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Run Query (Shift+Enter)
          </button>
          <button
            onClick={() => revealHint(step.id)}
            disabled={remainingHints === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:hover:bg-amber-900/50 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
            {remainingHints > 0 ? `Hint (${remainingHints} remaining)` : 'All hints shown'}
          </button>
          <button
            onClick={() => setRevealedSolutionStepId((prev) => (prev === step.id ? null : step.id))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            {showSolution ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
            {showSolution ? 'Hide Solution' : 'Show Solution'}
          </button>
        </div>
      </div>

      <div className="max-h-28 overflow-y-auto px-3 pb-2">
        {feedback && (
          <div
            className={`rounded-md px-3 py-2 text-xs ${
              feedback.kind === 'success'
                ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-200 animate-pulse'
                : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200'
            }`}
          >
            {feedback.message}
            {feedback.kind === 'success' && hasNextStep && (
              <span className="ml-2 opacity-80">Auto-advancing...</span>
            )}
          </div>
        )}

        {hintsUsed > 0 && (
          <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-900/20">
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-200">Hints</div>
            <ul className="mt-1 space-y-1 text-xs text-amber-800 dark:text-amber-200">
              {step.hints.slice(0, hintsUsed).map((hint, index) => (
                <li key={index}>{hint}</li>
              ))}
            </ul>
          </div>
        )}

        {showSolution && (
          <div className="mt-2 rounded-md border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
            <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">Solution</div>
            <pre className="mt-1 whitespace-pre-wrap text-xs text-gray-800 dark:text-gray-200 font-mono">
              {step.expectedQuery}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
