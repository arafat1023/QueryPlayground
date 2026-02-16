import { useState, useCallback, useRef, useEffect } from 'react';
import { usePostgres } from './usePostgres';
import { useMongoDB } from './useMongoDB';
import { useUIStore } from '../store/uiStore';
import { useHistoryStore } from '../store/historyStore';
import type { QueryResult, QueryError } from '../types';

export interface UseQueryExecutionOptions {
  onSuccess?: (result: QueryResult) => void;
  onError?: (error: string) => void;
}

export interface UseQueryExecutionReturn {
  executeQuery: (query: string) => Promise<QueryResult | null>;
  cancelQuery: () => void;
  isRunning: boolean;
  lastResult: QueryResult | null;
  clearResult: () => void;
}

const MIN_EXECUTION_INTERVAL = 300; // Minimum time between executions in ms

/**
 * Split PostgreSQL query into multiple statements
 * Handles quoted strings and comments properly
 */
function splitPostgresStatements(query: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inQuote = false;
  let quoteChar = '"';
  let inLineComment = false;
  let inBlockComment = false;
  let prevChar = '';

  for (let i = 0; i < query.length; i++) {
    const char = query[i];

    // Handle line comments (--)
    if (!inQuote && !inBlockComment && char === '-' && prevChar === '-') {
      inLineComment = true;
      current = current.slice(0, -1); // Remove the previous dash
      continue;
    }

    // End line comment on newline
    if (inLineComment && char === '\n') {
      inLineComment = false;
      current += char;
      prevChar = char;
      continue;
    }

    // Skip content in line comments
    if (inLineComment) {
      current += char;
      prevChar = char;
      continue;
    }

    // Handle block comments (/* */)
    if (!inQuote && char === '*' && prevChar === '/') {
      inBlockComment = true;
      current = current.slice(0, -1); // Remove the previous slash
      prevChar = char;
      continue;
    }

    if (inBlockComment && char === '/' && prevChar === '*') {
      inBlockComment = false;
      prevChar = char;
      continue;
    }

    // Skip content in block comments
    if (inBlockComment) {
      current += char;
      prevChar = char;
      continue;
    }

    // Handle quote toggling (single and double quotes)
    if ((char === '"' || char === "'") && prevChar !== '\\') {
      if (!inQuote) {
        inQuote = true;
        quoteChar = char;
      } else if (char === quoteChar) {
        inQuote = false;
      }
    }

    // Split on semicolon if not in quote or comment
    if (char === ';' && !inQuote && !inLineComment && !inBlockComment) {
      const stmt = current.trim();
      if (stmt) statements.push(stmt);
      current = '';
      prevChar = char;
      continue;
    }

    current += char;
    prevChar = char;
  }

  // Add last statement
  const lastStmt = current.trim();
  if (lastStmt) statements.push(lastStmt);

  return statements;
}

/**
 * Format error into user-friendly QueryError
 */
function formatError(error: unknown): QueryError {
  const errorMessage = error instanceof Error ? error.message : String(error);

  // Check for PostgreSQL error codes
  const codeMatch = errorMessage.match(/^([A-Z0-9]{5}):/);
  const code = codeMatch ? codeMatch[1] : undefined;

  // Extract line/column info if available
  const lineMatch = errorMessage.match(/line (\d+)/);
  const line = lineMatch ? parseInt(lineMatch[1], 10) : undefined;

  const hint = getHintFromError(errorMessage);

  return {
    message: errorMessage,
    code,
    line,
    hint,
  };
}

/**
 * Get helpful hints based on error message
 */
function getHintFromError(errorMessage: string): string | undefined {
  const lowerError = errorMessage.toLowerCase();

  // PostgreSQL patterns
  if (lowerError.includes('syntax error')) {
    return 'Check for typos, missing keywords, or incorrect punctuation';
  }
  if (lowerError.includes('relation') && lowerError.includes('does not exist')) {
    return 'Make sure the table name is correct and the table has been created';
  }
  if (lowerError.includes('column') && lowerError.includes('does not exist')) {
    return 'Check that the column name is spelled correctly';
  }
  if (lowerError.includes('division by zero')) {
    return 'Ensure the denominator is not zero';
  }
  if (lowerError.includes('unique constraint') || lowerError.includes('duplicate key')) {
    return 'A record with this value already exists';
  }
  if (lowerError.includes('foreign key constraint')) {
    return 'The referenced record does not exist';
  }
  if (lowerError.includes('invalid input syntax')) {
    return 'Check that your data types match the expected format';
  }
  if (lowerError.includes('null value') && lowerError.includes('not-null') || lowerError.includes('not null')) {
    return 'A NOT NULL column is missing a value';
  }
  if (lowerError.includes('value too long')) {
    return 'Input exceeds the column\'s maximum length';
  }
  if (lowerError.includes('permission denied')) {
    return 'You don\'t have permission for this operation';
  }
  if (lowerError.includes('out of range')) {
    return 'Value is outside the allowed range for this data type';
  }
  if (lowerError.includes('cannot cast') || lowerError.includes('cannot coerce')) {
    return 'Type mismatch — check that your data types are compatible';
  }
  if (lowerError.includes('ambiguous column')) {
    return 'Qualify the column with its table name (e.g., table.column)';
  }
  if (lowerError.includes('group by') || (lowerError.includes('must appear in') && lowerError.includes('aggregate'))) {
    return 'Non-aggregated columns must appear in GROUP BY';
  }
  if (lowerError.includes('deadlock')) {
    return 'A deadlock occurred. Try running the query again';
  }

  // MongoDB patterns
  if (lowerError.includes('unknown top level operator')) {
    return 'MongoDB operators start with $ (e.g., $match, $eq)';
  }
  if (lowerError.includes('unrecognized pipeline stage')) {
    return 'Valid pipeline stages: $match, $group, $sort, $project, $limit';
  }
  if (lowerError.includes('expression not allowed')) {
    return 'This expression is not valid in the current context';
  }

  return undefined;
}

/**
 * Check if query is empty or whitespace only
 */
function isEmptyQuery(query: string): boolean {
  return !query || query.trim().length === 0;
}

/**
 * Unified query execution hook
 * Handles routing to correct database, multi-statement queries, and error handling
 */
export function useQueryExecution(
  options: UseQueryExecutionOptions = {}
): UseQueryExecutionReturn {
  const { executeQuery: executePgQuery } = usePostgres();
  const { executeQuery: executeMongoQuery } = useMongoDB();
  const { activeDatabase } = useUIStore();
  const addHistory = useHistoryStore((state) => state.addHistory);

  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState<QueryResult | null>(null);

  // Use ref for concurrency check to avoid dependency in useCallback
  const isRunningRef = useRef(false);
  const cancelledRef = useRef(false);
  // Keep options in a ref to avoid dependency on callbacks
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Track last execution time for debouncing
  const lastExecutionTime = useRef(0);

  /**
   * Execute PostgreSQL multi-statement query
   */
  const executePostgresStatements = useCallback(
    async (query: string): Promise<QueryResult> => {
      const statements = splitPostgresStatements(query);

      if (statements.length === 0) {
        return {
          success: false,
          error: {
            message: 'Empty query',
            hint: 'Please enter a SQL query',
          },
          executionTime: 0,
        };
      }

      let lastResult: QueryResult | null = null;
      const startTime = performance.now();

      try {
        // Execute statements sequentially
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          const result = await executePgQuery(statement);

          if (!result.success) {
            // Return error with statement context
            return {
              success: false,
              error: {
                ...formatError(result.error),
                statement: `Statement ${i + 1} of ${statements.length}`,
              },
              executionTime: performance.now() - startTime,
              statementCount: statements.length,
            };
          }

          lastResult = {
            ...result,
            statementCount: statements.length,
          };
        }

        return (
          lastResult || {
            success: true,
            executionTime: performance.now() - startTime,
            statementCount: statements.length,
          }
        );
      } catch (error) {
        return {
          success: false,
          error: formatError(error),
          executionTime: performance.now() - startTime,
          statementCount: statements.length,
        };
      }
    },
    [executePgQuery]
  );

  /**
   * Execute MongoDB query
   */
  const executeMongoStatement = useCallback(
    async (query: string): Promise<QueryResult> => {
      try {
        const result = await executeMongoQuery(query);

        if (!result.success) {
          return {
            success: false,
            error: formatError(result.error),
            executionTime: result.executionTime,
          };
        }

        // Transform Mongo result to match QueryResult format
        return {
          success: true,
          rows: result.data,
          rowCount: result.count,
          executionTime: result.executionTime,
        };
      } catch (error) {
        return {
          success: false,
          error: formatError(error),
          executionTime: 0,
        };
      }
    },
    [executeMongoQuery]
  );

  /**
   * Cancel a running query
   */
  const cancelQuery = useCallback(() => {
    if (isRunningRef.current) {
      cancelledRef.current = true;
      isRunningRef.current = false;
      setIsRunning(false);
      setLastResult({
        success: false,
        error: { message: 'Query cancelled by user' },
        executionTime: 0,
      });
    }
  }, []);

  /**
   * Main execute query function with debouncing
   */
  const executeQuery = useCallback(
    async (query: string): Promise<QueryResult | null> => {
      // Prevent concurrent executions
      if (isRunningRef.current) {
        console.warn('[useQueryExecution] Query already executing, skipping');
        return lastResult;
      }

      // Debounce rapid executions
      const now = Date.now();
      if (now - lastExecutionTime.current < MIN_EXECUTION_INTERVAL) {
        console.warn(
          `[useQueryExecution] Query executed too quickly (debouncing ${MIN_EXECUTION_INTERVAL}ms)`
        );
        return lastResult;
      }

      // Check for empty query
      if (isEmptyQuery(query)) {
        const emptyError: QueryResult = {
          success: false,
          error: {
            message: 'Empty query',
            hint: 'Please enter a query to execute',
          },
          executionTime: 0,
        };
        optionsRef.current.onError?.('Empty query - please enter a query to execute');
        return emptyError;
      }

      isRunningRef.current = true;
      cancelledRef.current = false;
      setIsRunning(true);
      lastExecutionTime.current = now;

      try {
        let result: QueryResult;

        // Route to correct database
        if (activeDatabase === 'postgresql') {
          result = await executePostgresStatements(query);
        } else {
          result = await executeMongoStatement(query);
        }

        // If cancelled while running, discard result
        if (cancelledRef.current) {
          return lastResult;
        }

        setLastResult(result);

        addHistory({
          query,
          database: activeDatabase,
          success: result.success,
        });

        // Handle callbacks using ref
        if (result.success) {
          optionsRef.current.onSuccess?.(result);
        } else {
          const errorMessage =
            typeof result.error === 'string' ? result.error : result.error?.message || 'Unknown error';
          optionsRef.current.onError?.(errorMessage);
        }

        return result;
      } finally {
        if (!cancelledRef.current) {
          isRunningRef.current = false;
          setIsRunning(false);
        }
      }
    },
    [executePostgresStatements, executeMongoStatement, activeDatabase, lastResult, addHistory]
  );

  const clearResult = useCallback(() => {
    setLastResult(null);
  }, []);

  return {
    executeQuery,
    cancelQuery,
    isRunning,
    lastResult,
    clearResult,
  };
}
