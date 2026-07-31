export type Locale = "en" | "zh-TW";
export type UserRole = "KLOOK_AGENT" | "KLOOK_SUPERVISOR" | "SUPPLIER_STAFF";
export type Channel = "WHATSAPP" | "LINE" | "WECHAT" | "TELEGRAM" | "WEBCHAT";
export type ConversationTab = "CUSTOMER_CHAT" | "INTERNAL_CHAT";

export type CaseStatus =
  | "NEW_INQUIRY"
  | "KLOOK_REVIEWING"
  | "SUPPLIER_ASSIGNED"
  | "SUPPLIER_REVIEWING"
  | "QUOTATION_PREPARATION"
  | "WAITING_FOR_CUSTOMER"
  | "BOOKED"
  | "ESCALATED";

export type ControlState =
  | "KLOOK_HANDLING"
  | "SUPPLIER_HANDLING"
  | "KLOOK_SUPERVISING"
  | "KLOOK_TAKEN_CONTROL"
  | "ESCALATED";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  supplierId?: string;
  locale: Locale;
}

export interface Supplier {
  id: string;
  name: string;
  regions: string[];
  languages: string[];
  specialties: string[];
  online: boolean;
  activeCases: number;
  lastActivity: string;
  contactName?: string;
  contactEmail?: string;
  contactEmails?: string[];
  inviteToken?: string;
  connectionStatus?: "NOT_INVITED" | "INVITED" | "CONNECTED";
  connectedUserId?: string;
}

export interface TourCase {
  id: string;
  caseNumber: string;
  orderNumber?: string;
  customerName: string;
  destination: string;
  travelDate: string;
  travelers: number;
  budget?: string;
  language: string;
  status: CaseStatus;
  channel: Channel;
  assignedSupplierId?: string;
  assignedKlookUserId: string;
  claimedByUserId?: string;
  claimedByUserName?: string;
  claimedAt?: string;
  pinnedKlookUserId?: string;
  tags: string[];
  notes: CaseNote[];
  controlState: ControlState;
  unread: number;
  publicUnread?: number;
  internalUnread?: number;
  commercialUnread?: number;
  connectedAt?: string;
  lastCustomerMessageAt?: string;
  contactState?: "ACTIVE" | "PUBLIC_POOL";
  lastMessage: string;
  lastActivity: string;
  urgent?: boolean;
}

export interface CaseNote {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface Message {
  id: string;
  caseId: string;
  tab: ConversationTab;
  senderId: string;
  senderName: string;
  senderRole: UserRole | "CUSTOMER";
  text: string;
  kind?: "CHAT" | "SUMMARY_TO_CUSTOMER" | "SUMMARY_TO_INTERNAL";
  createdAt: string;
}

export interface AISummary {
  caseId: string;
  destination: string;
  travelDate: string;
  travelers: number;
  budget: string;
  language: string;
  interests: string[];
  mustVisit: string[];
  specialRequests: string[];
  openQuestions: string[];
  lastChanges?: SummaryChange[];
  evidence?: SummaryEvidence[];
  manualSummary?: string;
  manuallyEditedAt?: string;
  manuallyEditedBy?: string;
  manualEdits?: ManualSummaryEdit[];
  updatedAt: string;
}

export interface ManualSummaryEdit {
  id: string;
  text: string;
  editedAt: string;
  editedBy: string;
}

export interface SummaryChange {
  field: string;
  previousValue?: string;
  currentValue: string;
  status: "CONFIRMED" | "PREFERENCE" | "DISCUSSING" | "CANCELLED";
  messageId: string;
  changedAt: string;
}

export interface SummaryEvidence {
  field: string;
  value: string;
  messageId: string;
  quote: string;
  createdAt: string;
}
