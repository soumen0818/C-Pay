export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  NONE = 4,
}

// In production, only log ERRORs. In development, log everything.
const CURRENT_LOG_LEVEL = typeof __DEV__ !== 'undefined' && __DEV__ ? LogLevel.DEBUG : LogLevel.ERROR;

// Only static messages and known error classes may reach the console.
// SDK errors can carry request bodies, credentials and user input.
function safeArgs(message: string, cause?: unknown): string[] {
  if (cause === undefined) return [message];
  if (cause instanceof TypeError) return [message, 'TypeError'];
  if (cause instanceof SyntaxError) return [message, 'SyntaxError'];
  if (cause instanceof RangeError) return [message, 'RangeError'];
  return [message, 'Error'];
}

export const Logger = {
  debug: (message: string, cause?: unknown) => {
    if (CURRENT_LOG_LEVEL <= LogLevel.DEBUG) {
      console.debug(...safeArgs(message, cause));
    }
  },
  info: (message: string, cause?: unknown) => {
    if (CURRENT_LOG_LEVEL <= LogLevel.INFO) {
      console.info(...safeArgs(message, cause));
    }
  },
  warn: (message: string, cause?: unknown) => {
    if (CURRENT_LOG_LEVEL <= LogLevel.WARN) {
      console.warn(...safeArgs(message, cause));
    }
  },
  error: (message: string, cause?: unknown) => {
    if (CURRENT_LOG_LEVEL <= LogLevel.ERROR) {
      console.error(...safeArgs(message, cause));
    }
  },
};
