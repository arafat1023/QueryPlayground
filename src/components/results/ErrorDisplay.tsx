import { useState } from 'react';
import { AlertCircle, X, Copy, Check, Database } from 'lucide-react';
import { APP_EVENTS } from '@/constants/events';
import type { QueryError } from '../../types';

interface ErrorDisplayProps {
  error: string | QueryError;
  onDismiss?: () => void;
  availableNames?: string[];
}

/**
 * Compute Levenshtein distance between two strings
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0) as number[]);

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Find the closest match from available names
 */
function findClosestMatch(name: string, candidates: string[]): string | null {
  if (!candidates.length) return null;
  const lower = name.toLowerCase();
  const maxDist = lower.length <= 3 ? 1 : 2;

  let best: string | null = null;
  let bestDist = Infinity;

  for (const candidate of candidates) {
    const dist = levenshtein(lower, candidate.toLowerCase());
    if (dist <= maxDist && dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

/**
 * Error display component for query errors
 * Shows error message in a styled alert box
 */
export function ErrorDisplay({ error, onDismiss, availableNames }: ErrorDisplayProps) {
  const [copied, setCopied] = useState(false);

  // Extract error message and metadata from string or QueryError object
  const {
    message: errorMessage,
    hint: errorHint,
    statement: errorStatement,
    code: errorCode,
  } = typeof error === 'string' ? { message: error } : error;

  // Try to extract useful information from the error
  const parseError = (errorMessage: string) => {
    // PostgreSQL error patterns
    const pgPatterns = [
      { regex: /relation "([^"]+)"/, message: 'Table' },
      { regex: /column "([^"]+)"/, message: 'Column' },
      { regex: /syntax error at or near/, message: 'Syntax error' },
    ];

    // MongoDB error patterns
    const mongoPatterns = [
      { regex: /\$([a-zA-Z]+)/, message: 'Operator' },
    ];

    // Check for known patterns
    for (const pattern of [...pgPatterns, ...mongoPatterns]) {
      const match = errorMessage.match(pattern.regex);
      if (match) {
        return {
          type: pattern.message,
          detail: match[1] || '',
          message: errorMessage,
        };
      }
    }

    return {
      type: 'Error',
      detail: '',
      message: errorMessage,
    };
  };

  const parsed = parseError(errorMessage);

  const handleCopyError = async () => {
    const text = [
      errorMessage,
      errorCode ? `Error code: ${errorCode}` : '',
      errorHint ? `Hint: ${errorHint}` : '',
    ].filter(Boolean).join('\n');

    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFocusSchema = () => {
    window.dispatchEvent(new CustomEvent(APP_EVENTS.FOCUS_SCHEMA_EXPLORER));
  };

  // "Did you mean?" suggestion
  const lowerError = errorMessage.toLowerCase();
  const isRelationError = lowerError.includes('relation') && lowerError.includes('does not exist');
  const isColumnError = lowerError.includes('column') && lowerError.includes('does not exist');
  const suggestion = (isRelationError || isColumnError) && parsed.detail && availableNames
    ? findClosestMatch(parsed.detail, availableNames)
    : null;

  return (
    <div className="flex flex-col items-center justify-center h-full p-4" role="alert">
      <div className="max-w-2xl w-full">
        <div className="p-4 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0">
              <AlertCircle className="w-5 h-5 text-red-500 dark:text-red-400" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-red-800 dark:text-red-400">
                  Query Error
                </h3>
                {onDismiss && (
                  <button
                    onClick={onDismiss}
                    className="p-0.5 hover:bg-red-200 dark:hover:bg-red-800 rounded transition-colors"
                  >
                    <X className="w-4 h-4 text-red-500 dark:text-red-400" aria-hidden="true" />
                  </button>
                )}
              </div>

              {errorStatement && (
                <p className="text-xs text-red-600 dark:text-red-500 mb-1">
                  {errorStatement}
                </p>
              )}

              {parsed.detail && (
                <p className="text-xs text-red-600 dark:text-red-500 mb-2">
                  {parsed.type}: <span className="font-mono">{parsed.detail}</span>
                </p>
              )}

              <p className="text-xs text-red-700 dark:text-red-400 font-mono bg-red-100 dark:bg-red-900/30 p-2 rounded overflow-x-auto whitespace-pre-wrap">
                {errorMessage}
              </p>

              {/* Error code */}
              {errorCode && (
                <p className="text-xs text-red-600 dark:text-red-500 mt-2">
                  Error code: <span className="font-mono">{errorCode}</span>
                </p>
              )}

              {/* "Did you mean?" suggestion */}
              {suggestion && (
                <div className="mt-3 p-2 bg-blue-50 dark:bg-blue-900/30 rounded border border-blue-200 dark:border-blue-800">
                  <p className="text-xs text-blue-700 dark:text-blue-400">
                    Did you mean <span className="font-mono font-semibold">{suggestion}</span>?
                  </p>
                </div>
              )}

              {/* Hint from QueryError */}
              {errorHint && (
                <div className="mt-3 p-2 bg-red-100 dark:bg-red-900/40 rounded">
                  <p className="text-xs text-red-700 dark:text-red-400">
                    <strong>Hint:</strong> {errorHint}
                  </p>
                </div>
              )}

              {/* Common fixes suggestions (legacy string-based hints) */}
              {!errorHint && lowerError.includes('relation') && (
                <div className="mt-3 p-2 bg-red-100 dark:bg-red-900/40 rounded">
                  <p className="text-xs text-red-700 dark:text-red-400">
                    <strong>Hint:</strong> Check if the table name is correct and exists in your
                    database.
                  </p>
                </div>
              )}

              {!errorHint && lowerError.includes('column') && (
                <div className="mt-3 p-2 bg-red-100 dark:bg-red-900/40 rounded">
                  <p className="text-xs text-red-700 dark:text-red-400">
                    <strong>Hint:</strong> Check the Schema Explorer to see available columns.
                  </p>
                </div>
              )}

              {!errorHint && lowerError.includes('syntax') && (
                <div className="mt-3 p-2 bg-red-100 dark:bg-red-900/40 rounded">
                  <p className="text-xs text-red-700 dark:text-red-400">
                    <strong>Hint:</strong> Check for missing commas, quotes, or keywords.
                  </p>
                </div>
              )}

              {/* Actionable CTAs for relation/column errors */}
              {(isRelationError || isColumnError) && (
                <button
                  onClick={handleFocusSchema}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded transition-colors"
                >
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                  {isRelationError ? 'View available tables' : 'View columns'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            onClick={handleCopyError}
            className="px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors inline-flex items-center gap-1.5"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-green-500" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Error
              </>
            )}
          </button>
          {onDismiss && (
            <button
              onClick={onDismiss}
              className="px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
