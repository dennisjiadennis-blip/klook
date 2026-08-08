export type PriorityLevel = "HIGH" | "MEDIUM" | "NORMAL";

export interface CustomerPriority {
  caseId: string;
  score: number;
  level: PriorityLevel;
  reasons: string[];
}

export interface SupplierMatch {
  supplierId: string;
  score: number;
  reasons: string[];
  responseTime: string;
  completedTours: number;
  rating: number;
  available: boolean;
}
