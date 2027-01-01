export interface AuditLogEntry {
  userId: number;
  action: string;
  description: string;
  ipAddress?: string | null | undefined;
}

export interface IAuditLogger {
  log(entry: AuditLogEntry): Promise<void>;
}
