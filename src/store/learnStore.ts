import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { STORAGE_KEYS } from '@/utils/storage';
import type { StepProgress, StepStatus } from '@/types/learn';
import { getPathById, getPathStepIds, getStepContext, type StepContext } from '@/data/learningPaths';

interface LearnState {
  activePathId: string | null;
  activeModuleId: string | null;
  activeStepId: string | null;
  stepProgress: Record<string, StepProgress>;
  savedEditorContent: string | null;
  isActive: boolean;
  startPath: (pathId: string, savedEditorContent: string) => void;
  selectModule: (moduleId: string) => void;
  selectStep: (stepId: string) => void;
  setStepQuery: (stepId: string, query: string) => void;
  completeStep: (stepId: string) => void;
  revealHint: (stepId: string) => void;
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

function getFirstIncompleteStep(pathId: string, stepProgress: Record<string, StepProgress>): StepContext | null {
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
  moduleStepIds: string[],
  stepProgress: Record<string, StepProgress>
): StepStatus {
  if (stepProgress[stepId]?.completed) return 'completed';
  if (stepIndex === 0) return 'available';

  const prevStepId = moduleStepIds[stepIndex - 1];
  if (stepProgress[prevStepId]?.completed) return 'available';

  return 'locked';
}

export function getPathCompletion(pathId: string, stepProgress: Record<string, StepProgress>) {
  const stepIds = getPathStepIds(pathId);
  if (stepIds.length === 0) {
    return { completed: 0, total: 0, percentage: 0 };
  }

  const completed = stepIds.filter((id) => stepProgress[id]?.completed).length;
  const percentage = Math.round((completed / stepIds.length) * 100);
  return { completed, total: stepIds.length, percentage };
}

export const useLearnStore = create<LearnState>()(
  persist(
    (set, get) => ({
      activePathId: null,
      activeModuleId: null,
      activeStepId: null,
      stepProgress: {},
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
            module.steps.map((s) => s.id),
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

      exitLearnMode: () => {
        set({
          isActive: false,
          activePathId: null,
          activeModuleId: null,
          activeStepId: null,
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
