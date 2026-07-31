import type { AISummary, ConversationTab, Message, Supplier, TourCase, User } from "@klook/shared";

const headers = { "Content-Type": "application/json", "x-user-id": "u-klook-1" };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.code ?? `HTTP_${response.status}`);
  }
  return response.json();
}

export const api = {
  bootstrap: () => request<{user: User; users: User[]; suppliers: Supplier[]; cases: TourCase[]}>("/api/bootstrap"),
  messages: (caseId: string) => request<Message[]>(`/api/cases/${caseId}/messages`),
  summary: (caseId: string) => request<AISummary | null>(`/api/cases/${caseId}/summary`),
  generateSummary: (caseId: string) => request<{summary: AISummary | null; processedMessages: number}>(`/api/cases/${caseId}/summary/generate`, { method: "POST" }),
  sendMessage: (caseId: string, tab: ConversationTab, text: string) =>
    request<Message>(`/api/cases/${caseId}/messages`, {
      method: "POST",
      body: JSON.stringify({ tab, text })
    }),
  sendSummaryToCustomer: (caseId: string, text: string) =>
    request<Message>(`/api/cases/${caseId}/messages`, {
      method: "POST",
      body: JSON.stringify({ tab: "CUSTOMER_CHAT", text, kind: "SUMMARY_TO_CUSTOMER" })
    }),
  sendSummaryToInternal: (caseId: string, text: string) =>
    request<Message>(`/api/cases/${caseId}/messages`, {
      method: "POST",
      body: JSON.stringify({ tab: "INTERNAL_CHAT", text, kind: "SUMMARY_TO_INTERNAL" })
    }),
  assign: (caseId: string, supplierId: string) =>
    request<TourCase>(`/api/cases/${caseId}/assign`, {
      method: "POST",
      body: JSON.stringify({ supplierId })
    }),
  unassign: (caseId: string) => request<TourCase>(`/api/cases/${caseId}/unassign`, { method: "POST" }),
  control: (caseId: string, action: string) =>
    request<TourCase>(`/api/cases/${caseId}/control`, {
      method: "POST",
      body: JSON.stringify({ action })
    }),
  claim: (caseId: string) => request<TourCase>(`/api/cases/${caseId}/claim`, { method: "POST" }),
  release: (caseId: string) => request<TourCase>(`/api/cases/${caseId}/release`, { method: "POST" }),
  updateDetails: (caseId: string, details: { orderNumber: string; tags: string[]; pinnedKlookUserId: string }) =>
    request<TourCase>(`/api/cases/${caseId}/details`, { method: "PATCH", body: JSON.stringify(details) }),
  addNote: (caseId: string, text: string) =>
    request<TourCase>(`/api/cases/${caseId}/notes`, { method: "POST", body: JSON.stringify({ text }) }),
  addSupplier: (details: { name: string; regions: string[]; languages: string[]; specialties: string[]; contactName?: string; contactEmail?: string; contactEmails?: string[] }) =>
    request<Supplier>("/api/suppliers", { method: "POST", body: JSON.stringify(details) }),
  createSupplierInvite: (supplierId: string) => request<Supplier>(`/api/suppliers/${supplierId}/invite`, { method: "POST" }),
  supplierInvitation: (token: string) => request<{supplierName: string; contactName: string; contactEmail: string; status: string}>(`/api/supplier-invitations/${token}`),
  acceptSupplierInvitation: (token: string, details: {name: string; email: string}) =>
    request<{supplier: Supplier; user: User}>(`/api/supplier-invitations/${token}/accept`, { method: "POST", body: JSON.stringify(details) }),
  saveSummary: (caseId: string, manualSummary: string) =>
    request<AISummary>(`/api/cases/${caseId}/summary`, {
      method: "PUT",
      body: JSON.stringify({ manualSummary })
    })
};
