import type { DatabaseMode } from './editor';

export interface LearningStep {
  id: string;
  title: string;
  instructions: string;
  hints: string[];
  expectedQuery: string;
  database: DatabaseMode;
  starterQuery?: string;
  orderMatters?: boolean;
  difficulty?: 'easy' | 'medium' | 'hard';
  estMinutes?: number;
  taskType?: 'write-query' | 'debug-query' | 'schema-discovery' | 'scenario';
  stretch?: boolean;
  antiPatterns?: string[];
}

export interface LearningModule {
  id: string;
  title: string;
  description: string;
  steps: LearningStep[];
}

export interface LearningPath {
  id: string;
  title: string;
  description: string;
  database: DatabaseMode;
  modules: LearningModule[];
}

export interface StepProgress {
  completed: boolean;
  userQuery: string;
  hintsUsed: number;
  completedAt: number | null;
}

export type StepStatus = 'locked' | 'available' | 'completed';
