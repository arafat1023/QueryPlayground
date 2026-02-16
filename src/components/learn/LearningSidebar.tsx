import { useMemo, useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, GraduationCap, Lock, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { LEARNING_PATHS } from '@/data/learningPaths';
import { useLearnStore, getPathCompletion, getStepStatus, getFirstIncompleteStep } from '@/store/learnStore';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { resetPostgresData } from '@/db/postgres/defaultData';
import { resetMongoData } from '@/db/mongodb/defaultData';

export function LearningSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({
    'sql-basics': true,
    'mongo-basics': false,
  });
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [isResettingPathId, setIsResettingPathId] = useState<string | null>(null);

  const { stepProgress, isActive, activePathId, activeStepId, startPath, selectStep } = useLearnStore();
  const editorContent = useEditorStore((s) => s.content);
  const setActiveDatabase = useUIStore((s) => s.setActiveDatabase);

  const pathCompletion = useMemo(() => {
    const map: Record<
      string,
      {
        coreCompleted: number;
        coreTotal: number;
        bonusCompleted: number;
        bonusTotal: number;
        percentage: number;
      }
    > = {};
    LEARNING_PATHS.forEach((path) => {
      map[path.id] = getPathCompletion(path.id, stepProgress);
    });
    return map;
  }, [stepProgress]);

  // Auto-expand the module containing the active step
  useEffect(() => {
    if (!activeStepId) return;
    for (const path of LEARNING_PATHS) {
      for (const module of path.modules) {
        if (module.steps.some((s) => s.id === activeStepId)) {
          setExpandedPaths((prev) => {
            if (prev[path.id]) return prev;
            return { ...prev, [path.id]: true };
          });
          setExpandedModules((prev) => {
            if (prev[module.id]) return prev;
            return { ...prev, [module.id]: true };
          });
          return;
        }
      }
    }
  }, [activeStepId]);

  const togglePath = (pathId: string) => {
    setExpandedPaths((prev) => ({ ...prev, [pathId]: !prev[pathId] }));
  };

  const toggleModule = (moduleId: string) => {
    setExpandedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const ensurePathStarted = async (pathId: string, database: 'postgresql' | 'mongodb') => {
    if (isActive && activePathId === pathId) return true;

    const confirmed = window.confirm(
      `Learning mode will reset ${database === 'postgresql' ? 'PostgreSQL' : 'MongoDB'} to default sample data to ensure exercises work correctly. Continue?`
    );
    if (!confirmed) return false;

    setIsResettingPathId(pathId);
    try {
      if (database === 'postgresql') {
        await resetPostgresData();
      } else {
        await Promise.resolve(resetMongoData());
      }
      startPath(pathId, editorContent);
      toast.success('Learning path started with fresh sample data');
      return true;
    } catch (error) {
      console.error('Failed to reset database for learning path:', error);
      toast.error('Failed to reset data. Could not start learning path.');
      return false;
    } finally {
      setIsResettingPathId(null);
    }
  };

  const handleStepClick = async (
    pathId: string,
    database: 'postgresql' | 'mongodb',
    moduleSteps: { id: string; stretch?: boolean }[],
    stepId: string,
    stepIndex: number
  ) => {
    const status = getStepStatus(stepId, stepIndex, moduleSteps, stepProgress);
    if (status === 'locked') return;

    const started = await ensurePathStarted(pathId, database);
    if (!started) return;

    setActiveDatabase(database);
    selectStep(stepId);
  };

  return (
    <div className="border-b border-gray-200 dark:border-gray-800">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-800">
        <button
          onClick={() => setCollapsed((prev) => !prev)}
          className="flex items-center gap-2 text-left"
          aria-label={collapsed ? 'Expand learning paths' : 'Collapse learning paths'}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
          )}
          <GraduationCap className="w-4 h-4 text-blue-500 dark:text-blue-400" aria-hidden="true" />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Learning Paths</span>
        </button>
      </div>

      {!collapsed && (
        <div className="max-h-64 overflow-y-auto p-2 space-y-2">
          {LEARNING_PATHS.map((path) => {
            const completion = pathCompletion[path.id];
            const pathExpanded = !!expandedPaths[path.id];
            const isResetting = isResettingPathId === path.id;
            const isPathActive = isActive && activePathId === path.id;
            const hasProgress = completion.percentage > 0 && completion.percentage < 100;

            // Find next incomplete step for this path
            const nextIncomplete = hasProgress ? getFirstIncompleteStep(path.id, stepProgress) : null;

            return (
              <div key={path.id} className="rounded-md border border-gray-200 dark:border-gray-800">
                <button
                  onClick={() => togglePath(path.id)}
                  className="w-full flex items-center justify-between px-2 py-2 hover:bg-gray-50 dark:hover:bg-gray-800/60 rounded-t-md"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {pathExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                    )}
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate">{path.title}</span>
                  </div>
                  <span className="text-[10px] text-gray-500 dark:text-gray-400">
                    {completion.coreCompleted}/{completion.coreTotal} core ({completion.percentage}%)
                    {completion.bonusTotal > 0 ? ` +${completion.bonusCompleted}/${completion.bonusTotal} bonus` : ''}
                  </span>
                </button>

                <div className="px-2 pb-2">
                  <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                    <div
                      className="h-full bg-blue-500"
                      style={{ width: `${completion.percentage}%` }}
                    />
                  </div>

                  {/* Next step indicator */}
                  {nextIncomplete && !isPathActive && (
                    <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400 truncate">
                      Next: {nextIncomplete.step.title}
                    </p>
                  )}
                </div>

                {/* Continue button for partially-complete paths */}
                {hasProgress && !isPathActive && (
                  <div className="px-2 pb-2">
                    <button
                      onClick={() => ensurePathStarted(path.id, path.database)}
                      disabled={isResetting}
                      className="w-full px-2 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded transition-colors disabled:opacity-60"
                    >
                      {isResetting ? 'Starting...' : 'Continue'}
                    </button>
                  </div>
                )}

                {pathExpanded && (
                  <div className="px-2 pb-2 space-y-1">
                    {path.modules.map((module) => {
                      const moduleExpanded = !!expandedModules[module.id];
                      const moduleSteps = module.steps.map((step) => ({ id: step.id, stretch: step.stretch }));
                      const coreSteps = module.steps.filter((step) => !step.stretch);
                      const bonusSteps = module.steps.filter((step) => step.stretch);
                      const coreCompleted = coreSteps.filter((step) => stepProgress[step.id]?.completed).length;
                      const bonusCompleted = bonusSteps.filter((step) => stepProgress[step.id]?.completed).length;

                      return (
                        <div key={module.id} className="rounded border border-gray-100 dark:border-gray-800">
                          <button
                            onClick={() => toggleModule(module.id)}
                            className="w-full flex items-center justify-between px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800/60"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {moduleExpanded ? (
                                <ChevronDown className="w-3 h-3 text-gray-400" />
                              ) : (
                                <ChevronRight className="w-3 h-3 text-gray-400" />
                              )}
                              <span className="text-[11px] text-gray-700 dark:text-gray-300 truncate">{module.title}</span>
                            </div>
                            <span className="text-[10px] text-gray-500 dark:text-gray-400">
                              {coreCompleted}/{coreSteps.length} core
                              {bonusSteps.length > 0 ? ` +${bonusCompleted}/${bonusSteps.length}` : ''}
                            </span>
                          </button>

                          {moduleExpanded && (
                            <div className="px-2 pb-1 space-y-0.5">
                              {module.steps.map((step, index) => {
                                const status = getStepStatus(step.id, index, moduleSteps, stepProgress);
                                const isLocked = status === 'locked';
                                const isActiveStep = step.id === activeStepId && isActive;
                                const statusIcon = status === 'completed' ? '✓' : status === 'available' ? '○' : '🔒';
                                const statusColor = status === 'completed'
                                  ? 'text-green-600 dark:text-green-400'
                                  : status === 'available'
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-gray-400 dark:text-gray-500';

                                return (
                                  <button
                                    key={step.id}
                                    disabled={isLocked || isResetting}
                                    onClick={() => handleStepClick(path.id, path.database, moduleSteps, step.id, index)}
                                    className={`w-full flex items-center gap-2 px-1.5 py-1 rounded text-left text-[11px] transition-colors ${
                                      isActiveStep
                                        ? 'bg-blue-100 dark:bg-blue-900/40 font-semibold'
                                        : isLocked
                                          ? 'opacity-70 cursor-not-allowed'
                                          : 'hover:bg-gray-100 dark:hover:bg-gray-700/60'
                                    }`}
                                    title={isLocked ? 'Complete previous step first' : step.title}
                                  >
                                    <span className={statusColor}>{statusIcon}</span>
                                    <span className="flex-1 truncate text-gray-700 dark:text-gray-300">
                                      {step.title}
                                      {step.stretch ? ' (Optional)' : ''}
                                    </span>
                                    {isResetting && <Loader2 className="w-3 h-3 animate-spin text-gray-400" aria-hidden="true" />}
                                    {isLocked && <Lock className="w-3 h-3 text-gray-400" aria-hidden="true" />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
