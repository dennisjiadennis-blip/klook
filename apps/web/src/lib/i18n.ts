import type { Locale } from "@klook/shared";

const dict = {
  en: {
    customerList: "Customer List",
    supplierHub: "Supplier Hub",
    aiSummary: "AI Real-time Summary",
    klookOnly: "Visible only to Klook",
    edit: "Edit AI Summary",
    sendConfirm: "Send to Customer for Confirmation",
    customerChat: "Customer Chat",
    internalChat: "Internal Chat",
    internalOnly: "Visible only to Klook and Supplier",
    assign: "Assign",
    supervise: "Supervise",
    takeControl: "Take Control",
    returnSupplier: "Return to Supplier",
    escalate: "Escalate",
    sendCustomer: "Send to Customer",
    sendInternal: "Send Internally",
    noSupplier: "Unassigned",
    activeCases: "active cases"
  },
  "zh-TW": {
    customerList: "客戶列表",
    supplierHub: "供應商中心",
    aiSummary: "AI 即時摘要",
    klookOnly: "僅 Klook 可見",
    edit: "編輯 AI 摘要",
    sendConfirm: "傳送給客戶確認",
    customerChat: "客戶對話",
    internalChat: "內部對話",
    internalOnly: "僅 Klook 與供應商可見",
    assign: "分派",
    supervise: "監督",
    takeControl: "接管",
    returnSupplier: "交還供應商",
    escalate: "升級處理",
    sendCustomer: "傳送給客戶",
    sendInternal: "內部傳送",
    noSupplier: "未分派",
    activeCases: "個進行中案件"
  }
} as const;

export type TranslationKey = keyof typeof dict.en;
export function t(locale: Locale, key: TranslationKey): string {
  return dict[locale][key];
}
