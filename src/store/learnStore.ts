import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { STORAGE_KEYS } from '@/utils/storage';
import type { LearningStep, StepProgress, StepStatus } from '@/types/learn';
import { getPathById, getPathStepIds, getStepContext, type StepContext } from '@/data/learningPaths';
import { isSafeQuery } from '@/utils/querySafety';
import { executeQuery, compareResults } from '@/utils/queryComparison';

interface StepFeedback {
  kind: 'success' | 'error';
  message: string;
}

interface LearnState {
  activePathId: string | null;
  activeModuleId: string | null;
  activeStepId: string | null;
  stepProgress: Record<string, StepProgress>;
  feedbackByStep: Record<string, StepFeedback | undefined>;
  isCheckingAnswer: boolean;
  savedEditorContent: string | null;
  isActive: boolean;
  startPath: (pathId: string, savedEditorContent: string) => void;
  selectModule: (moduleId: string) => void;
  selectStep: (stepId: string) => void;
  setStepQuery: (stepId: string, query: string) => void;
  completeStep: (stepId: string) => void;
  revealHint: (stepId: string) => void;
  checkAnswer: (stepId: string, query: string) => Promise<void>;
  clearFeedback: (stepId: string) => void;
  goToNextStep: (stepId: string) => void;
  exitLearnMode: () => void;
  resetPathProgress: (pathId: string) => void;
}

function createDefaultStepProgress(initialQuery = ''): StepProgress {
  return {
    completed: false,
    userQuery: initialQuery,
    hintsUsed: 0,
    completedAt: null,
  };
}

export function getFirstIncompleteStep(pathId: string, stepProgress: Record<string, StepProgress>): StepContext | null {
  const path = getPathById(pathId);
  if (!path) return null;

  for (let moduleIndex = 0; moduleIndex < path.modules.length; moduleIndex += 1) {
    const module = path.modules[moduleIndex];
    for (let stepIndex = 0; stepIndex < module.steps.length; stepIndex += 1) {
      const step = module.steps[stepIndex];
      if (!stepProgress[step.id]?.completed) {
        return { path, module, step, moduleIndex, stepIndex };
      }
    }
  }

  const firstModule = path.modules[0];
  const firstStep = firstModule?.steps[0];
  if (!firstModule || !firstStep) return null;

  return { path, module: firstModule, step: firstStep, moduleIndex: 0, stepIndex: 0 };
}

export function getStepStatus(
  stepId: string,
  stepIndex: number,
  moduleSteps: Pick<LearningStep, 'id' | 'stretch'>[],
  stepProgress: Record<string, StepProgress>
): StepStatus {
  if (stepProgress[stepId]?.completed) return 'completed';
  if (stepIndex === 0) return 'available';

  // Optional stretch steps must not block core progression.
  const hasIncompleteRequiredStepBeforeCurrent = moduleSteps
    .slice(0, stepIndex)
    .some((step) => !step.stretch && !stepProgress[step.id]?.completed);

  return hasIncompleteRequiredStepBeforeCurrent ? 'locked' : 'available';
}

export function getPathCompletion(pathId: string, stepProgress: Record<string, StepProgress>) {
  const path = getPathById(pathId);
  if (!path) {
    return {
      coreCompleted: 0,
      coreTotal: 0,
      bonusCompleted: 0,
      bonusTotal: 0,
      percentage: 0,
    };
  }

  const steps = path.modules.flatMap((module) => module.steps);
  const coreSteps = steps.filter((step) => !step.stretch);
  const bonusSteps = steps.filter((step) => step.stretch);

  const coreCompleted = coreSteps.filter((step) => stepProgress[step.id]?.completed).length;
  const bonusCompleted = bonusSteps.filter((step) => stepProgress[step.id]?.completed).length;
  const coreTotal = coreSteps.length;
  const bonusTotal = bonusSteps.length;
  const percentage = coreTotal === 0 ? 0 : Math.round((coreCompleted / coreTotal) * 100);

  return {
    coreCompleted,
    coreTotal,
    bonusCompleted,
    bonusTotal,
    percentage,
  };
}

function getNextStepId(stepId: string): string | null {
  const context = getStepContext(stepId);
  if (!context) return null;

  const { path, moduleIndex, stepIndex } = context;
  const module = path.modules[moduleIndex];

  const nextInModule = module.steps[stepIndex + 1];
  if (nextInModule) return nextInModule.id;

  const nextModule = path.modules[moduleIndex + 1];
  const nextModuleFirstStep = nextModule?.steps[0];
  return nextModuleFirstStep?.id ?? null;
}

function inferAntiPatternHint(step: LearningStep, query: string): string | null {
  const q = query.trim().toLowerCase();

  if (step.database === 'postgresql') {
    if (step.orderMatters && !/\border\s+by\b/i.test(query)) {
      return 'Ordering is required for this step. Add an ORDER BY clause.';
    }
    if (step.expectedQuery.toLowerCase().includes(' join ') && !/\bjoin\b/i.test(query)) {
      return 'This step expects a join between tables.';
    }
    if (step.expectedQuery.toLowerCase().includes('group by') && !/\bgroup\s+by\b/i.test(query)) {
      return 'Check whether you need GROUP BY for your aggregates.';
    }
    if (/\bselect\s+\*/i.test(query) && !/\bselect\s+\*/i.test(step.expectedQuery)) {
      return 'Avoid SELECT *. Return only the requested fields.';
    }
  }

  if (step.database === 'mongodb') {
    if (step.orderMatters && !/\.sort\s*\(/i.test(query)) {
      return 'This step needs an explicit .sort(...) stage.';
    }
    if (step.expectedQuery.includes('.aggregate(') && !/\.aggregate\s*\(/i.test(query)) {
      return 'Use an aggregation pipeline for this step.';
    }
    if (step.expectedQuery.includes('$group') && !/\$group/i.test(query)) {
      return 'You are missing a $group stage.';
    }
    if (step.expectedQuery.includes('$match') && !/\$match/i.test(query) && /aggregate\s*\(/i.test(query)) {
      return 'Try adding a $match stage before grouping/sorting.';
    }
  }

  if (step.antiPatterns?.length) {
    return `Watch for: ${step.antiPatterns[0]}.`;
  }

  if (!q) {
    return 'Start by drafting a query before checking.';
  }

  return null;
}

export const useLearnStore = create<LearnState>()(
  persist(
    (set, get) => ({
      activePathId: null,
      activeModuleId: null,
      activeStepId: null,
      stepProgress: {},
      feedbackByStep: {},
      isCheckingAnswer: false,
      savedEditorContent: null,
      isActive: false,

      startPath: (pathId, savedEditorContent) => {
        const context = getFirstIncompleteStep(pathId, get().stepProgress);

        set({
          isActive: true,
          activePathId: pathId,
          activeModuleId: context?.module.id ?? null,
          activeStepId: context?.step.id ?? null,
          savedEditorContent,
        });
      },

      selectModule: (moduleId) => {
        const { activePathId, stepProgress } = get();
        if (!activePathId) return;

        const path = getPathById(activePathId);
        const module = path?.modules.find((m) => m.id === moduleId);
        if (!module) return;

        const firstAvailableStep = module.steps.find((step, index) =>
          getStepStatus(
            step.id,
            index,
            module.steps.map((s) => ({ id: s.id, stretch: s.stretch })),
            stepProgress
          ) !== 'locked'
        );

        set({
          activeModuleId: moduleId,
          activeStepId: firstAvailableStep?.id ?? null,
        });
      },

      selectStep: (stepId) => {
        const context = getStepContext(stepId);

        if (!context) return;

        const { path, module, step } = context;
        const { stepProgress } = get();
        const existing = stepProgress[stepId];

        set({
          activeModuleId: module.id,
          activeStepId: stepId,
          activePathId: path.id,
          stepProgress: existing
            ? stepProgress
            : {
                ...stepProgress,
                [stepId]: createDefaultStepProgress(step.starterQuery ?? ''),
              },
        });
      },

      setStepQuery: (stepId, query) => {
        set((state) => ({
          stepProgress: {
            ...state.stepProgress,
            [stepId]: {
              ...(state.stepProgress[stepId] ?? createDefaultStepProgress()),
              userQuery: query,
            },
          },
        }));
      },

      completeStep: (stepId) => {
        set((state) => ({
          stepProgress: {
            ...state.stepProgress,
            [stepId]: {
              ...(state.stepProgress[stepId] ?? createDefaultStepProgress()),
              completed: true,
              completedAt: Date.now(),
            },
          },
        }));
      },

      revealHint: (stepId) => {
        set((state) => ({
          stepProgress: {
            ...state.stepProgress,
            [stepId]: {
              ...(state.stepProgress[stepId] ?? createDefaultStepProgress()),
              hintsUsed: (state.stepProgress[stepId]?.hintsUsed ?? 0) + 1,
            },
          },
        }));
      },

      checkAnswer: async (stepId, query) => {
        const context = getStepContext(stepId);
        if (!context) return;

        const trimmed = query.trim();
        if (!trimmed) {
          set((state) => ({
            feedbackByStep: {
              ...state.feedbackByStep,
              [stepId]: { kind: 'error', message: 'Write a query before checking your answer.' },
            },
          }));
          return;
        }

        if (!isSafeQuery(trimmed, context.step.database)) {
          set((state) => ({
            feedbackByStep: {
              ...state.feedbackByStep,
              [stepId]: { kind: 'error', message: 'Only read-only queries are allowed in learning mode.' },
            },
          }));
          return;
        }

        set({ isCheckingAnswer: true });
        try {
          const userResult = await executeQuery(trimmed, context.step.database);
          if (!userResult.success) {
            set((state) => ({
              feedbackByStep: {
                ...state.feedbackByStep,
                [stepId]: { kind: 'error', message: userResult.error ?? 'Your query failed to execute.' },
              },
            }));
            return;
          }

          const expectedResult = await executeQuery(context.step.expectedQuery, context.step.database);
          if (!expectedResult.success) {
            set((state) => ({
              feedbackByStep: {
                ...state.feedbackByStep,
                [stepId]: { kind: 'error', message: 'Unable to validate this step right now.' },
              },
            }));
            return;
          }

          const isCorrect = compareResults(
            userResult.rows,
            expectedResult.rows,
            context.step.orderMatters ?? false
          );

          if (isCorrect) {
            set((state) => ({
              stepProgress: {
                ...state.stepProgress,
                [stepId]: {
                  ...(state.stepProgress[stepId] ?? createDefaultStepProgress()),
                  completed: true,
                  completedAt: Date.now(),
                },
              },
              feedbackByStep: {
                ...state.feedbackByStep,
                [stepId]: { kind: 'success', message: 'Correct! Your query matches the expected result.' },
              },
            }));
            return;
          }

          const rowHint =
            userResult.rows.length !== expectedResult.rows.length
              ? `Expected ${expectedResult.rows.length} rows but got ${userResult.rows.length}.`
              : 'Your rows differ from the expected result.';
          const antiPatternHint = inferAntiPatternHint(context.step, trimmed);
          const combinedMessage = antiPatternHint
            ? `Not quite. ${rowHint} ${antiPatternHint}`
            : `Not quite. ${rowHint}`;

          set((state) => ({
            feedbackByStep: {
              ...state.feedbackByStep,
              [stepId]: { kind: 'error', message: combinedMessage },
            },
          }));
        } finally {
          set({ isCheckingAnswer: false });
        }
      },

      clearFeedback: (stepId) => {
        set((state) => ({
          feedbackByStep: {
            ...state.feedbackByStep,
            [stepId]: undefined,
          },
        }));
      },

      goToNextStep: (stepId) => {
        const nextStepId = getNextStepId(stepId);
        if (!nextStepId) return;

        const nextContext = getStepContext(nextStepId);
        if (!nextContext) return;

        set((state) => ({
          activePathId: nextContext.path.id,
          activeModuleId: nextContext.module.id,
          activeStepId: nextStepId,
          stepProgress: state.stepProgress[nextStepId]
            ? state.stepProgress
            : {
                ...state.stepProgress,
                [nextStepId]: createDefaultStepProgress(nextContext.step.starterQuery ?? ''),
              },
        }));
      },

      exitLearnMode: () => {
        set({
          isActive: false,
          activePathId: null,
          activeModuleId: null,
          activeStepId: null,
          isCheckingAnswer: false,
          savedEditorContent: null,
        });
      },

      resetPathProgress: (pathId) => {
        const stepIds = new Set(getPathStepIds(pathId));
        set((state) => {
          const nextProgress: Record<string, StepProgress> = {};
          Object.entries(state.stepProgress).forEach(([stepId, progress]) => {
            if (!stepIds.has(stepId)) {
              nextProgress[stepId] = progress;
            }
          });
          return { stepProgress: nextProgress };
        });
      },
    }),
    {
      name: STORAGE_KEYS.LEARNING_PROGRESS,
      partialize: (state) => ({
        activePathId: state.activePathId,
        activeModuleId: state.activeModuleId,
        activeStepId: state.activeStepId,
        stepProgress: state.stepProgress,
        savedEditorContent: state.savedEditorContent,
        isActive: state.isActive,
      }),
    }
  )
);
