export interface DatabaseHealthStatus {
  healthy: boolean;
  latencyMs: number;
}

export interface IDatabaseHealthIndicator {
  isHealthy(): Promise<boolean>;
  checkHealth?(): Promise<DatabaseHealthStatus>;
}
