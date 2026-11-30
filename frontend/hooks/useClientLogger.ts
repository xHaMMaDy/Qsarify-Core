'use client';

import { useEffect, useCallback } from 'react';
import { sanitizeTelemetryText, sanitizeTelemetryUrl, sanitizeTelemetryValue } from '@/lib/utils/telemetry';

interface ClientLogEntry {
  timestamp: string;
  level: 'log' | 'warn' | 'error' | 'info' | 'debug';
  category: 'frontend' | 'api' | 'tuning' | 'training' | 'ui';
  message: string;
  data?: any;
  stack?: string;
  url?: string;
  userAgent?: string;
}

class ClientLogger {
  private logs: ClientLogEntry[] = [];
  private maxLogs = 1000; // Keep last 1000 logs in memory

  constructor() {
    this.setupGlobalErrorHandlers();
    this.interceptConsole();
  }

  // Safe stringify that handles circular references and other errors
  private safeStringify(obj: any, indent = 2): string {
    try {
      return JSON.stringify(sanitizeTelemetryValue(obj), null, indent);
    } catch (e) {
      return '[Unserializable telemetry]';
    }
  }

  private setupGlobalErrorHandlers() {
    // Handle unhandled JavaScript errors
    window.addEventListener('error', (event) => {
      this.captureError({
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error
      });
    });

    // Handle unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      this.captureError({
        message: `Unhandled Promise Rejection: ${event.reason}`,
        error: event.reason
      });
    });
  }

  private interceptConsole() {
    const originalConsole = {
      log: console.log,
      warn: console.warn,
      error: console.error,
      info: console.info,
      debug: console.debug
    };

    // Intercept console methods
    ['log', 'warn', 'error', 'info', 'debug'].forEach((method) => {
      (console as any)[method] = (...args: any[]) => {
        // Call original console method
        (originalConsole as any)[method](...args);
        
        // Log to our system
        this.addLog({
          level: method as any,
          category: 'frontend',
          message: args.map(arg => 
            typeof arg === 'object' ? this.safeStringify(arg, 2) : String(arg)
          ).join(' '),
          data: args.length > 1 ? args.slice(1) : undefined
        });
      };
    });
  }

  addLog(entry: Omit<ClientLogEntry, 'timestamp' | 'url' | 'userAgent'>) {
    const logEntry: ClientLogEntry = {
      ...entry,
      message: sanitizeTelemetryText(entry.message),
      data: sanitizeTelemetryValue(entry.data),
      stack: entry.stack ? sanitizeTelemetryText(entry.stack, 1000) : undefined,
      timestamp: new Date().toISOString(),
      url: sanitizeTelemetryUrl(window.location.href),
      userAgent: navigator.userAgent
    };

    this.logs.push(logEntry);
    
    // Keep only the last maxLogs entries
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }

    // Send to server for persistent storage
    this.sendToServer(logEntry);
  }

  private async sendToServer(entry: ClientLogEntry) {
    try {
      await fetch('/api/logs/client', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(entry),
      });
    } catch (error) {
      // Silently fail to avoid infinite loops
      // Store in localStorage as fallback
      this.storeInLocalStorage(entry);
    }
  }

  private storeInLocalStorage(entry: ClientLogEntry) {
    try {
      const stored = localStorage.getItem('clientLogs') || '[]';
      const logs = JSON.parse(stored);
      logs.push(entry);
      
      // Keep only last 100 logs in localStorage
      if (logs.length > 100) {
        logs.splice(0, logs.length - 100);
      }
      
      localStorage.setItem('clientLogs', JSON.stringify(logs));
    } catch (error) {
      // localStorage might be full or unavailable
    }
  }

  captureError(errorInfo: {
    message: string;
    filename?: string;
    lineno?: number;
    colno?: number;
    error?: Error;
  }) {
    this.addLog({
      level: 'error',
      category: 'frontend',
      message: errorInfo.message,
      data: {
        filename: errorInfo.filename,
        line: errorInfo.lineno,
        column: errorInfo.colno
      },
      stack: errorInfo.error?.stack
    });
  }

  logApiCall(
    methodOrPayload:
      | string
      | {
          method?: string
          endpoint?: string
          url?: string
          status?: number
          duration?: number
          responseTime?: number
          timestamp?: string
          error?: any
          type?: "request" | "success" | "error"
        },
    url?: string,
    status?: number,
    responseTime?: number,
    error?: any,
  ) {
    const payload =
      typeof methodOrPayload === "string"
        ? {
            method: methodOrPayload,
            url: url || "",
            status,
            responseTime,
            error,
          }
        : {
            method: methodOrPayload.method || "GET",
            url: methodOrPayload.endpoint || methodOrPayload.url || "",
            status: methodOrPayload.status,
            responseTime: methodOrPayload.responseTime ?? methodOrPayload.duration,
            error: methodOrPayload.error,
          }

    const method = payload.method
    const requestUrl = payload.url
    const requestStatus = payload.status
    const requestTime = payload.responseTime
    const requestError = payload.error

    const message = `${method} ${requestUrl} ${requestStatus ? `- ${requestStatus}` : '- Failed'}`;
    const data = {
      method,
      url: requestUrl,
      status: requestStatus,
      responseTime: requestTime ? `${requestTime}ms` : undefined,
      error: requestError ? (requestError instanceof Error ? requestError.message : requestError) : undefined
    };

    this.addLog({
      level: requestError || (requestStatus && requestStatus >= 400) ? 'error' : 'info',
      category: 'api',
      message,
      data
    });
  }

  logTuningStep(
    stepOrPayload:
      | string
      | {
          step: string
          status?: 'started' | 'completed' | 'failed'
          error?: any
          [key: string]: any
        },
    status?: 'started' | 'completed' | 'failed',
    data?: any,
    error?: any,
  ) {
    const payload =
      typeof stepOrPayload === "string"
        ? { step: stepOrPayload, status, data, error }
        : {
            step: stepOrPayload.step,
            status: stepOrPayload.status,
            data: stepOrPayload,
            error: stepOrPayload.error,
          }

    const resolvedStatus: 'started' | 'completed' | 'failed' =
      payload.status || (payload.error ? 'failed' : 'started')
    const message = `Tuning ${payload.step} - ${resolvedStatus}`;

    this.addLog({
      level: resolvedStatus === 'failed' ? 'error' : 'info',
      category: 'tuning',
      message,
      data: payload.data,
      stack: payload.error instanceof Error ? payload.error.stack : undefined
    });
  }

  logUserAction(
    actionOrPayload: string | { action: string; component?: string; details?: any; data?: any; [key: string]: any },
    component?: string,
    data?: any,
  ) {
    const payload =
      typeof actionOrPayload === "string"
        ? { action: actionOrPayload, component: component || "UI", data }
        : {
            action: actionOrPayload.action,
            component: actionOrPayload.component || "UI",
            data: actionOrPayload.details ?? actionOrPayload.data ?? actionOrPayload,
          }

    this.addLog({
      level: 'info',
      category: 'ui',
      message: `User ${payload.action} in ${payload.component}`,
      data: payload.data
    });
  }

  getLogs(): ClientLogEntry[] {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
    localStorage.removeItem('clientLogs');
  }

  exportLogs(): string {
    return JSON.stringify(this.logs, null, 2);
  }

  // Method to download logs as a file
  downloadLogs() {
    const logsJson = this.exportLogs();
    const blob = new Blob([logsJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `client-logs-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

// Create singleton instance
let clientLogger: ClientLogger | null = null;
const CLIENT_TELEMETRY_ENABLED = process.env.NEXT_PUBLIC_ENABLE_CLIENT_TELEMETRY === 'true';

if (typeof window !== 'undefined' && CLIENT_TELEMETRY_ENABLED) {
  clientLogger = new ClientLogger();
}

export const useClientLogger = () => {
  const logInfo = useCallback((category: ClientLogEntry['category'], message: string, data?: any) => {
    clientLogger?.addLog({ level: 'info', category, message, data });
  }, []);

  const logWarn = useCallback((category: ClientLogEntry['category'], message: string, data?: any) => {
    clientLogger?.addLog({ level: 'warn', category, message, data });
  }, []);

  const logError = useCallback((category: ClientLogEntry['category'], message: string, error?: Error | any, data?: any) => {
    const stack = error instanceof Error ? error.stack : undefined;
    const errorData = error instanceof Error ? { name: error.name, message: error.message } : error;
    clientLogger?.addLog({ 
      level: 'error', 
      category, 
      message, 
      data: { ...errorData, ...data }, 
      stack 
    });
  }, []);

  const logApiCall = useCallback((
    methodOrPayload:
      | string
      | {
          method?: string
          endpoint?: string
          url?: string
          status?: number
          duration?: number
          responseTime?: number
          timestamp?: string
          error?: any
          type?: "request" | "success" | "error"
        },
    url?: string,
    status?: number,
    responseTime?: number,
    error?: any,
  ) => {
    clientLogger?.logApiCall(methodOrPayload, url, status, responseTime, error);
  }, []);

  const logTuningStep = useCallback((
    stepOrPayload:
      | string
      | {
          step: string
          status?: 'started' | 'completed' | 'failed'
          error?: any
          [key: string]: any
        },
    status?: 'started' | 'completed' | 'failed',
    data?: any,
    error?: any,
  ) => {
    clientLogger?.logTuningStep(stepOrPayload, status, data, error);
  }, []);

  const logUserAction = useCallback((
    actionOrPayload: string | { action: string; component?: string; details?: any; data?: any; [key: string]: any },
    component?: string,
    data?: any,
  ) => {
    clientLogger?.logUserAction(actionOrPayload, component, data);
  }, []);

  const getLogs = useCallback(() => {
    return clientLogger?.getLogs() || [];
  }, []);

  const clearLogs = useCallback(() => {
    clientLogger?.clearLogs();
  }, []);

  const downloadLogs = useCallback(() => {
    clientLogger?.downloadLogs();
  }, []);

  const exportLogs = useCallback(() => {
    return clientLogger?.exportLogs() || '[]';
  }, []);

  return {
    logInfo,
    logWarn,
    logError,
    logApiCall,
    logTuningStep,
    logUserAction,
    getLogs,
    clearLogs,
    downloadLogs,
    exportLogs
  };
};

export default clientLogger;
