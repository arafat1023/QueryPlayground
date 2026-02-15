import type { LearningPath, LearningModule, LearningStep } from '@/types/learn';
import { sqlBasicsPath } from './sqlBasics';
import { mongoBasicsPath } from './mongoBasics';

export const LEARNING_PATHS: LearningPath[] = [sqlBasicsPath, mongoBasicsPath];

export interface StepContext {
  path: LearningPath;
  module: LearningModule;
  step: LearningStep;
  moduleIndex: number;
  stepIndex: number;
}

export function getPathById(pathId: string): LearningPath | undefined {
  return LEARNING_PATHS.find((path) => path.id === pathId);
}

export function getStepContext(stepId: string): StepContext | null {
  for (const path of LEARNING_PATHS) {
    for (let moduleIndex = 0; moduleIndex < path.modules.length; moduleIndex += 1) {
      const module = path.modules[moduleIndex];
      for (let stepIndex = 0; stepIndex < module.steps.length; stepIndex += 1) {
        const step = module.steps[stepIndex];
        if (step.id === stepId) {
          return { path, module, step, moduleIndex, stepIndex };
        }
      }
    }
  }
  return null;
}

export function getPathStepIds(pathId: string): string[] {
  const path = getPathById(pathId);
  if (!path) return [];
  return path.modules.flatMap((module) => module.steps.map((step) => step.id));
}
