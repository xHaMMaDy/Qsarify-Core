import fs from 'fs';
import path from 'path';
import { sanitizeTelemetryText, sanitizeTelemetryUrl, sanitizeTelemetryValue } from './telemetry';

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  category: 'frontend' | 'backend' | 'api' | 'tuning' | 'training';
  message: string;
  data?: any;
  stack?: string;
}

class Logger {
  private logsDir: string;

  constructor() {
    this.logsDir = path.join(process.cwd(), 'logs');
    this.ensureLogDirectories();
  }

  private ensureLogDirectories() {
    const dirs = ['frontend', 'backend', 'errors', 'debug'];
    dirs.forEach(dir => {
      const dirPath = path.join(this.logsDir, dir);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
    });
  }

  private getLogFileName(category: string, level: string): string {
    const date = new Date().toISOString().split('T')[0];
    return `${category}-${level}-${date}.log`;
  }

  private getLogFilePath(category: string, level: string): string {
    const subDir = level === 'error' ? 'errors' : 
                   category === 'frontend' ? 'frontend' :
                   category === 'backend' ? 'backend' : 'debug';
    return path.join(this.logsDir, subDir, this.getLogFileName(category, level));
  }

  private formatLogEntry(entry: LogEntry): string {
    const { timestamp, level, category, message, data, stack } = entry;
    let logLine = `[${timestamp}] [${level.toUpperCase()}] [${category}] ${message}`;
    
    if (data) {
      logLine += `\nData: ${JSON.stringify(data, null, 2)}`;
    }
    
    if (stack) {
      logLine += `\nStack: ${stack}`;
    }
    
    return logLine + '\n\n';
  }

  private writeToFile(entry: LogEntry) {
    try {
      const filePath = this.getLogFilePath(entry.category, entry.level);
      const logContent = this.formatLogEntry(entry);
      
      fs.appendFileSync(filePath, logContent, 'utf8');
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  log(level: LogEntry['level'], category: LogEntry['category'], message: string, data?: any, stack?: string) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      message: sanitizeTelemetryText(message),
      data: sanitizeTelemetryValue(data),
      stack: stack ? sanitizeTelemetryText(stack, 1000) : undefined
    };

    // Write to file
    this.writeToFile(entry);
    
    // Also log to console for development
    const consoleMethod = level === 'error' ? console.error : 
                         level === 'warn' ? console.warn : console.log;
    // Console output must use the same sanitized payload written to disk.
    // The previous implementation wrote raw values here even though the file
    // sink was redacted, which could expose tokens, SMILES, or training data
    // in hosted runtime logs.
    consoleMethod(`[${entry.category}] ${entry.message}`, entry.data ?? '');
  }

  info(category: LogEntry['category'], message: string, data?: any) {
    this.log('info', category, message, data);
  }

  warn(category: LogEntry['category'], message: string, data?: any) {
    this.log('warn', category, message, data);
  }

  error(category: LogEntry['category'], message: string, error?: Error | any, data?: any) {
    const stack = error instanceof Error ? error.stack : undefined;
    const errorData = error instanceof Error ? { name: error.name, message: error.message } : error;
    this.log('error', category, message, { ...errorData, ...data }, stack);
  }

  debug(category: LogEntry['category'], message: string, data?: any) {
    this.log('debug', category, message, data);
  }

  // Method to capture and log unhandled errors
  captureError(error: Error, category: LogEntry['category'] = 'frontend', context?: string) {
    const message = context ? `${context}: ${error.message}` : error.message;
    this.error(category, message, error);
  }

  // Method to log API calls and responses
  logApiCall(method: string, url: string, status?: number, responseTime?: number, error?: any) {
    const message = `${method} ${url} ${status ? `- ${status}` : '- Failed'}`;
    const data = {
      method,
      url: sanitizeTelemetryUrl(url) || '',
      status,
      responseTime: responseTime ? `${responseTime}ms` : undefined,
      error: error ? (error instanceof Error ? error.message : error) : undefined
    };

    if (error || (status && status >= 400)) {
      this.error('api', message, error, data);
    } else {
      this.info('api', message, data);
    }
  }

  // Method to log tuning process steps
  logTuningStep(step: string, status: 'started' | 'completed' | 'failed', data?: any, error?: any) {
    const message = `Tuning ${step} - ${status}`;
    
    if (status === 'failed' && error) {
      this.error('tuning', message, error, data);
    } else {
      this.info('tuning', message, data);
    }
  }

  // Method to get log file paths for reference
  getLogPaths(): { [key: string]: string } {
    const date = new Date().toISOString().split('T')[0];
    return {
      frontendInfo: this.getLogFilePath('frontend', 'info'),
      frontendError: this.getLogFilePath('frontend', 'error'),
      backendInfo: this.getLogFilePath('backend', 'info'),
      backendError: this.getLogFilePath('backend', 'error'),
      apiInfo: this.getLogFilePath('api', 'info'),
      apiError: this.getLogFilePath('api', 'error'),
      tuningInfo: this.getLogFilePath('tuning', 'info'),
      tuningError: this.getLogFilePath('tuning', 'error'),
      debugLog: this.getLogFilePath('debug', 'debug')
    };
  }
}

// Create singleton instance
const logger = new Logger();

export default logger;

// Export convenience functions
export const logInfo = (category: LogEntry['category'], message: string, data?: any) => 
  logger.info(category, message, data);

export const logWarn = (category: LogEntry['category'], message: string, data?: any) => 
  logger.warn(category, message, data);

export const logError = (category: LogEntry['category'], message: string, error?: Error | any, data?: any) => 
  logger.error(category, message, error, data);

export const logDebug = (category: LogEntry['category'], message: string, data?: any) => 
  logger.debug(category, message, data);

export const logApiCall = (method: string, url: string, status?: number, responseTime?: number, error?: any) => 
  logger.logApiCall(method, url, status, responseTime, error);

export const logTuningStep = (step: string, status: 'started' | 'completed' | 'failed', data?: any, error?: any) => 
  logger.logTuningStep(step, status, data, error);

export const captureError = (error: Error, category: LogEntry['category'] = 'frontend', context?: string) => 
  logger.captureError(error, category, context);

export const getLogPaths = () => logger.getLogPaths();
