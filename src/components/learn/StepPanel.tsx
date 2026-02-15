import { useMemo, useEffect, useCallback } from 'react';
import { Check, X } from 'lucide-react';
import { useLearnStore } from '@/store/learnStore';
import { getStepContext } from '@/data/learningPaths';
import { useEditorStore } from '@/store/editorStore';

export function StepPanel() {
  const { activeStepId, completeStep, exitLearnMode, savedEditorContent, setStepQuery } = useLearnStore();
  const content = useEditorStore((s) => s.content);
  const setContent = useEditorStore((s) => s.setContent);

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

  if (!context) return null;

  const { path, module, step, stepIndex } = context;

  return (
    <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-800 bg-blue-50/60 dark:bg-blue-900/10 px-3 py-2">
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
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="mt-2 text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{step.instructions}</p>

      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => completeStep(step.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-green-600 text-white hover:bg-green-700"
        >
          <Check className="w-3.5 h-3.5" />
          Mark Complete
        </button>
      </div>
    </div>
  );
}
