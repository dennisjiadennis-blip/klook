import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { io } from "socket.io-client";
import { AlertCircle, AlertTriangle, ArrowLeft, Bot, CheckCircle2, ChevronDown, ChevronUp, Eye, FileText, Globe2, LockKeyhole, MessageCircle, Paperclip, Pause, Play, Send, Sparkles, StickyNote, UnlockKeyhole, Users, X } from "lucide-react";
import type { AISummary, ConversationTab, Locale, Message, Supplier, TourCase, User } from "@klook/shared";
import { api } from "./lib/api";
import { t } from "./lib/i18n";
import { CustomerList } from "./components/CustomerList";
import { SupplierHub } from "./components/SupplierHub";
import { SupplierDirectConversation } from "./components/SupplierDirectConversation";
import { mockCustomerPriorities, mockSupplierMatches } from "./features/rfq/mockApi";
import type { CustomerPriority, SupplierMatch } from "./features/rfq/types";
import "./styles/app.css";

const socket = io("http://localhost:4000");
const supplierColors = ["#ff8738", "#43a5d5", "#8b6bdc", "#42a66b", "#d05f8d", "#d5a438"];
const intakeTopics = [
  { id: "destination", label: "Destination", question: "Which destination or destinations should this trip cover?", answer: "Tokyo and the Mt. Fuji area" },
  { id: "travelers", label: "Traveler count", question: "How many people are traveling? Please include the number of adults and children.", answer: "4 travelers · 2 adults and 2 children" },
  { id: "days", label: "Trip length", question: "How many days should Klook plan for this trip?", answer: "6 days" },
  { id: "transport", label: "Transport", question: "Should we plan a private vehicle, public transport, or a combination of both?", answer: "Private vehicle for the main travel days" },
  { id: "hotel", label: "Hotel arrangement", question: "Will you arrange the hotel yourself, or would you like Klook to include the hotel arrangement?", answer: "Please let Klook arrange the hotel" }
];

function supplierColor(supplierId?: string) {
  if (!supplierId) return "#9aa4ad";
  const numericPart = Number(supplierId.replace(/\D/g, ""));
  return supplierColors[Number.isFinite(numericPart) && numericPart > 0 ? (numericPart - 1) % supplierColors.length : 0];
}

function formatWaitingTime(startAt: string | undefined, now: number) {
  if (!startAt) return "00:00:00";
  const totalSeconds = Math.max(0, Math.floor((now - new Date(startAt).getTime()) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":");
}

function summaryToText(summary: AISummary, locale: Locale) {
  const labels = locale === "zh-TW"
    ? { destination: "目的地", date: "日期", travelers: "人數", budget: "預算", language: "語言", interests: "興趣", places: "提及地點", requests: "其他需求" }
    : { destination: "Destination", date: "Travel date", travelers: "Travelers", budget: "Budget", language: "Language", interests: "Interests", places: "Mentioned places", requests: "Other requests" };
  return [
    summary.destination && `${labels.destination}: ${summary.destination}`,
    summary.travelDate && `${labels.date}: ${summary.travelDate}`,
    summary.travelers > 0 && `${labels.travelers}: ${summary.travelers}`,
    summary.budget && `${labels.budget}: ${summary.budget}`,
    summary.language && `${labels.language}: ${summary.language}`,
    summary.interests.length > 0 && `${labels.interests}: ${summary.interests.join(" · ")}`,
    summary.mustVisit.length > 0 && `${labels.places}: ${summary.mustVisit.join(" · ")}`,
    summary.specialRequests.length > 0 && `${labels.requests}: ${summary.specialRequests.join(" · ")}`
  ].filter(Boolean).join("\n");
}

export default function App() {
  const customerMessagesRef = useRef<HTMLDivElement>(null);
  const [locale, setLocale] = useState<Locale>("en");
  const [user, setUser] = useState<User | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [cases, setCases] = useState<TourCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [supervisedSupplierId, setSupervisedSupplierId] = useState<string>("");
  const [tab, setTab] = useState<ConversationTab>("CUSTOMER_CHAT");
  const [customerImConnected, setCustomerImConnected] = useState(true);
  const [messages, setMessages] = useState<Message[]>([]);
  const [summary, setSummary] = useState<AISummary | null>(null);
  const [draft, setDraft] = useState("");
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState("");
  const [caseError, setCaseError] = useState("");
  const [bindingOrderNumber, setBindingOrderNumber] = useState(false);
  const [orderNumberDraft, setOrderNumberDraft] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [supplierNameDraft, setSupplierNameDraft] = useState("");
  const [supplierRegionsDraft, setSupplierRegionsDraft] = useState("");
  const [supplierLanguagesDraft, setSupplierLanguagesDraft] = useState("");
  const [supplierContactEmailDraft, setSupplierContactEmailDraft] = useState("");
  const [supplierContactEmail2Draft, setSupplierContactEmail2Draft] = useState("");
  const [supplierCreateFeedback, setSupplierCreateFeedback] = useState("");
  const [caseDetailsCollapsed, setCaseDetailsCollapsed] = useState(false);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiUpdatedFields, setAiUpdatedFields] = useState<string[]>([]);
  const [pendingSummaryMessages, setPendingSummaryMessages] = useState(0);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [summarySendFeedback, setSummarySendFeedback] = useState("");
  const [intakeActive, setIntakeActive] = useState(false);
  const [intakePaused, setIntakePaused] = useState(false);
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [intakeMessages, setIntakeMessages] = useState<Message[]>([]);
  const [intakeConfirmationStatus, setIntakeConfirmationStatus] = useState<"NONE" | "WAITING" | "CONFIRMED" | "CHANGES_REQUESTED" | "KLOOK_APPROVED">("NONE");
  const [quoteItinerary, setQuoteItinerary] = useState("");
  const [quoteHotel, setQuoteHotel] = useState("");
  const [quoteCurrency, setQuoteCurrency] = useState("JPY");
  const [quoteAmount, setQuoteAmount] = useState("");
  const [supplierBasePrices, setSupplierBasePrices] = useState<Record<string, string>>({});
  const [supplierPriceConfirmations, setSupplierPriceConfirmations] = useState<Record<string, boolean>>({});
  const [klookPriceConfirmed, setKlookPriceConfirmed] = useState(false);
  const [commercialPriceSettled, setCommercialPriceSettled] = useState(false);
  const [commercialSettledSupplierId, setCommercialSettledSupplierId] = useState("");
  const [commissionRates, setCommissionRates] = useState<Record<string, number>>({});
  const [, setCommercialArchive] = useState<Array<{ caseId: string; supplierId: string; currency: string; supplierBasePrice: string; customerPrice: string; confirmedAt: string }>>([]);
  const [quoteBasis, setQuoteBasis] = useState<"TOTAL" | "PER_PERSON">("TOTAL");
  const [quoteValidUntil, setQuoteValidUntil] = useState("");
  const [quoteInclusions, setQuoteInclusions] = useState("Private transport, itinerary planning and local support");
  const [quoteExclusions, setQuoteExclusions] = useState("Flights, personal expenses and services not listed above");
  const [quoteTerms, setQuoteTerms] = useState("Subject to availability. Final booking is confirmed after payment and written confirmation from Klook.");
  const [quoteAttachments, setQuoteAttachments] = useState<string[]>([]);
  const [quoteWorkspaceOpen, setQuoteWorkspaceOpen] = useState(true);
  const [worksheetHeight, setWorksheetHeight] = useState<number | null>(null);
  const [quoteSelectedLine, setQuoteSelectedLine] = useState("vehicle");
  const [quotePreviewOpen, setQuotePreviewOpen] = useState(false);
  const [tripWorkflowStage, setTripWorkflowStage] = useState<"TRIP_PLAN" | "RFQ_COLLABORATION" | "KLOOK_FINAL_REVIEW" | "WAITING_CUSTOMER" | "CUSTOMER_CONFIRMED" | "ASSIGNED">("TRIP_PLAN");
  const [tripTitle, setTripTitle] = useState("Tokyo Family Discovery");
  const [tripIntroduction, setTripIntroduction] = useState("A relaxed private family journey designed around meaningful local experiences, comfortable pacing and seamless Klook support.");
  const [planDestinationDates, setPlanDestinationDates] = useState("");
  const [planTravelersPace, setPlanTravelersPace] = useState("");
  const [planTripDays, setPlanTripDays] = useState("");
  const [planTransport, setPlanTransport] = useState("");
  const [planBudget, setPlanBudget] = useState("");
  const [budgetVisibleToSuppliers, setBudgetVisibleToSuppliers] = useState(false);
  const [planLanguageRequirements, setPlanLanguageRequirements] = useState("Language service requirements to be confirmed");
  const [supplierVehicleResult, setSupplierVehicleResult] = useState("");
  const [supplierVehicleCost, setSupplierVehicleCost] = useState("");
  const [supplierGuideResult, setSupplierGuideResult] = useState("");
  const [supplierGuideCost, setSupplierGuideCost] = useState("");
  const [tripEditLog, setTripEditLog] = useState<Array<{id: string; actor: string; role: string; action: string; createdAt: string}>>([]);
  const [workspaceConversationTarget, setWorkspaceConversationTarget] = useState("customer");
  const [assignmentConfirm, setAssignmentConfirm] = useState<{ supplierId: string; action: "ASSIGN" | "UNASSIGN" | "BLOCKED" } | null>(null);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [listClock, setListClock] = useState(Date.now());
  const [priorities, setPriorities] = useState<CustomerPriority[]>([]);
  const [priorityAnalyzing, setPriorityAnalyzing] = useState(false);
  const [supplierMatches, setSupplierMatches] = useState<SupplierMatch[]>([]);
  const [supplierMatching, setSupplierMatching] = useState(false);
  const [supplierChatId, setSupplierChatId] = useState("");
  const [pricingComparisonSupplierId, setPricingComparisonSupplierIdState] = useState("");
  const [lastSupplierContext, setLastSupplierContext] = useState<{ supplierId: string; caseId: string } | null>(null);
  const [pendingSupplierId, setPendingSupplierId] = useState("");
  const [monitoringChannel, setMonitoringChannel] = useState<"THREE_WAY" | "CUSTOMER" | "SUPPLIER">("THREE_WAY");
  const [joinedMonitoringTalk, setJoinedMonitoringTalk] = useState(false);
  const [readSupplierIds, setReadSupplierIds] = useState<string[]>([]);
  const [inquirySelectionMode, setInquirySelectionMode] = useState(false);
  const [supplierInquiries, setSupplierInquiries] = useState<Record<string, Array<{ id: string; text: string; caseId: string; customerName: string; unread?: boolean }>>>({});
  const [assignmentRecords, setAssignmentRecords] = useState<Array<{ supplierId: string; caseId: string; customerName: string; assignedAt: string; inquiryText: string }>>([]);
  const planUi = locale === "zh-TW" ? {
    kicker: "第 1 步 · 旅行計劃", title: "編輯旅行計劃", close: "關閉編輯器",
    item: "方案項目", information: "目前內容", action: "操作", ask: "詢問遊客",
    destination: "目的地", travelers: "旅客人數", days: "旅行天數", transport: "交通方式", budget: "整團旅行總預算", hotel: "酒店安排",
    itinerary: "每日行程", special: "特殊需求", language: "語言與溝通需求",
    hint: "點擊「詢問遊客」，系統會把對應問題準備到下方聊天輸入框。", preview: "預覽遊客網頁"
  } : {
    kicker: "Step 1 · Travel plan", title: "Edit Travel Plan", close: "Close editor",
    item: "Plan item", information: "Current information", action: "Action", ask: "Ask customer",
    destination: "Destination", travelers: "Traveler count", days: "Trip length", transport: "Transport", budget: "Total trip budget", hotel: "Hotel arrangement",
    itinerary: "Daily itinerary", special: "Special requirements", language: "Language & communication",
    hint: "Click “Ask customer” to prepare the exact question in the chat box below.", preview: "Preview customer webpage"
  };

  useEffect(() => {
    const zh = locale === "zh-TW";
    setPlanTripDays(value => ["Number of days to be confirmed", "旅行天數待確認"].includes(value) ? (zh ? "旅行天數待確認" : "Number of days to be confirmed") : value);
    setPlanTransport(value => ["Transport method to be confirmed", "交通方式待確認"].includes(value) ? (zh ? "交通方式待確認" : "Transport method to be confirmed") : value);
    setPlanLanguageRequirements(value => ["Language service requirements to be confirmed", "語言服務需求待確認"].includes(value) ? (zh ? "語言服務需求待確認" : "Language service requirements to be confirmed") : value);
    setQuoteHotel(value => ["Hotel to be confirmed · Subject to availability", "酒店安排待確認 · 視供應情況而定"].includes(value) ? (zh ? "酒店安排待確認 · 視供應情況而定" : "Hotel to be confirmed · Subject to availability") : value);
    setQuoteInclusions(value => ["Private transport, itinerary planning and local support", "包含私人交通、行程規劃與當地支援"].includes(value) ? (zh ? "包含私人交通、行程規劃與當地支援" : "Private transport, itinerary planning and local support") : value);
    setQuoteExclusions(value => ["Flights, personal expenses and services not listed above", "不包含機票、個人消費及上述未列明的服務"].includes(value) ? (zh ? "不包含機票、個人消費及上述未列明的服務" : "Flights, personal expenses and services not listed above") : value);
    setQuoteTerms(value => ["Subject to availability. Final booking is confirmed after payment and written confirmation from Klook.", "視供應情況而定。付款並收到 Klook 書面確認後，預訂方為最終確認。"].includes(value) ? (zh ? "視供應情況而定。付款並收到 Klook 書面確認後，預訂方為最終確認。" : "Subject to availability. Final booking is confirmed after payment and written confirmation from Klook.") : value);
  }, [locale]);
  useEffect(() => {
    api.bootstrap().then(data => {
      setUser(data.user);
      setSuppliers(data.suppliers);
      setCases(data.cases);
      setSelectedCaseId(data.cases[0]?.id ?? "");
      setAssignmentRecords(data.cases.filter(item => item.assignedSupplierId).map(item => ({ supplierId: item.assignedSupplierId!, caseId: item.id, customerName: item.customerName, assignedAt: item.lastActivity, inquiryText: "Existing assignment · No inquiry captured in this preview session" })));
      void mockCustomerPriorities(data.cases).then(setPriorities);
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setListClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedCaseId) return;
    Promise.all([api.messages(selectedCaseId), api.summary(selectedCaseId)])
      .then(([nextMessages, nextSummary]) => {
        setMessages(nextMessages);
        setSummary(nextSummary);
        setSummaryDraft(nextSummary ? (nextSummary.manualSummary ?? summaryToText(nextSummary, locale)) : "");
        const summaryTime = nextSummary ? new Date(nextSummary.updatedAt).getTime() : 0;
        setPendingSummaryMessages(nextMessages.filter(message => message.tab === "CUSTOMER_CHAT" && message.kind !== "SUMMARY_TO_CUSTOMER" && new Date(message.createdAt).getTime() > summaryTime).length);
        setAiUpdatedFields([]);
      });
  }, [selectedCaseId]);

  useEffect(() => {
    if (!selectedCase) return;
    setQuoteItinerary(summary
      ? `Day 1 · ${summary.destination}\n${[...summary.mustVisit, ...summary.interests].filter(Boolean).join(" · ") || "Custom itinerary based on the confirmed customer requirements"}`
      : `Day 1 · ${selectedCase.destination}\nCustom itinerary based on the confirmed customer requirements`);
    setQuoteHotel("Arrangement owner to be confirmed");
    const detectedCurrency = selectedCase.budget?.match(/JPY|USD|HKD|TWD|CNY/)?.[0];
    const detectedAmount = selectedCase.budget?.match(/[\d,]+/)?.[0];
    setQuoteCurrency(detectedCurrency ?? "JPY");
    setQuoteAmount(detectedAmount ?? "");
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + 7);
    setQuoteValidUntil(validUntil.toISOString().slice(0, 10));
    setQuoteAttachments([]);
    setQuotePreviewOpen(false);
    setTripWorkflowStage("TRIP_PLAN");
    setTripTitle(`${selectedCase.destination} Custom Journey`);
    setTripIntroduction("A thoughtfully designed private journey with comfortable pacing, local expertise and seamless Klook support.");
    setPlanDestinationDates(selectedCase.destination);
    setPlanTravelersPace(`${selectedCase.travelers} travelers`);
    setPlanTripDays("Number of days to be confirmed");
    setPlanTransport("Transport method to be confirmed");
    setPlanBudget(selectedCase.budget || summary?.budget || "Budget not confirmed");
    setBudgetVisibleToSuppliers(false);
    setPlanLanguageRequirements(summary?.language ? `${summary.language}-speaking service throughout the trip` : "Language service requirements to be confirmed");
    setSupplierVehicleResult("");
    setSupplierVehicleCost("");
    setSupplierGuideResult("");
    setSupplierGuideCost("");
    setTripEditLog([]);
    setWorkspaceConversationTarget("customer");
  }, [selectedCaseId, summary?.updatedAt]);

  useEffect(() => {
    const onMessage = (message: Message) => {
      if (message.caseId === selectedCaseId) {
        setMessages(current => [...current, message]);
        if (message.tab === "CUSTOMER_CHAT" && message.kind !== "SUMMARY_TO_CUSTOMER") setPendingSummaryMessages(current => current + 1);
      }
    };
    const onCase = (updated: TourCase) => {
      setCases(current => current.map(item => item.id === updated.id ? updated : item));
    };
    const onSummary = (updated: AISummary) => {
      if (updated.caseId === selectedCaseId) {
        setSummary(updated);
        setSummaryDraft(updated.manualSummary ?? summaryToText(updated, locale));
        setAiUpdatedFields(updated.lastChanges?.map(change => change.field) ?? []);
        setPendingSummaryMessages(0);
        window.setTimeout(() => setAiAnalyzing(false), 420);
      }
    };
    const onSupplier = (created: Supplier) => setSuppliers(current => current.some(item => item.id === created.id) ? current : [...current, created]);
    socket.on("message.created", onMessage);
    socket.on("case.updated", onCase);
    socket.on("summary.updated", onSummary);
    socket.on("supplier.created", onSupplier);
    return () => {
      socket.off("message.created", onMessage);
      socket.off("case.updated", onCase);
      socket.off("summary.updated", onSummary);
      socket.off("supplier.created", onSupplier);
    };
  }, [selectedCaseId]);

  const selectedCase = cases.find(item => item.id === selectedCaseId);
  const canCommunicate = Boolean(selectedCase && user && selectedCase.claimedByUserId === user.id);
  const supplierNeedingAnchor = pendingSupplierId || supplierChatId;
  const eligibleSupplierAnchorCaseIds = supplierNeedingAnchor
    ? cases.filter(item => item.assignedSupplierId === supplierNeedingAnchor || (supplierInquiries[supplierNeedingAnchor] ?? []).some(inquiry => inquiry.caseId === item.id)).map(item => item.id)
    : [];
  const activeSupplierChat = suppliers.find(item => item.id === supplierChatId);
  const supplierChatAnchored = Boolean(supplierChatId && lastSupplierContext?.supplierId === supplierChatId && lastSupplierContext.caseId === selectedCaseId);
  const supervisingAssignedItinerary = Boolean(supervisedSupplierId && selectedCase?.assignedSupplierId === supervisedSupplierId);
  const workspaceDocumentStep = supervisingAssignedItinerary || ["KLOOK_FINAL_REVIEW", "WAITING_CUSTOMER", "CUSTOMER_CONFIRMED", "ASSIGNED"].includes(tripWorkflowStage) ? 3 : supplierChatAnchored ? 2 : 1;
  const monitoredSupplierName = suppliers.find(item => item.id === supervisedSupplierId)?.name ?? "";
  const currentOperationTitle = supervisingAssignedItinerary
    ? (locale === "zh-TW" ? `正在監控 ${monitoredSupplierName} 與 ${selectedCase?.customerName ?? "遊客"} 完善旅行日程的對話` : `Monitoring ${monitoredSupplierName} and ${selectedCase?.customerName ?? "the traveler"} as they refine the itinerary`)
    : supplierChatAnchored
      ? (locale === "zh-TW" ? `正在與 ${activeSupplierChat?.name ?? "供應商"} 針對 ${selectedCase?.customerName ?? "遊客"} 進行詢價` : `Discussing ${selectedCase?.customerName ?? "the traveler"}'s RFQ with ${activeSupplierChat?.name ?? "the supplier"}`)
      : (locale === "zh-TW" ? `正在與 ${selectedCase?.customerName ?? "遊客"} 編輯旅遊需求` : `Editing travel requirements with ${selectedCase?.customerName ?? "the traveler"}`);
  const inquiryTasksBySupplier = Object.fromEntries(suppliers.map(supplier => {
    const visibleInquiries = (supplierInquiries[supplier.id] ?? [])
      .filter(inquiry => {
        const inquiryCase = cases.find(item => item.id === inquiry.caseId);
        return inquiryCase && (!inquiryCase.assignedSupplierId || inquiryCase.assignedSupplierId === supplier.id);
      })
      .map(inquiry => ({ caseId: inquiry.caseId, customerName: inquiry.customerName, inquiryId: inquiry.id, unread: Boolean(inquiry.unread) }));
    const assignedChannels = cases
      .filter(item => item.assignedSupplierId === supplier.id && !visibleInquiries.some(inquiry => inquiry.caseId === item.id))
      .map(item => ({ caseId: item.id, customerName: item.customerName, inquiryId: `ASSIGNED-${item.id}`, unread: false }));
    return [supplier.id, [...visibleInquiries, ...assignedChannels]];
  }));
  const selectedCaseQuoteSuppliers = selectedCase
    ? suppliers.filter(supplier => (supplierInquiries[supplier.id] ?? []).some(inquiry => inquiry.caseId === selectedCase.id) && (!selectedCase.assignedSupplierId || selectedCase.assignedSupplierId === supplier.id))
    : [];
  const comparisonSupplier = selectedCaseQuoteSuppliers.find(supplier => supplier.id === pricingComparisonSupplierId) ?? selectedCaseQuoteSuppliers[0];
  const comparisonPriceKey = comparisonSupplier && selectedCase ? `${comparisonSupplier.id}:${selectedCase.id}` : "";
  const comparisonSupplierPrice = comparisonPriceKey ? supplierBasePrices[comparisonPriceKey] ?? "" : "";
  const activePricingSupplierId = pricingComparisonSupplierId || supplierChatId || pendingSupplierId;
  const activePriceKey = `${activePricingSupplierId}:${selectedCaseId}`;
  const supplierBasePrice = supplierBasePrices[activePriceKey] ?? "";
  const supplierPriceConfirmed = Boolean(supplierPriceConfirmations[activePriceKey]);
  const activeCommissionKey = `${activePricingSupplierId}:${selectedCaseId}`;
  const activeCommissionRate = commissionRates[activeCommissionKey] ?? 20;
  const commercialPriceLocked = workspaceDocumentStep === 2 && !pendingSupplierId && !commercialPriceSettled;

  useEffect(() => {
    if (!activePricingSupplierId || commercialPriceSettled) return;
    const base = Number(supplierBasePrice.replaceAll(",", ""));
    if (!Number.isFinite(base) || base <= 0) {
      setQuoteAmount("");
      setKlookPriceConfirmed(false);
      return;
    }
    setQuoteAmount(String(Math.round(base * (1 + activeCommissionRate / 100))));
    setKlookPriceConfirmed(false);
  }, [activePricingSupplierId, supplierBasePrice, activeCommissionRate, commercialPriceSettled]);

  const supervisingSupplier = suppliers.find(item => item.id === supervisedSupplierId);
  const supervisedCaseCount = cases.filter(item => item.assignedSupplierId === supervisedSupplierId).length;
  useEffect(() => {
    setCaseError("");
    setBindingOrderNumber(false);
    setOrderNumberDraft(selectedCase?.orderNumber ?? "");
    setSupplierMatches([]);
    setInquirySelectionMode(false);
    setIntakeActive(false);
    setIntakePaused(false);
    setIntakeAnswers({});
    setIntakeMessages([]);
    setIntakeConfirmationStatus("NONE");
    setCustomerImConnected(true);
    setCommercialPriceSettled(false);
    setCommercialSettledSupplierId("");
    setSupplierBasePrices({});
    setSupplierPriceConfirmations({});
    setKlookPriceConfirmed(false);
  }, [selectedCaseId]);
  const visibleMessages = [...messages, ...(tab === "CUSTOMER_CHAT" ? intakeMessages : [])]
    .filter(message => message.tab === tab && (tab === "INTERNAL_CHAT" || message.kind !== "SUMMARY_TO_INTERNAL"))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  useEffect(() => {
    if (supplierChatId) return;
    const frame = window.requestAnimationFrame(() => {
      const container = customerMessagesRef.current;
      if (container) container.scrollTop = container.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedCaseId, supplierChatId, visibleMessages.length, intakeConfirmationStatus]);
  const sortedCases = useMemo(() => {
    const copy = [...cases];
    copy.sort((a, b) => {
      const aInactive = listClock - new Date(a.lastCustomerMessageAt ?? a.lastActivity).getTime() >= 24 * 60 * 60 * 1000 || a.contactState === "PUBLIC_POOL";
      const bInactive = listClock - new Date(b.lastCustomerMessageAt ?? b.lastActivity).getTime() >= 24 * 60 * 60 * 1000 || b.contactState === "PUBLIC_POOL";
      const aNewUnassigned = !a.assignedSupplierId && !aInactive ? 0 : 1;
      const bNewUnassigned = !b.assignedSupplierId && !bInactive ? 0 : 1;
      if (aNewUnassigned !== bNewUnassigned) return aNewUnassigned - bNewUnassigned;
      const ar = supervisedSupplierId && a.assignedSupplierId === supervisedSupplierId ? 0 : 1;
      const br = supervisedSupplierId && b.assignedSupplierId === supervisedSupplierId ? 0 : 1;
      if (ar !== br) return ar - br;
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      return new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime();
    });
    return copy;
  }, [cases, supervisedSupplierId, listClock]);

  function intakeMessage(senderName: string, senderRole: "KLOOK_AGENT" | "CUSTOMER", text: string): Message {
    return { id: `intake-${crypto.randomUUID()}`, caseId: selectedCaseId, tab: "CUSTOMER_CHAT", senderId: senderRole === "CUSTOMER" ? `customer-${selectedCaseId}` : "klook-intake-agent", senderName, senderRole, text, kind: "CHAT", createdAt: new Date().toISOString() };
  }

  function startIntakeAgent() {
    if (!selectedCase || intakeActive) return;
    setIntakeActive(true);
    setIntakePaused(false);
    setQuoteWorkspaceOpen(true);
    setIntakeConfirmationStatus("NONE");
    setIntakeMessages(current => [...current, intakeMessage("Klook Trip Assistant", "KLOOK_AGENT", "I’ll help confirm your travel requirements one step at a time. You can reply naturally in text. Let’s begin: " + intakeTopics[0].question)]);
  }

  function toggleIntakeAgent() {
    if (!intakeActive) return startIntakeAgent();
    setIntakePaused(value => !value);
  }

  function simulateNextCustomerAnswer() {
    if (!intakeActive || intakePaused || intakeConfirmationStatus !== "NONE") return;
    const currentTopic = intakeTopics.find(topic => !intakeAnswers[topic.id]);
    if (!currentTopic) return;
    const nextAnswers = { ...intakeAnswers, [currentTopic.id]: currentTopic.answer };
    setIntakeAnswers(nextAnswers);
    if (currentTopic.id === "destination") {
      setPlanDestinationDates(currentTopic.answer);
    } else if (currentTopic.id === "travelers") {
      setPlanTravelersPace(currentTopic.answer);
    } else if (currentTopic.id === "days") {
      setPlanTripDays(currentTopic.answer);
    } else if (currentTopic.id === "transport") {
      setPlanTransport(currentTopic.answer);
    } else if (currentTopic.id === "hotel") {
      setQuoteHotel(currentTopic.answer);
    }
    const nextTopic = intakeTopics.find(topic => !nextAnswers[topic.id]);
    const customerReply = intakeMessage(selectedCase?.customerName ?? "Customer", "CUSTOMER", currentTopic.answer);
    if (nextTopic) {
      const acknowledgement = intakeMessage("Klook Trip Assistant", "KLOOK_AGENT", `Thank you, I’ve recorded that. ${nextTopic.question}`);
      setIntakeMessages(current => [...current, customerReply, acknowledgement]);
      return;
    }
    setIntakeConfirmationStatus("WAITING");
    setIntakeActive(false);
    setIntakeMessages(current => [...current, customerReply, intakeMessage("Klook Trip Assistant", "KLOOK_AGENT", "I’ve completed your travel requirements. Please review the Klook Trip Requirement Confirmation below and reply with “Confirmed” or tell us what needs to change.")]);
  }

  function resetIntakeForChanges() {
    setIntakeConfirmationStatus("CHANGES_REQUESTED");
    setIntakeActive(true);
    setIntakePaused(false);
    setIntakeMessages(current => [...current, intakeMessage(selectedCase?.customerName ?? "Customer", "CUSTOMER", "I need to make a change."), intakeMessage("Klook Trip Assistant", "KLOOK_AGENT", "Of course. Please tell me which part you would like to change, and I’ll update the confirmation.")]);
  }

  async function sendMessage() {
    if (!selectedCase || !draft.trim()) return;
    if (!canCommunicate) {
      setCaseError("Claim this customer before communicating.");
      return;
    }
    if (tab === "CUSTOMER_CHAT" && !customerImConnected) {
      setCaseError("Customer IM is disconnected. Reconnect before sending a customer message.");
      return;
    }
    try {
      await api.sendMessage(selectedCase.id, tab, draft.trim());
      if (tab === "CUSTOMER_CHAT" && intakeActive) setIntakePaused(true);
      setDraft("");
      setCaseError("");
    } catch (error) {
      setAiAnalyzing(false);
      setCaseError(error instanceof Error && error.message === "CASE_LOCKED" ? "This case is currently being handled by another agent." : "Message could not be sent.");
    }
  }

  useEffect(() => {
    if (!intakeActive || intakePaused || intakeConfirmationStatus !== "NONE" || tab !== "CUSTOMER_CHAT") return;
    const timer = window.setTimeout(() => simulateNextCustomerAnswer(), 1100);
    return () => window.clearTimeout(timer);
  }, [intakeActive, intakePaused, intakeConfirmationStatus, intakeAnswers, tab]);

  async function generateAiSummary() {
    if (!selectedCase || aiAnalyzing || supplierChatId) return;
    setAiAnalyzing(true);
    setAiUpdatedFields([]);
    try {
      const result = await api.generateSummary(selectedCase.id);
      if (result.summary) setSummary(result.summary);
      setPendingSummaryMessages(0);
      window.setTimeout(() => setAiAnalyzing(false), 420);
    } catch {
      setAiAnalyzing(false);
      setCaseError("AI summary could not be generated. Please try again.");
    }
  }

  async function generateRequirementsFromChat() {
    if (!selectedCase || aiAnalyzing || supplierChatId) return;
    setAiAnalyzing(true);
    setAiUpdatedFields([]);
    try {
      const result = await api.generateSummary(selectedCase.id);
      const extracted = result.summary;
      if (extracted) {
        setSummary(extracted);
        setPlanDestinationDates([extracted.destination, extracted.travelDate].filter(Boolean).join(" · "));
        setPlanTravelersPace(extracted.travelers > 0 ? `${extracted.travelers} travelers` : "");
        const requirements = [...extracted.specialRequests, ...extracted.interests].join(" · ");
        const dayMatch = requirements.match(/\b(\d+)\s*(?:day|days|天)\b/i);
        const transportMatch = requirements.match(/[^·]*(?:transport|vehicle|driver|car|transfer|包车|包車|交通|接送)[^·]*/i);
        const hotelMatch = requirements.match(/[^·]*(?:hotel|accommodation|酒店|飯店|住宿)[^·]*/i);
        setPlanTripDays(dayMatch ? `${dayMatch[1]} days` : current => current);
        setPlanTransport(transportMatch ? transportMatch[0].trim() : current => current);
        setQuoteHotel(hotelMatch ? hotelMatch[0].trim() : current => current);
        setAiUpdatedFields(["destination", "travelers", ...(dayMatch ? ["days"] : []), ...(transportMatch ? ["transport"] : []), ...(hotelMatch ? ["hotel"] : [])]);
        setPendingSummaryMessages(0);
        recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "AI extracted customer requirements from conversation");
      }
    } catch {
      setCaseError("AI could not extract the customer requirements. Please try again.");
    } finally {
      window.setTimeout(() => setAiAnalyzing(false), 420);
    }
  }

  async function sendSummaryToCustomer() {
    if (!selectedCase || !summary || sendingSummary) return;
    if (!canCommunicate) {
      setCaseError("Claim this customer before sending anything to the customer.");
      return;
    }
    const summaryText = summary.manualSummary ?? summaryToText(summary, locale);
    if (!summaryText.trim()) return;
    setSendingSummary(true);
    setSummarySendFeedback("");
    try {
      await api.sendSummaryToCustomer(selectedCase.id, summaryText);
      setSummarySendFeedback(locale === "zh-TW" ? "摘要已發送給客戶" : "Summary sent to customer");
      window.setTimeout(() => setSummarySendFeedback(""), 3200);
    } catch {
      setSummarySendFeedback(locale === "zh-TW" ? "發送失敗，請重試" : "Could not send summary");
    } finally {
      setSendingSummary(false);
    }
  }

  async function sendSummaryToInternal() {
    if (!selectedCase || sendingSummary) return;
    setSendingSummary(true);
    setSummarySendFeedback("");
    try {
      let summaryToSend = summary;
      if (!summaryToSend) {
        const generated = await api.generateSummary(selectedCase.id);
        summaryToSend = generated.summary;
        if (summaryToSend) setSummary(summaryToSend);
      }
      if (!summaryToSend) throw new Error("SUMMARY_EMPTY");
      const summaryText = summaryToSend.manualSummary ?? summaryToText(summaryToSend, locale);
      if (!summaryText.trim()) throw new Error("SUMMARY_EMPTY");
      await api.sendSummaryToInternal(selectedCase.id, summaryText);
      setTab("INTERNAL_CHAT");
      setSummarySendFeedback(locale === "zh-TW" ? "摘要已發送到內部通訊" : "Summary sent to internal chat");
      window.setTimeout(() => setSummarySendFeedback(""), 3200);
    } catch {
      setSummarySendFeedback(locale === "zh-TW" ? "發送失敗，請重試" : "Could not send summary");
    } finally {
      setSendingSummary(false);
    }
  }

  function sendSummaryToCurrentChat() {
    if (tab === "INTERNAL_CHAT") {
      void sendSummaryToInternal();
      return;
    }
    void sendSummaryToCustomer();
  }

  function quoteToText() {
    if (!selectedCase) return "";
    return [
      "[FINAL_ITINERARY_WEB]",
      `url=https://travel.klook.com/itinerary/${encodeURIComponent(selectedCase.id)}?version=1`,
      `title=${tripTitle}`,
      `price=${quoteCurrency} ${quoteAmount || "—"}`,
      `validUntil=${quoteValidUntil || "—"}`,
      "layout=RESPONSIVE_MOBILE_WEB",
      "customerSafe=true"
    ].join("\n");
  }

  async function sendOfficialQuote() {
    if (!selectedCase || sendingSummary || !quoteAmount.trim() || !quoteValidUntil || !quoteItinerary.trim() || !quoteTerms.trim()) return;
    if (!canCommunicate) {
      setCaseError("Claim this customer before sending an official quote.");
      return;
    }
    setSendingSummary(true);
    setSummarySendFeedback("");
    try {
      await api.sendSummaryToCustomer(selectedCase.id, quoteToText());
      setQuotePreviewOpen(false);
      setTripWorkflowStage("WAITING_CUSTOMER");
      recordTripEdit("Klook Agent", "KLOOK", "Published Final Itinerary webpage Version 1 and sent its secure URL in WhatsApp");
      setSummarySendFeedback("Final Itinerary webpage URL sent in WhatsApp · Version 1");
      window.setTimeout(() => setSummarySendFeedback(""), 3600);
    } catch {
      setSummarySendFeedback("Quote could not be sent. Please try again.");
    } finally {
      setSendingSummary(false);
    }
  }

  async function sendTravelPlanPdf() {
    if (!selectedCase || sendingSummary || !planDestinationDates.trim() || !planTravelersPace.trim() || !planTripDays.trim() || !planTransport.trim() || !quoteHotel.trim()) return;
    if (!canCommunicate) {
      setCaseError("Claim this customer before sending the travel plan webpage.");
      return;
    }
    setSendingSummary(true);
    try {
      const secureUrl = `https://travel.klook.com/plan/${encodeURIComponent(selectedCase.id)}?version=1`;
      await api.sendSummaryToCustomer(selectedCase.id, ["[TRAVEL_PLAN_WEB]", `url=${secureUrl}`, "title=Trip requirement confirmation", "scope=destination|travelers|days|transport|hotel_owner", "priceIncluded=false", "layout=RESPONSIVE_MOBILE_WEB", "customerSafe=true"].join("\n"));
      setQuotePreviewOpen(false);
      setIntakeConfirmationStatus("WAITING");
      recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Sent five-point requirement confirmation webpage · price excluded");
      setSummarySendFeedback(locale === "zh-TW" ? "需求確認連結已發送 · 等待遊客確認" : "Requirement confirmation link sent · Waiting for customer confirmation");
      window.setTimeout(() => setSummarySendFeedback(""), 4200);
    } catch {
      setSummarySendFeedback(locale === "zh-TW" ? "需求確認連結發送失敗" : "Requirement confirmation link could not be sent");
    } finally {
      setSendingSummary(false);
    }
  }

  function recordTripEdit(actor: string, role: string, action: string) {
    setTripEditLog(current => [{ id: crypto.randomUUID(), actor, role, action, createdAt: new Date().toISOString() }, ...current]);
  }

  function generateStructuredRfq() {
    setTripWorkflowStage("RFQ_COLLABORATION");
    setCommercialPriceSettled(false);
    setKlookPriceConfirmed(false);
    recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", `Generated RFQ Version 1 · Customer budget ${budgetVisibleToSuppliers ? "shared with suppliers" : "kept Klook-only"}`);
  }

  function preparePlanQuestion(question: string) {
    setDraft(question);
    setWorkspaceConversationTarget("customer");
  }

  function startWorksheetResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const center = event.currentTarget.parentElement;
    if (!center) return;
    const top = center.getBoundingClientRect().top;
    const maxHeight = Math.max(260, center.clientHeight - 190);
    const move = (pointerEvent: PointerEvent) => setWorksheetHeight(Math.min(maxHeight, Math.max(220, pointerEvent.clientY - top)));
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      document.body.classList.remove("resizing-workspace");
    };
    document.body.classList.add("resizing-workspace");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  }

  function completeCommercialPrice() {
    if (selectedCase && activePricingSupplierId && supplierBasePrice && quoteAmount) {
      setCommercialArchive(current => [...current, { caseId: selectedCase.id, supplierId: activePricingSupplierId, currency: quoteCurrency, supplierBasePrice, customerPrice: quoteAmount, confirmedAt: new Date().toISOString() }]);
    }
    setCommercialSettledSupplierId(activePricingSupplierId);
    setCommercialPriceSettled(true);
    setSupplierBasePrices({});
    setSupplierPriceConfirmations({});
    recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Locked the single customer price; supplier base price removed from all operational views");
  }

  function updateCommissionRate(supplierId: string, rate: number) {
    const key = `${supplierId}:${selectedCaseId}`;
    setCommissionRates(current => ({ ...current, [key]: rate }));
    const base = Number((supplierBasePrices[`${supplierId}:${selectedCaseId}`] ?? "").replaceAll(",", ""));
    if (Number.isFinite(base) && base > 0) setQuoteAmount(String(Math.round(base * (1 + rate / 100))));
    setKlookPriceConfirmed(false);
  }

  function simulateSupplierCollaboration() {
    setSupplierVehicleResult("Toyota Alphard · 10 hours · child seats included · available");
    setSupplierVehicleCost("82,000");
    setSupplierGuideResult("Mandarin-speaking guide · 8 hours · available");
    setSupplierGuideCost("38,000");
    recordTripEdit("Fuji Local Experiences · S2", "SUPPLIER", "Updated Vehicle & driver availability, service details and net cost");
    recordTripEdit("Kansai Private Journey · S3", "SUPPLIER", "Updated Guide availability, language, duration and net cost");
  }

  function generateFinalItinerary() {
    setTripWorkflowStage("KLOOK_FINAL_REVIEW");
    if (!quoteAmount.trim()) setQuoteAmount("148,000");
    recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Selected supplier results and generated Final Itinerary Version 1");
  }

  function confirmFinalItineraryAsCustomer() {
    setTripWorkflowStage("CUSTOMER_CONFIRMED");
    recordTripEdit(selectedCase?.customerName ?? "Customer", "CUSTOMER", "Confirmed Final Itinerary Version 1 and the unique Klook customer price");
  }

  async function assignConfirmedSupplier() {
    if (!selectedCase || tripWorkflowStage !== "CUSTOMER_CONFIRMED") return;
    await assignSupplier("s2");
    setTripWorkflowStage("ASSIGNED");
    recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Assigned the confirmed itinerary to Supplier S2 for service delivery under Klook monitoring");
  }

  function replaceCase(updated: TourCase) {
    setCases(current => current.map(item => item.id === updated.id ? updated : item));
  }

  async function claimCase() {
    if (!selectedCase) return;
    try { replaceCase(await api.claim(selectedCase.id)); setCaseError(""); }
    catch { setCaseError("This case has already been claimed by another agent."); }
  }

  async function releaseCase() {
    if (!selectedCase) return;
    try { replaceCase(await api.release(selectedCase.id)); setCaseError(""); }
    catch { setCaseError("Only the current owner or a supervisor can release this case."); }
  }

  async function claimCaseFromCard(caseId: string) {
    try { replaceCase(await api.claim(caseId)); setCaseError(""); }
    catch { setCaseError("This case has already been claimed by another agent."); }
  }

  async function releaseCaseFromCard(caseId: string) {
    try {
      replaceCase(await api.release(caseId));
      setSupplierInquiries(current => Object.fromEntries(Object.entries(current).map(([supplierId, inquiries]) => [supplierId, inquiries.filter(inquiry => inquiry.caseId !== caseId)])));
      setSupplierBasePrices(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.endsWith(`:${caseId}`))));
      setSupplierPriceConfirmations(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.endsWith(`:${caseId}`))));
      setCommissionRates(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.endsWith(`:${caseId}`))));
      setCommercialArchive(current => current.filter(item => item.caseId !== caseId));
      setAssignmentRecords(current => current.filter(item => item.caseId !== caseId));
      if (caseId === selectedCaseId) {
        setSupplierChatId("");
        setLastSupplierContext(null);
        setPricingComparisonSupplierIdState("");
        setCommercialPriceSettled(false);
        setCommercialSettledSupplierId("");
        setKlookPriceConfirmed(false);
        setQuoteAmount("");
        setTripWorkflowStage("TRIP_PLAN");
      }
      setCaseError("");
    }
    catch { setCaseError("Only the current owner or a supervisor can release this case."); }
  }

  async function addSupplier() {
    if (!supplierNameDraft.trim() || !supplierRegionsDraft.trim() || !supplierLanguagesDraft.trim() || !supplierContactEmailDraft.trim()) {
      setSupplierCreateFeedback("Complete all four fields before creating the supplier.");
      return;
    }
    const created = await api.addSupplier({
      name: supplierNameDraft.trim(),
      regions: supplierRegionsDraft.split(",").map(value => value.trim()).filter(Boolean),
      languages: supplierLanguagesDraft.split(",").map(value => value.trim()).filter(Boolean),
      specialties: [],
      contactEmail: supplierContactEmailDraft.trim(),
      contactEmails: [supplierContactEmailDraft.trim(), supplierContactEmail2Draft.trim()].filter(Boolean)
    });
    setSuppliers(current => current.some(item => item.id === created.id) ? current : [...current, created]);
    setSupplierNameDraft("");
    setSupplierRegionsDraft("");
    setSupplierLanguagesDraft("");
    setSupplierContactEmailDraft("");
    setSupplierContactEmail2Draft("");
    setSupplierCreateFeedback(`Supplier created. Invitation is ready for ${created.contactEmail}.`);
    setAddingSupplier(false);
  }

  async function saveOrderNumber() {
    if (!selectedCase || !orderNumberDraft.trim()) return;
    const updated = await api.updateDetails(selectedCase.id, {
      orderNumber: orderNumberDraft.trim(),
      tags: selectedCase.tags,
      pinnedKlookUserId: selectedCase.pinnedKlookUserId ?? ""
    });
    replaceCase(updated);
    setBindingOrderNumber(false);
  }

  async function assignSupplier(supplierId: string) {
    if (!selectedCase) return;
    const previousSupplierId = selectedCase.assignedSupplierId;
    const updated = await api.assign(selectedCase.id, supplierId);
    setCases(current => current.map(item => item.id === updated.id ? updated : item));
    setInquirySelectionMode(false);
    setSupervisedSupplierId(supplierId);
    enterAnchoredSupplierChat(supplierId);
    setMonitoringChannel("THREE_WAY");
    const latestInquiry = [...(supplierInquiries[supplierId] ?? [])].reverse().find(inquiry => inquiry.caseId === selectedCase.id);
    setAssignmentRecords(current => [...current, { supplierId, caseId: selectedCase.id, customerName: selectedCase.customerName, assignedAt: new Date().toISOString(), inquiryText: latestInquiry?.text ?? "Assigned after direct supplier chat · No inquiry sent" }]);
    if (previousSupplierId !== supplierId) {
      setSuppliers(current => current.map(item => item.id === supplierId
        ? { ...item, activeCases: item.activeCases + 1 }
        : item.id === previousSupplierId
          ? { ...item, activeCases: Math.max(0, item.activeCases - 1) }
          : item));
    }
  }

  function requestAssignment(supplierId: string) {
    if (!selectedCase) return;
    setAssignmentConfirm({ supplierId, action: selectedCase.assignedSupplierId === supplierId ? "UNASSIGN" : "ASSIGN" });
  }

  async function confirmAssignment() {
    if (!selectedCase || !assignmentConfirm || assignmentBusy) return;
    if (assignmentConfirm.action === "BLOCKED") {
      setAssignmentConfirm(null);
      return;
    }
    setAssignmentBusy(true);
    setCaseError("");
    try {
      if (assignmentConfirm.action === "UNASSIGN") {
        const previousSupplierId = selectedCase.assignedSupplierId;
        const updated = await api.unassign(selectedCase.id);
        setCases(current => current.map(item => item.id === updated.id ? updated : item));
        setSuppliers(current => current.map(item => item.id === previousSupplierId ? { ...item, activeCases: Math.max(0, item.activeCases - 1) } : item));
        if (supervisedSupplierId === previousSupplierId) setSupervisedSupplierId("");
        setSupplierChatId("");
        setInquirySelectionMode(false);
      } else {
        await assignSupplier(assignmentConfirm.supplierId);
      }
      setAssignmentConfirm(null);
    } catch {
      setCaseError("Assignment could not be updated. Please try again.");
    } finally {
      setAssignmentBusy(false);
    }
  }

  function toggleSupervise(supplierId: string) {
    if (supervisedSupplierId === supplierId) {
      setSupervisedSupplierId("");
      return;
    }
    setSupervisedSupplierId(supplierId);
    setMonitoringChannel("THREE_WAY");
    setJoinedMonitoringTalk(false);
    const firstAssignedCase = sortedCases.find(item => item.assignedSupplierId === supplierId)
      ?? cases.find(item => item.assignedSupplierId === supplierId);
    if (firstAssignedCase) setSelectedCaseId(firstAssignedCase.id);
  }

  function openSupplierChat(supplierId: string) {
    setPendingSupplierId("");
    setSupplierChatId(supplierId);
    setLastSupplierContext(null);
    setPricingComparisonSupplierIdState("");
    setWorkspaceConversationTarget(supplierId);
    setReadSupplierIds(current => current.includes(supplierId) ? current : [...current, supplierId]);
    setCaseError("");
  }

  function enterAnchoredSupplierChat(supplierId: string, anchorCaseId = selectedCaseId) {
    setPendingSupplierId("");
    setSupplierChatId(supplierId);
    setLastSupplierContext({ supplierId, caseId: anchorCaseId });
    setPricingComparisonSupplierId(supplierId);
    setWorkspaceConversationTarget(supplierId);
    setReadSupplierIds(current => current.includes(supplierId) ? current : [...current, supplierId]);
    setSupplierInquiries(current => ({ ...current, [supplierId]: (current[supplierId] ?? []).map(inquiry => inquiry.caseId === anchorCaseId ? { ...inquiry, unread: false } : inquiry) }));
  }

  function setPricingComparisonSupplierId(supplierId: string) {
    const container = document.querySelector<HTMLElement>(".compact-commercial-line");
    const oldCells = container ? [...container.querySelectorAll<HTMLElement>(".compact-price-cell")] : [];
    const containerRect = container?.getBoundingClientRect();
    const outgoing = container && containerRect ? oldCells.map(cell => {
      const rect = cell.getBoundingClientRect();
      const clone = cell.cloneNode(true) as HTMLElement;
      Object.assign(clone.style, { position: "absolute", zIndex: "12", left: `${rect.left - containerRect.left}px`, top: `${rect.top - containerRect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: "0", pointerEvents: "none" });
      clone.classList.add("outgoing-price-column");
      container.appendChild(clone);
      return clone;
    }) : [];
    setPricingComparisonSupplierIdState(supplierId);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      document.querySelectorAll<HTMLElement>(".compact-commercial-line .compact-price-cell:not(.outgoing-price-column)").forEach(element => element.animate([
        { transform: "translateY(115%)", opacity: .25 },
        { transform: "translateY(0)", opacity: 1 }
      ], { duration: 520, easing: "cubic-bezier(.22,.8,.24,1)", fill: "both" }));
      outgoing.forEach(element => {
        const animation = element.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-115%)", opacity: .15 }], { duration: 520, easing: "cubic-bezier(.22,.8,.24,1)", fill: "forwards" });
        animation.finished.finally(() => element.remove());
      });
    }));
  }

  async function saveSummary() {
    if (!selectedCase) return;
    if (!summaryDraft.trim()) return;
    const updated = await api.saveSummary(selectedCase.id, summaryDraft.trim());
    setSummary(updated);
    setEditingSummary(false);
  }

  function beginEditingSummary() {
    if (!summary) return;
    setSummaryDraft(summary.manualSummary ?? summaryToText(summary, locale));
    setEditingSummary(true);
  }

  async function prioritizeCustomers() {
    if (priorityAnalyzing) return;
    setPriorityAnalyzing(true);
    setPriorities(await mockCustomerPriorities(cases));
    setPriorityAnalyzing(false);
  }

  async function analyzeSupplierMatches() {
    if (supplierMatching) return;
    setSupplierMatching(true);
    const matches = await mockSupplierMatches(summary, suppliers);
    setSupplierMatches(matches);
    setSupplierMatching(false);
  }

  async function startSupplierInquiry() {
    if (!summary || supplierMatching) return;
    if (selectedCase?.assignedSupplierId) {
      setCaseError("This customer is already assigned. Supplier inquiry is now closed.");
      return;
    }
    if (!canCommunicate) {
      setCaseError("Claim this customer before contacting suppliers.");
      return;
    }
    setSupplierChatId("");
    setInquirySelectionMode(true);
    setSupplierMatching(true);
    const matches = await mockSupplierMatches(summary, suppliers);
    setSupplierMatches(matches);
    setSupplierMatching(false);
  }

  function sendSupplierInquiry(supplierId: string) {
    if (!selectedCase) {
      setCaseError("Select a customer travel plan before sending a supplier inquiry.");
      return;
    }
    if (!canCommunicate) {
      setCaseError("Claim this customer before sending a supplier inquiry.");
      return;
    }
    const id = `INQ-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-3)}`;
    const internalSummary = summary
      ? summary.manualSummary ?? summaryToText(summary, locale)
      : [`Destination: ${planDestinationDates}`, `Travelers: ${planTravelersPace}`, `Trip length: ${planTripDays}`, `Transport: ${planTransport}`, `Hotel arrangement: ${quoteHotel}`].join("\n");
    const supplierSafeRequirements = internalSummary
      .split("\n")
      .filter(line => !/(budget|預算|预算|customer price|supplier price|底價|底价|佣金|commission)/i.test(line))
      .join("\n")
      .trim();
    const supplierName = suppliers.find(item => item.id === supplierId)?.name ?? "Supplier";
    const budgetDisclosure = budgetVisibleToSuppliers
      ? `\nCustomer budget shared by Klook for this inquiry: ${planBudget || "Not specified"}`
      : "\nCustomer budget withheld by Klook.";
    const text = `${id}\nCustomer: ${selectedCase.customerName}\n\nHi ${supplierName}, please quote for the shared RFQ below.\n\n${supplierSafeRequirements}${budgetDisclosure}\n\n[PRIVATE RFQ] Every other supplier's pricing is withheld.`;
    setSupplierInquiries(current => ({ ...current, [supplierId]: [...(current[supplierId] ?? []), { id, text, caseId: selectedCase.id, customerName: selectedCase.customerName, unread: true }] }));
    enterAnchoredSupplierChat(supplierId);
    setCaseError("");
  }

  return (
    <main className="app-shell">
      {assignmentConfirm && selectedCase && <div className="assignment-confirm-backdrop" role="presentation" onMouseDown={() => !assignmentBusy && setAssignmentConfirm(null)}>
        <section className="assignment-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="assignment-confirm-title" onMouseDown={event => event.stopPropagation()}>
          <div className={`assignment-confirm-icon ${assignmentConfirm.action === "UNASSIGN" ? "cancel" : assignmentConfirm.action === "BLOCKED" ? "blocked" : "assign"}`}>{assignmentConfirm.action === "UNASSIGN" ? <UnlockKeyhole size={22} /> : assignmentConfirm.action === "BLOCKED" ? <AlertTriangle size={22} /> : <Users size={22} />}</div>
          <h2 id="assignment-confirm-title">{assignmentConfirm.action === "UNASSIGN" ? (locale === "zh-TW" ? "取消這次分配？" : "Cancel this assignment?") : assignmentConfirm.action === "BLOCKED" ? (locale === "zh-TW" ? "遊客已被分配" : "Customer already assigned") : (locale === "zh-TW" ? "分配這位遊客？" : "Assign this customer?")}</h2>
          <p>{assignmentConfirm.action === "UNASSIGN"
            ? <>{locale === "zh-TW" ? <><strong>{selectedCase.customerName}</strong> 將從 <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong> 移除，並返回未分配列表。</> : <><strong>{selectedCase.customerName}</strong> will be removed from <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong> and return to the unassigned list.</>}</>
            : assignmentConfirm.action === "BLOCKED"
              ? <><strong>{selectedCase.customerName}</strong> is already assigned to <strong>{suppliers.find(item => item.id === selectedCase.assignedSupplierId)?.name}</strong>. Cancel the current assignment first, then assign this customer to another supplier.</>
              : <>{locale === "zh-TW" ? <><strong>{selectedCase.customerName}</strong> 將被分配給 <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong>。</> : <><strong>{selectedCase.customerName}</strong> will be assigned to <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong>.</>}</>}</p>
          {assignmentConfirm.action === "ASSIGN" && (() => { const supplier = suppliers.find(item => item.id === assignmentConfirm.supplierId); const priceKey = `${assignmentConfirm.supplierId}:${selectedCase.id}`; const base = supplierBasePrices[priceKey] || "Not submitted"; const rate = commissionRates[priceKey] ?? 20; const numericBase = Number(base.replaceAll(",", "")); const finalPrice = Number.isFinite(numericBase) && numericBase > 0 ? Math.round(numericBase * (1 + rate / 100)).toLocaleString() : "Not available"; return <>
            <dl className="assignment-supplier-summary">
              <div><dt>{locale === "zh-TW" ? "供應商" : "Supplier"}</dt><dd>{supplier?.name}</dd></div>
              <div><dt>{locale === "zh-TW" ? "服務城市" : "Service cities"}</dt><dd>{supplier?.regions.join(" · ") || (locale === "zh-TW" ? "未指定" : "Not specified")}</dd></div>
              <div><dt>{locale === "zh-TW" ? "語言" : "Languages"}</dt><dd>{supplier?.languages.join(" · ") || (locale === "zh-TW" ? "未指定" : "Not specified")}</dd></div>
              <div><dt>{locale === "zh-TW" ? "供應商底價" : "Supplier base"}</dt><dd>JPY {base}</dd></div>
              <div><dt>{locale === "zh-TW" ? "遊客最終價格" : "Final customer price"}</dt><dd>JPY {finalPrice}</dd></div>
            </dl>
            <div className="assignment-consequence"><AlertTriangle size={17} /><span><strong>{locale === "zh-TW" ? "需要 Klook 員工確認。" : "Klook employee confirmation required."}</strong> {locale === "zh-TW" ? "分配後，此詢價將立即從其他所有供應商的詢價列表中消失。" : "After assignment, this RFQ will immediately disappear from every other supplier’s inquiry list."}</span></div>
          </>; })()}
          <div className="assignment-confirm-actions">
            {assignmentConfirm.action !== "BLOCKED" && <button onClick={() => setAssignmentConfirm(null)} disabled={assignmentBusy}>{locale === "zh-TW" ? "返回" : "Back"}</button>}
            <button className={assignmentConfirm.action === "UNASSIGN" ? "danger-confirm" : "primary"} onClick={confirmAssignment} disabled={assignmentBusy}>{assignmentConfirm.action === "BLOCKED" ? (locale === "zh-TW" ? "知道了" : "Got it") : assignmentBusy ? (locale === "zh-TW" ? "更新中…" : "Updating…") : (locale === "zh-TW" ? "確認" : "Confirm")}</button>
          </div>
        </section>
      </div>}
      <header className="topbar">
        <div>
          <h1>Klook Custom Tour Collaboration Workspace</h1>
          <p>{user?.name} · {user?.role}</p>
        </div>
        <label className="language">
          <Globe2 size={16} />
          <select value={locale} onChange={e => setLocale(e.target.value as Locale)}>
            <option value="en">English</option>
            <option value="zh-TW">繁體中文</option>
          </select>
        </label>
      </header>

      <section className="workspace">
        <CustomerList locale={locale} cases={cases} suppliers={suppliers} selectedCaseId={supplierChatId || pendingSupplierId ? "" : selectedCaseId} supervisedSupplierId={supervisedSupplierId} priorities={priorities} analyzing={priorityAnalyzing} now={listClock} commercialLocked={commercialPriceLocked} commercialTargetCaseId={selectedCaseId} anchorSupplierId={supplierNeedingAnchor} eligibleAnchorCaseIds={eligibleSupplierAnchorCaseIds} currentUserId={user?.id} supplierColor={supplierColor} onSelect={caseId => { setPendingSupplierId(""); setSupplierChatId(""); setLastSupplierContext(null); setSelectedCaseId(caseId); setWorkspaceConversationTarget("customer"); setTab("CUSTOMER_CHAT"); }} onClaim={caseId => void claimCaseFromCard(caseId)} onRelease={caseId => void releaseCaseFromCard(caseId)} onExitSupervision={() => { setSupervisedSupplierId(""); setMonitoringChannel("THREE_WAY"); }} />

        <section className={`panel center ${quoteWorkspaceOpen ? "plan-editing" : ""} ${selectedCase && !canCommunicate ? "claim-readonly" : ""}`}>
          {selectedCase ? (
            <>
              {pendingSupplierId && <div className="rfq-anchor-picker"><div><MessageCircle size={28} /><strong>Which customer RFQ do you want to discuss?</strong><span>Select a customer card on the left. The RFQ will open above before supplier chat begins.</span><b>Supplier · {suppliers.find(item => item.id === pendingSupplierId)?.name}</b><button onClick={() => setPendingSupplierId("")}>Cancel</button></div></div>}
              <div className="case-header">
                <div>
                  <div className="case-title-line">
                    <h2>{activeSupplierChat?.name ?? selectedCase.customerName}</h2>
                    {activeSupplierChat && <span className="supplier-chat-header-badge"><MessageCircle size={12} />Supplier chat</span>}
                    {caseDetailsCollapsed && <span className={`compact-claim-status ${selectedCase.claimedByUserId ? "locked" : "available"}`}>
                      {selectedCase.claimedByUserId ? <LockKeyhole size={12} /> : <UnlockKeyhole size={12} />}
                      {selectedCase.claimedByUserId ? `Handling now: ${selectedCase.claimedByUserName}` : "Available to claim"}
                    </span>}
                    {caseDetailsCollapsed && selectedCase.claimedByUserId === user?.id && <button className="compact-release" onClick={releaseCase}>
                      <UnlockKeyhole size={12} />Release
                    </button>}
                    {caseDetailsCollapsed && !selectedCase.claimedByUserId && <button className="compact-claim" onClick={claimCase}>
                      <LockKeyhole size={12} />Claim
                    </button>}
                  </div>
                  <p>{activeSupplierChat
                    ? `${supplierChatAnchored ? `Private supplier conversation about ${selectedCase.customerName}` : "General private supplier conversation"} · ${activeSupplierChat.regions.join(" · ")} · ${activeSupplierChat.languages.join(" · ")}`
                    : `${selectedCase.caseNumber} · ${selectedCase.destination} · ${selectedCase.travelDate} · ${selectedCase.travelers} travelers`}</p>
                </div>
              </div>

              <div className={`collapsible-region case-management-region ${caseDetailsCollapsed ? "is-collapsed" : ""}`} aria-hidden={caseDetailsCollapsed}>
                <section className="case-management collapsible-inner">
                <div className="case-lock-row">
                  <div className={`lock-state ${selectedCase.claimedByUserId ? "locked" : "available"}`}>
                    {selectedCase.claimedByUserId ? <LockKeyhole size={14} /> : <UnlockKeyhole size={14} />}
                    <span>{selectedCase.claimedByUserId ? `Handling now: ${selectedCase.claimedByUserName}` : "Available to claim"}</span>
                  </div>
                  {selectedCase.claimedByUserId === user?.id
                    ? <button onClick={releaseCase}><UnlockKeyhole size={14} />Release</button>
                    : <button className="primary" onClick={claimCase} disabled={Boolean(selectedCase.claimedByUserId)}><LockKeyhole size={14} />Claim case</button>}
                </div>
                {caseError && <div className="case-error">{caseError}</div>}
                <div className="case-identifiers">
                  <label><span>Temporary case ID</span><input value={selectedCase.caseNumber} readOnly /></label>
                  <div className="klook-order-binding">
                    <span className="identifier-label">Klook Order Number</span>
                    {bindingOrderNumber ? <div className="order-binding-editor">
                      <input autoFocus value={orderNumberDraft} onChange={e => setOrderNumberDraft(e.target.value)} placeholder="Enter after customer books" />
                      <button onClick={() => setBindingOrderNumber(false)}>Cancel</button>
                      <button className="primary" onClick={saveOrderNumber}>Bind</button>
                    </div> : <div className="order-binding-status">
                      <strong>{selectedCase.orderNumber || "Not booked yet"}</strong>
                      <button onClick={() => setBindingOrderNumber(true)}>{selectedCase.orderNumber ? "Edit number" : "Bind Klook order"}</button>
                    </div>}
                  </div>
                </div>
                </section>
              </div>

              {!activeSupplierChat && <section className={`summary quote-editor ${caseDetailsCollapsed ? "collapsed" : ""}`}>
                <div className="summary-header">
                  <div className="summary-heading">
                    <strong><FileText size={14} />AI Quote Editor</strong>
                    {aiAnalyzing ? <span className="ai-live-state analyzing"><Sparkles size={12} />{locale === "zh-TW" ? "AI 分析中…" : "AI analyzing…"}</span>
                      : pendingSummaryMessages > 0 ? <span className="ai-live-state pending"><AlertCircle size={12} />{pendingSummaryMessages} {locale === "zh-TW" ? "則新訊息可更新報價" : `new message${pendingSummaryMessages > 1 ? "s" : ""} can update this quote`}</span>
                      : aiUpdatedFields.length > 0 ? <span className="ai-live-state updated"><CheckCircle2 size={12} />{locale === "zh-TW" ? "已更新" : "Updated"}: {aiUpdatedFields.join(" · ")}</span>
                      : !caseDetailsCollapsed && <><span className="quote-draft-status">Draft · Version 1</span><span>Internal editing · customer sees only the sent version</span></>}
                  </div>
                  <div className="summary-actions">
                    {!caseDetailsCollapsed && <>
                      <button className="send-summary-button" onClick={() => setQuoteWorkspaceOpen(true)}><FileText size={14} />Open quote workspace</button>
                    </>}
                    <button className="collapse-details" onClick={() => setCaseDetailsCollapsed(value => !value)}>
                      {caseDetailsCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                      {caseDetailsCollapsed ? (locale === "zh-TW" ? "展開案件" : "Show details") : (locale === "zh-TW" ? "收起案件" : "Hide details")}
                    </button>
                  </div>
                </div>
                {summarySendFeedback && <div className="summary-send-feedback"><CheckCircle2 size={13} />{summarySendFeedback}</div>}
                <div className={`collapsible-region summary-body-region ${caseDetailsCollapsed ? "is-collapsed" : ""}`} aria-hidden={caseDetailsCollapsed}>
                  <div className="collapsible-inner">
                    <button className="quote-workspace-launcher" onClick={() => setQuoteWorkspaceOpen(true)}><span><FileText size={18} /></span><div><strong>Quotation & inquiry result</strong><small>One shared result table for supplier inquiries, internal decisions and the customer quote</small></div><div className="quote-launcher-metrics"><b>{quoteCurrency} {quoteAmount || "—"}</b><span>Draft · 3 resource lines</span></div><ChevronUp size={16} /></button>
                  </div>
                </div>
              </section>}

              {quoteWorkspaceOpen && selectedCase && <div className="quote-workspace-backdrop legacy-quote-overlay"><section className={`quote-workspace-page stage-${tripWorkflowStage.toLowerCase()}`} role="dialog" aria-modal="true" aria-labelledby="quote-workspace-title">
                <header className="quote-workspace-header"><div><span className="quote-workspace-kicker">Klook Custom Tour · Trip production workspace</span><h2 id="quote-workspace-title">Trip plan, RFQ & Final Itinerary</h2><p>{selectedCase.customerName} · {selectedCase.destination} · {selectedCase.travelDate} · {selectedCase.travelers} travelers</p></div><div className="quote-workspace-header-actions"><span className={`quote-draft-status stage-${tripWorkflowStage.toLowerCase()}`}>{tripWorkflowStage.replaceAll("_", " ")} · V1</span>{tripWorkflowStage !== "TRIP_PLAN" && <button onClick={() => setQuotePreviewOpen(true)}><Eye size={14} />Customer preview</button>}<button className="quote-workspace-close" onClick={() => setQuoteWorkspaceOpen(false)}><X size={17} /></button></div></header>
                <div className="trip-workflow-steps">{[
                  ["TRIP_PLAN", "1", "Trip plan"], ["RFQ_COLLABORATION", "2", "Supplier RFQ"], ["KLOOK_FINAL_REVIEW", "3", "Klook final"], ["WAITING_CUSTOMER", "4", "Customer confirmation"], ["ASSIGNED", "5", "Assigned"]
                ].map(([stage, number, label]) => { const order = ["TRIP_PLAN", "RFQ_COLLABORATION", "KLOOK_FINAL_REVIEW", "WAITING_CUSTOMER", "CUSTOMER_CONFIRMED", "ASSIGNED"]; const currentIndex = order.indexOf(tripWorkflowStage); const stageIndex = order.indexOf(stage as typeof tripWorkflowStage); const complete = currentIndex > stageIndex || (stage === "WAITING_CUSTOMER" && tripWorkflowStage === "CUSTOMER_CONFIRMED"); return <div key={stage} className={`${tripWorkflowStage === stage || (stage === "WAITING_CUSTOMER" && tripWorkflowStage === "CUSTOMER_CONFIRMED") ? "active" : ""} ${complete ? "complete" : ""}`}><b>{complete ? "✓" : number}</b><span>{label}</span></div>; })}</div>
                <div className="quote-workspace-legend"><strong>Cell status</strong><span className="legend-empty">No information</span><span className="legend-ai">AI extracted</span><span className="legend-supplier">Supplier response</span><span className="legend-confirmed">Klook confirmed</span><span className="legend-risk">Conflict / expired</span><em>The table structure is permanent. Empty cells stay visible.</em></div>
                <div className="quote-workspace-body">
                  <aside className="workspace-customer-rail"><header><strong>Customers</strong><span>Select a case to open its customer-only chat</span></header>{cases.map(item => <button key={item.id} className={`${item.id === selectedCaseId ? "active" : ""}`} onClick={() => { setSelectedCaseId(item.id); setWorkspaceConversationTarget("customer"); }}><div className="rail-card-identity"><span>{item.customerName.slice(0, 1)}</span><strong>{item.customerName}</strong>{item.id === selectedCaseId && <b>Active</b>}</div><dl><div><dt>Case ID</dt><dd>{item.caseNumber}</dd></div><div><dt>Trip</dt><dd>{item.destination} · {item.travelDate}</dd></div><div><dt>Guests</dt><dd>{item.travelers} travelers · {item.channel}</dd></div><div><dt>Handling</dt><dd>{item.claimedByUserName || "Unclaimed"}</dd></div><div><dt>Order</dt><dd>{item.orderNumber || "Not booked"}</dd></div></dl></button>)}</aside>
                  <div className="trip-production-center">
                  <main className="quote-result-area">
                    <section className="trip-plan-hero"><span>Editable trip concept · Klook owned</span><input aria-label="Trip title" value={tripTitle} onChange={event => setTripTitle(event.target.value)} onBlur={() => recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Edited the trip title")} /><textarea aria-label="Trip introduction" value={tripIntroduction} onChange={event => setTripIntroduction(event.target.value)} onBlur={() => recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Edited the trip introduction")} /></section>
                    <div className="quote-result-toolbar"><div><strong>{tripWorkflowStage === "TRIP_PLAN" ? "Editable Travel Plan" : "Supplier RFQ Result"}</strong><span>{tripWorkflowStage === "TRIP_PLAN" ? "Complete the plan together with the customer before any supplier inquiry" : "Supplier collaboration updates structured fields; every change remains auditable"}</span></div><button className="generate-summary" onClick={generateAiSummary}><Sparkles size={13} />Update from customer chat</button></div>
                    <div className="quote-fixed-table" role="table" aria-label="Quotation and inquiry results">
                      <div className="quote-table-row quote-table-head" role="row"><span>Resource</span><span>Customer requirement</span><span>Supplier inquiry result</span><span>Internal cost</span><span>Customer quote</span><span>Status</span></div>
                      <button className={`quote-table-row ${quoteSelectedLine === "hotel" ? "selected" : ""}`} onClick={() => setQuoteSelectedLine("hotel")} role="row"><strong>Hotel</strong><span className="cell-ai">{quoteHotel || ""}</span><span className="cell-empty"></span><span className="cell-empty"></span><span className="cell-empty"></span><span className="status-empty">Not requested</span></button>
                      <div className={`quote-table-row ${quoteSelectedLine === "vehicle" ? "selected" : ""}`} onClick={() => setQuoteSelectedLine("vehicle")} role="row"><strong>Vehicle & driver</strong><span className="cell-ai">Private transport requested</span><span className={supplierVehicleResult ? "cell-supplier editable-cell" : "cell-empty editable-cell"}><textarea aria-label="Vehicle supplier result" value={supplierVehicleResult} onChange={event => setSupplierVehicleResult(event.target.value)} onBlur={() => recordTripEdit("Supplier S2", "SUPPLIER", "Edited Vehicle & driver inquiry result")} placeholder="Supplier response" /></span><span className={supplierVehicleCost ? "cell-supplier editable-cell" : "cell-empty editable-cell"}><input aria-label="Vehicle internal cost" value={supplierVehicleCost} onChange={event => setSupplierVehicleCost(event.target.value.replace(/[^\d,.]/g, ""))} onBlur={() => recordTripEdit("Supplier S2", "SUPPLIER", "Edited Vehicle & driver net cost")} placeholder="Net cost" /></span><span className={tripWorkflowStage === "TRIP_PLAN" || tripWorkflowStage === "RFQ_COLLABORATION" ? "cell-empty" : "cell-confirmed"}>{tripWorkflowStage === "TRIP_PLAN" || tripWorkflowStage === "RFQ_COLLABORATION" ? "" : "JPY 98,000"}</span><span className={supplierVehicleResult ? "status-supplier" : "status-empty"}>{supplierVehicleResult ? "Supplier updated" : "Waiting"}</span></div>
                      <div className={`quote-table-row ${quoteSelectedLine === "guide" ? "selected" : ""}`} onClick={() => setQuoteSelectedLine("guide")} role="row"><strong>Guide</strong><span className="cell-ai">{summary?.language ? `${summary.language} service` : ""}</span><span className={supplierGuideResult ? "cell-supplier editable-cell" : "cell-empty editable-cell"}><textarea aria-label="Guide supplier result" value={supplierGuideResult} onChange={event => setSupplierGuideResult(event.target.value)} onBlur={() => recordTripEdit("Supplier S3", "SUPPLIER", "Edited Guide inquiry result")} placeholder="Supplier response" /></span><span className={supplierGuideCost ? "cell-supplier editable-cell" : "cell-empty editable-cell"}><input aria-label="Guide internal cost" value={supplierGuideCost} onChange={event => setSupplierGuideCost(event.target.value.replace(/[^\d,.]/g, ""))} onBlur={() => recordTripEdit("Supplier S3", "SUPPLIER", "Edited Guide net cost")} placeholder="Net cost" /></span><span className="cell-empty"></span><span className={supplierGuideResult ? "status-supplier" : "status-empty"}>{supplierGuideResult ? "Review result" : "Waiting"}</span></div>
                      <button className={`quote-table-row ${quoteSelectedLine === "tickets" ? "selected" : ""}`} onClick={() => setQuoteSelectedLine("tickets")} role="row"><strong>Tickets / experiences</strong><span className="cell-ai">{summary?.mustVisit.join(" · ") || ""}</span><span className="cell-empty"></span><span className="cell-empty"></span><span className="cell-empty"></span><span className="status-empty">Waiting</span></button>
                      <button className={`quote-table-row ${quoteSelectedLine === "other" ? "selected" : ""}`} onClick={() => setQuoteSelectedLine("other")} role="row"><strong>Other service</strong><span className="cell-empty"></span><span className="cell-empty"></span><span className="cell-empty"></span><span className="cell-empty"></span><span className="status-empty">No information</span></button>
                    </div>
                    <section className="quote-composition"><div className="quote-composition-title"><div><strong>Final Itinerary composition</strong><span>Klook-only customer price · supplier costs never enter the customer document</span></div><div><label>Currency<select value={quoteCurrency} onChange={event => setQuoteCurrency(event.target.value)}><option>JPY</option><option>USD</option><option>HKD</option><option>TWD</option><option>CNY</option></select></label><label>Total<input value={quoteAmount} onChange={event => setQuoteAmount(event.target.value.replace(/[^\d,.]/g, ""))} placeholder="180,000" /></label><label>Valid until<input type="date" value={quoteValidUntil} onChange={event => setQuoteValidUntil(event.target.value)} /></label></div></div>
                      <div className="quote-composition-grid"><label><span>Itinerary</span><textarea value={quoteItinerary} onChange={event => setQuoteItinerary(event.target.value)} /></label><label><span>Includes</span><textarea value={quoteInclusions} onChange={event => setQuoteInclusions(event.target.value)} /></label><label><span>Excludes</span><textarea value={quoteExclusions} onChange={event => setQuoteExclusions(event.target.value)} /></label><label><span>Service terms</span><textarea value={quoteTerms} onChange={event => setQuoteTerms(event.target.value)} /></label></div>
                      <div className="quote-attachments customer-safe-files"><div><Paperclip size={13} /><strong>Customer-safe attachments</strong><span>Only files uploaded here can appear in the customer proposal</span></div><label><input type="file" accept=".pdf,.jpg,.jpeg,.png" multiple onChange={event => setQuoteAttachments(current => [...current, ...Array.from(event.target.files ?? []).map(file => file.name)])} />Add approved file</label>{quoteAttachments.map(file => <button key={file} onClick={() => setQuoteAttachments(current => current.filter(item => item !== file))}>{file}<X size={10} /></button>)}</div>
                      <div className="trip-workflow-actions">{tripWorkflowStage === "TRIP_PLAN" && <button className="primary" onClick={generateStructuredRfq}>Generate supplier RFQ</button>}{tripWorkflowStage === "RFQ_COLLABORATION" && <><button onClick={simulateSupplierCollaboration}>Prototype: supplier updates</button><button className="primary" disabled={!supplierVehicleResult && !supplierGuideResult} onClick={generateFinalItinerary}>Generate Final Itinerary</button></>}{tripWorkflowStage === "KLOOK_FINAL_REVIEW" && <button className="primary" onClick={() => setQuotePreviewOpen(true)}><Eye size={14} />Review Final Itinerary</button>}{tripWorkflowStage === "WAITING_CUSTOMER" && <><span>Final Itinerary sent · waiting for customer confirmation</span><button className="primary" onClick={confirmFinalItineraryAsCustomer}>Prototype: customer confirms</button></>}{tripWorkflowStage === "CUSTOMER_CONFIRMED" && <><span className="confirmation-ready"><CheckCircle2 size={14} />Customer confirmed · assignment unlocked</span><button className="primary" onClick={() => void assignConfirmedSupplier()}>Assign Supplier S2</button></>}{tripWorkflowStage === "ASSIGNED" && <span className="confirmation-ready"><CheckCircle2 size={14} />Supplier assigned · service delivery under Klook monitoring</span>}</div>
                    </section>
                  </main>
                  <aside className="quote-linked-chat"><header><div><strong>{workspaceConversationTarget === "customer" ? selectedCase.customerName : suppliers.find(item => item.id === workspaceConversationTarget)?.name ?? "Supplier"}</strong><span>{workspaceConversationTarget === "customer" ? "WhatsApp · Customer-visible conversation" : `Private supplier RFQ · Linked to ${quoteSelectedLine}`}</span></div><span className={workspaceConversationTarget === "customer" ? "customer-channel" : "internal-channel"}>{workspaceConversationTarget === "customer" ? <><Globe2 size={10} />Customer</> : <><LockKeyhole size={10} />Internal RFQ</>}</span></header>
                    <div className="quote-chat-context"><span>Conversation focus</span><strong>{workspaceConversationTarget === "customer" ? "Complete the travel plan together" : `Collaborate on ${quoteSelectedLine === "vehicle" ? "Vehicle & driver" : quoteSelectedLine === "guide" ? "Guide" : quoteSelectedLine}`}</strong><small>The editable document above remains the single source of truth.</small></div>
                    <div className="quote-chat-messages">{workspaceConversationTarget === "customer" ? <><article><strong>{selectedCase.customerName}</strong><p>We want a relaxed private trip with enough time for the children.</p></article><article className="supplier"><strong>Klook Travel Planner</strong><p>I am updating the travel plan above as we speak. I will send you the mobile PDF for confirmation.</p></article></> : <><article><strong>Klook Agent</strong><p>Please review the approved travel plan above and complete the highlighted RFQ fields.</p></article><article className="supplier"><strong>{suppliers.find(item => item.id === workspaceConversationTarget)?.name}</strong><p>We are reviewing availability and will update the shared inquiry table directly.</p></article><div className="internal-file-vault"><div><LockKeyhole size={14} /><span><strong>Supplier_internal_quote.pdf</strong><small>INTERNAL RFQ FILE · Customer sharing blocked</small></span></div><button disabled>Customer sharing blocked</button></div></>}</div>
                    <section className="trip-edit-history"><header><strong>Version & edit history</strong><span>{tripEditLog.length} recorded events</span></header>{tripEditLog.length === 0 ? <p>No edits recorded yet. Every Klook and supplier change will appear here.</p> : tripEditLog.slice(0, 6).map(entry => <article key={entry.id}><b>{entry.actor}</b><span>{entry.role}</span><p>{entry.action}</p><time>{new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></article>)}</section>
                    <div className="quote-linked-composer"><textarea placeholder={workspaceConversationTarget === "customer" ? `Message ${selectedCase.customerName} on WhatsApp…` : `Private message about ${quoteSelectedLine}…`} /><button><Send size={14} />Send</button></div>
                  </aside>
                  </div>
                  <aside className="workspace-supplier-rail"><header><strong>Suppliers</strong><span>Supplier cards remain fixed throughout the workflow</span></header><div className="selected-party-card"><small>Current conversation</small><strong>{workspaceConversationTarget === "customer" ? selectedCase.customerName : suppliers.find(item => item.id === workspaceConversationTarget)?.name}</strong><span>{workspaceConversationTarget === "customer" ? "Customer · WhatsApp" : `Supplier · ${workspaceConversationTarget.toUpperCase()}`}</span></div>{suppliers.slice(0, 5).map(item => <button key={item.id} className={workspaceConversationTarget === item.id ? "active" : ""} onClick={() => setWorkspaceConversationTarget(item.id)}><span>{item.name.slice(0, 1)}</span><div><strong>{item.name}</strong><small>ID · {item.id.toUpperCase()} · {item.regions.slice(0, 2).join(" · ")}</small></div>{workspaceConversationTarget === item.id && <CheckCircle2 size={13} />}</button>)}<div className="supplier-rail-note"><LockKeyhole size={13} /><span><strong>Private channels</strong><small>Supplier messages and files never enter customer chat.</small></span></div></aside>
                </div>
              </section></div>}

              {quoteWorkspaceOpen && selectedCase && activeSupplierChat && !supplierChatAnchored && <section className="supplier-general-chat-context" style={worksheetHeight ? { height: worksheetHeight, flex: "none" } : undefined}><header><div><span>PRIVATE SUPPLIER CHAT</span><strong>与 {activeSupplierChat.name} 私聊</strong></div></header><div className="supplier-general-chat-empty"><MessageCircle size={28} /><strong>General supplier private chat</strong><p>No customer task is attached. Select a related customer task on the left if you want to use it as the discussion target.</p><span>Only customers already inquired with or assigned to {activeSupplierChat.name} can be selected.</span></div></section>}
              {quoteWorkspaceOpen && selectedCase && (!activeSupplierChat || supplierChatAnchored) && <section className={`embedded-plan-editor document-step-${workspaceDocumentStep}`} style={worksheetHeight ? { height: worksheetHeight, flex: "none" } : undefined}>
                <header><div className="document-stage-title"><span>{locale === "zh-TW" ? "目前操作" : "CURRENT OPERATION"}</span><strong>{currentOperationTitle}</strong></div></header>
                {workspaceDocumentStep === 3 ? <div className="embedded-itinerary-monitor">
                  <div className="itinerary-monitor-heading"><span><b>{selectedCase.customerName}</b><small>{locale === "zh-TW" ? "供應商與遊客共同編輯 · Klook 全程監控" : "Supplier and traveler co-editing · Monitored by Klook"}</small></span><strong>{activeSupplierChat?.name ?? suppliers.find(item => item.id === supervisedSupplierId)?.name}</strong></div>
                  <div className="itinerary-monitor-grid"><label><span>{locale === "zh-TW" ? "詳細日程安排" : "Detailed itinerary"}</span><textarea value={quoteItinerary} onChange={event => setQuoteItinerary(event.target.value)} placeholder={locale === "zh-TW" ? "按日期與時間填寫接送、活動、用餐及返回安排…" : "Add pickup, activities, meals and return arrangements by date and time…"} /></label><label><span>{locale === "zh-TW" ? "服務細節、集合地點與備註" : "Service details, meeting point and notes"}</span><textarea value={quoteInclusions} onChange={event => setQuoteInclusions(event.target.value)} /></label></div>
                </div> : <div className="embedded-plan-table">
                  <div className="embedded-plan-head"><span>{planUi.item}</span><span>{planUi.information}</span><span>{planUi.action}</span></div>
                  <div><strong>{planUi.destination}</strong><textarea value={planDestinationDates} onChange={event => setPlanDestinationDates(event.target.value)} /><button onClick={() => preparePlanQuestion(locale === "zh-TW" ? "請確認這次旅行要去的地點。" : "Please confirm the destination or destinations for this trip.")}>{planUi.ask}</button></div>
                  <div><strong>{planUi.travelers}</strong><textarea value={planTravelersPace} onChange={event => setPlanTravelersPace(event.target.value)} /><button onClick={() => preparePlanQuestion(locale === "zh-TW" ? "請確認一共有幾位旅客，包括成人和兒童人數。" : "Please confirm the total number of travelers, including adults and children.")}>{planUi.ask}</button></div>
                  <div><strong>{planUi.days}</strong><textarea value={planTripDays} onChange={event => setPlanTripDays(event.target.value)} /><button onClick={() => preparePlanQuestion(locale === "zh-TW" ? "請確認這次旅行一共需要安排幾天。" : "Please confirm how many days Klook should plan for this trip.")}>{planUi.ask}</button></div>
                  <div><strong>{planUi.transport}</strong><textarea value={planTransport} onChange={event => setPlanTransport(event.target.value)} /><button onClick={() => preparePlanQuestion(locale === "zh-TW" ? "請確認希望使用包車、公共交通，還是兩者結合。" : "Please confirm whether you prefer a private vehicle, public transport, or a combination.")}>{planUi.ask}</button></div>
                  <div><strong>{planUi.hotel}</strong><textarea value={quoteHotel} onChange={event => setQuoteHotel(event.target.value)} /><button onClick={() => preparePlanQuestion(locale === "zh-TW" ? "酒店由您自行安排，還是需要 Klook 一起安排？" : "Will you arrange the hotel yourself, or should Klook include the hotel arrangement?")}>{planUi.ask}</button></div>
                </div>}
                {workspaceDocumentStep === 2 && <section className={`rfq-pricing-control compact-commercial-line ${commercialPriceSettled ? "settled" : "locked-internal"}`}>{commercialPriceSettled ? <><span className="commercial-lock-label"><LockKeyhole size={13} />Final price</span><div className="compact-price-cell final-only"><small>Klook customer price · commission included</small><strong>{quoteCurrency} {quoteAmount}</strong></div><span className="commercial-complete">✓ Both confirmed</span><button className="generate-itinerary-from-pricing" onClick={generateFinalItinerary}><FileText size={14} />Generate Itinerary Webpage</button></> : <><span className="commercial-lock-label"><LockKeyhole size={13} />Internal only</span><div className="compact-price-cell budget-reference"><small>Customer total budget</small><strong>{planBudget || "—"}</strong></div><div className="compact-price-cell"><small>Supplier base · {activeSupplierChat?.name ?? "Select supplier"}</small><span><b>{quoteCurrency}</b><input aria-label="Supplier base price" disabled={!activePricingSupplierId} value={supplierBasePrice} onChange={event => { const value = event.target.value.replace(/[^\d,.]/g, ""); setSupplierBasePrices(current => ({ ...current, [activePriceKey]: value })); setSupplierPriceConfirmations(current => ({ ...current, [activePriceKey]: false })); }} placeholder={activePricingSupplierId ? "120,000" : "Select supplier"} /></span><button className={supplierPriceConfirmed ? "confirmed" : "pending-confirmation"} disabled={!activePricingSupplierId || !supplierBasePrice.trim()} onClick={() => setSupplierPriceConfirmations(current => ({ ...current, [activePriceKey]: true }))}>{supplierPriceConfirmed ? "✓ Supplier confirmed" : "Supplier confirm"}</button></div><div className="compact-price-cell"><small>Klook final price · commission included · {activeCommissionRate}%</small><span><b>{quoteCurrency}</b><input aria-label="Klook customer price" value={quoteAmount} readOnly placeholder="148,000" /></span><button className={klookPriceConfirmed ? "confirmed" : "pending-confirmation"} disabled={!quoteAmount.trim()} onClick={() => setKlookPriceConfirmed(true)}>{klookPriceConfirmed ? "✓ Klook confirmed" : "Klook confirm"}</button></div>{supplierPriceConfirmed && klookPriceConfirmed && <button className="generate-itinerary-from-pricing" onClick={() => { completeCommercialPrice(); generateFinalItinerary(); }}><FileText size={14} />Generate Final Itinerary Webpage</button>}</>}</section>}
                <footer className={supplierChatId ? "hidden-in-supplier-chat" : ""}><span /><div className="embedded-plan-footer-actions"><button onClick={() => setQuotePreviewOpen(true)}><FileText size={15} />{planUi.preview}</button><button className="primary generate-rfq-entry" disabled={aiAnalyzing} onClick={() => void generateRequirementsFromChat()}><Sparkles size={14} />{aiAnalyzing ? (locale === "zh-TW" ? "正在整理需求…" : "Extracting requirements…") : (locale === "zh-TW" ? "AI 生成需求" : "AI Generate Requirements")}</button></div></footer>
              </section>}
              {quoteWorkspaceOpen && selectedCase && !activeSupplierChat && selectedCaseQuoteSuppliers.length > 0 && <section className="customer-rfq-comparison" data-visibility="klook-only">
                <div className="single-price-comparison">
                  <div key={`${comparisonSupplier?.id}-${comparisonSupplierPrice}`} className="comparison-price-flap"><strong>{comparisonSupplierPrice ? `${quoteCurrency} ${comparisonSupplierPrice}` : ""}</strong></div>
                  <nav aria-label="Choose supplier quote">{selectedCaseQuoteSuppliers.map(supplier => <button key={supplier.id} className={comparisonSupplier?.id === supplier.id ? "active" : ""} onClick={() => setPricingComparisonSupplierIdState(supplier.id)}><i className={`presence-dot ${supplier.online ? "online" : ""}`} />{supplier.name}</button>)}</nav>
                </div>
              </section>}
              {quoteWorkspaceOpen && selectedCase && <div className="workspace-vertical-splitter" role="separator" aria-label="Resize worksheet and conversation" aria-orientation="horizontal" onPointerDown={startWorksheetResize}><span /></div>}

              {quotePreviewOpen && selectedCase && <div className="quote-preview-backdrop" onMouseDown={() => setQuotePreviewOpen(false)}><section className="quote-preview mobile-pdf-preview" role="dialog" aria-modal="true" aria-labelledby="quote-preview-title" onMouseDown={event => event.stopPropagation()}>
                <button className="quote-preview-close" onClick={() => setQuotePreviewOpen(false)}><X size={15} /></button>
                <div className="mobile-pdf-badge"><Globe2 size={13} />Secure mobile webpage · Version 1</div>
                {tripWorkflowStage === "TRIP_PLAN" ? <>
                  <div className="requirement-letter-header"><div className="klook-letter-brand">KLOOK <span>CUSTOM TOURS</span></div><small>Travel requirement confirmation</small><h2 id="quote-preview-title">Dear {selectedCase.customerName},</h2><p>Thank you for choosing Klook. We are preparing a personalized journey based on your conversation with our travel planner. Please review the essential requirements below before we begin supplier planning.</p><div className="requirement-trip-title"><span>Your custom tour</span><strong>{planDestinationDates || selectedCase.destination} Custom Journey</strong><small>Designed around your group, preferred transport and hotel arrangement</small></div></div>
                  <div className="quote-preview-content requirement-items"><article><b>01</b><div><span>Destination</span><p>{planDestinationDates}</p></div></article><article><b>02</b><div><span>Travelers</span><p>{planTravelersPace}</p></div></article><article><b>03</b><div><span>Trip length</span><p>{planTripDays}</p></div></article><article><b>04</b><div><span>Transport</span><p>{planTransport}</p></div></article><article><b>05</b><div><span>Hotel arrangement</span><p>{quoteHotel}</p></div></article></div>
                  <footer className="requirement-letter-footer"><p>Confirming these details allows Klook to continue planning. This document contains no price and creates no payment commitment.</p><div><span><strong>Klook Custom Tours</strong><small>Travel Planning Team</small></span><em>Prepared for {selectedCase.customerName}</em></div></footer>
                </> : <>
                  <small>Customer webpage · Internal RFQ and supplier costs hidden</small><h2 id="quote-preview-title">{tripTitle}</h2><p className="quote-preview-subtitle">Live Itinerary · Prepared and priced by Klook Travel Planner</p><p className="quote-preview-introduction">{tripIntroduction}</p>
                  <div className="quote-preview-price"><strong>{quoteCurrency} {quoteAmount || "—"}</strong><span>{quoteBasis === "TOTAL" ? "Total price" : "Price per person"} · {selectedCase.travelers} travelers</span><b>Valid until {quoteValidUntil || "—"}</b></div>
                  <div className="quote-preview-content"><article><span>Itinerary</span><p>{quoteItinerary}</p></article><article><span>Hotel</span><p>{quoteHotel}</p></article><article><span>Includes</span><p>{quoteInclusions}</p></article><article><span>Excludes</span><p>{quoteExclusions}</p></article><article><span>Service terms</span><p>{quoteTerms}</p></article>{quoteAttachments.length > 0 && <article><span>Attachments</span><p>{quoteAttachments.join(" · ")}</p></article>}</div>
                </>}
                <div className="quote-preview-actions"><button onClick={() => setQuotePreviewOpen(false)}>{locale === "zh-TW" ? "返回編輯" : "Back to edit"}</button>{tripWorkflowStage === "TRIP_PLAN" && intakeConfirmationStatus !== "WAITING" && <button className="primary" disabled={sendingSummary || !canCommunicate || !planDestinationDates.trim() || !planTravelersPace.trim() || !planTripDays.trim() || !planTransport.trim() || !quoteHotel.trim()} onClick={() => void sendTravelPlanPdf()}><Send size={14} />{sendingSummary ? (locale === "zh-TW" ? "發送中…" : "Sending…") : (locale === "zh-TW" ? "發送需求確認連結" : "Send confirmation link")}</button>}{tripWorkflowStage === "KLOOK_FINAL_REVIEW" && <button className="primary" disabled={sendingSummary || !canCommunicate || !quoteAmount.trim() || !quoteValidUntil || !quoteItinerary.trim() || !quoteTerms.trim()} onClick={() => void sendOfficialQuote()}><Send size={14} />{sendingSummary ? "Sending…" : "Publish & Send Web URL"}</button>}{(intakeConfirmationStatus === "WAITING" || tripWorkflowStage === "WAITING_CUSTOMER") && <button className="primary" onClick={() => { const requirementStage = tripWorkflowStage === "TRIP_PLAN"; setQuotePreviewOpen(false); setIntakeConfirmationStatus("CONFIRMED"); if (tripWorkflowStage === "WAITING_CUSTOMER") setTripWorkflowStage("CUSTOMER_CONFIRMED"); setIntakeMessages(current => [...current, intakeMessage(selectedCase.customerName, "CUSTOMER", requirementStage ? "I confirm these five travel requirements. I can continue replying here if anything changes." : "I confirm this itinerary webpage version. I can continue replying here if anything changes.")]); recordTripEdit(selectedCase.customerName, "CUSTOMER", requirementStage ? "Confirmed five-point travel requirements · no price commitment" : "Confirmed itinerary webpage Version 1 from the secure URL"); }}><CheckCircle2 size={14} />{tripWorkflowStage === "TRIP_PLAN" ? "Confirm these details" : "Confirm this version"}</button>}</div>
              </section></div>}

              {supervisedSupplierId && selectedCase.assignedSupplierId === supervisedSupplierId && <div className="monitoring-channel-bar"><span><Users size={13} /><b>Three-party monitoring</b><small>{joinedMonitoringTalk ? "Klook joined" : "Observe only"}</small></span><div><button className={monitoringChannel === "CUSTOMER" ? "active" : ""} onClick={() => { setMonitoringChannel("CUSTOMER"); setSupplierChatId(""); }}>Back to customer</button><button className={monitoringChannel === "SUPPLIER" ? "active" : ""} onClick={() => { setMonitoringChannel("SUPPLIER"); enterAnchoredSupplierChat(supervisedSupplierId); }}>Back to supplier</button><button className="join-monitoring-talk" onClick={() => { setMonitoringChannel("THREE_WAY"); setJoinedMonitoringTalk(true); }}>{joinedMonitoringTalk ? "Joined" : "Join talk"}</button></div></div>}
              {supervisedSupplierId && selectedCase.assignedSupplierId === supervisedSupplierId && monitoringChannel === "THREE_WAY" ? <section className="three-way-monitor"><header><strong>{selectedCase.customerName}</strong><span>↔</span><strong>{suppliers.find(item => item.id === supervisedSupplierId)?.name}</strong><b>Klook monitoring</b></header><div><article><strong>{selectedCase.customerName}</strong><p>Could we confirm tomorrow's pickup time?</p></article><article className="supplier"><strong>{suppliers.find(item => item.id === supervisedSupplierId)?.name}</strong><p>Yes, the driver will arrive at 09:00. We will update the itinerary worksheet.</p></article>{joinedMonitoringTalk && <article className="klook"><strong>Klook</strong><p>Klook has joined this service conversation.</p></article>}</div>{joinedMonitoringTalk && <footer><textarea placeholder="Reply to the monitored three-party conversation…" /><button><Send size={13} />Send</button></footer>}</section> : supplierChatId && suppliers.find(item => item.id === supplierChatId) ? <SupplierDirectConversation supplier={suppliers.find(item => item.id === supplierChatId)!} inquiries={supplierChatAnchored ? (supplierInquiries[supplierChatId] ?? []).filter(inquiry => inquiry.caseId === selectedCase.id) : []} showPriceComparison={false} linkedSuppliers={[]} selectedPricingSupplierId={activePricingSupplierId} canSend={supplierChatAnchored ? canCommunicate : Boolean(user)} onSelectSupplier={setPricingComparisonSupplierId} onRequestQuote={() => sendSupplierInquiry(supplierChatId)} /> : <>
              <div className="conversation-header">
                <div>
                  <strong>{locale === "zh-TW" ? "遊客對話" : "Customer Conversation"}</strong>
                  <span>WhatsApp / IM · Customer-visible conversation only</span>
                </div>
              </div>

              <div className="messages" ref={customerMessagesRef}>
                {(intakeActive || Object.keys(intakeAnswers).length > 0) && <section className="intake-progress-card"><header><div><Bot size={15} /><span><strong>Klook Trip Assistant</strong><small>{intakePaused ? "Paused by human agent" : intakeConfirmationStatus === "WAITING" ? "Waiting for customer confirmation" : "Collecting requirements in WhatsApp"}</small></span></div><b>{Object.keys(intakeAnswers).length}/{intakeTopics.length}</b></header><div>{intakeTopics.map(topic => <span key={topic.id} className={intakeAnswers[topic.id] ? "complete" : "missing"}>{intakeAnswers[topic.id] && <CheckCircle2 size={9} />}{topic.label}</span>)}</div>{intakeActive && !intakePaused && <button className="prototype-incoming-reply" onClick={simulateNextCustomerAnswer}>Prototype: receive next WhatsApp reply</button>}</section>}
                {visibleMessages.map(message => (
                  <article key={message.id} className={`message ${message.senderId === user?.id || message.senderName === "Klook Trip Assistant" ? "mine" : ""} ${message.senderName === "Klook Trip Assistant" ? "intake-agent-message" : ""} ${message.tab === "INTERNAL_CHAT" ? "internal-message" : ""} ${message.kind === "SUMMARY_TO_CUSTOMER" ? "summary-message" : ""} ${message.kind === "SUMMARY_TO_INTERNAL" ? "internal-summary-message" : ""}`}>
                    {message.tab === "INTERNAL_CHAT" && message.kind !== "SUMMARY_TO_INTERNAL" && (
                      <div className="internal-message-banner">
                        <span><LockKeyhole size={11} />{locale === "zh-TW" ? "內部訊息 · 遊客不可見" : "INTERNAL · HIDDEN FROM CUSTOMER"}</span>
                      </div>
                    )}
                    {message.kind === "SUMMARY_TO_INTERNAL" && (
                      <div className="internal-summary-banner">
                        <span><LockKeyhole size={12} />{locale === "zh-TW" ? "內部專用" : "INTERNAL ONLY"}</span>
                        <b>{locale === "zh-TW" ? "AI 案件摘要" : "AI CASE SUMMARY"}</b>
                      </div>
                    )}
                    <strong>{message.kind === "SUMMARY_TO_CUSTOMER"
                      ? message.text.startsWith("[TRAVEL_PLAN_WEB]") ? (locale === "zh-TW" ? "Klook 旅遊方案網頁" : "Klook Travel Plan Webpage") : message.text.startsWith("[FINAL_ITINERARY_WEB]") ? (locale === "zh-TW" ? "Klook 最終行程網頁" : "Klook Final Itinerary Webpage") : (locale === "zh-TW" ? "已發送給客戶的行程摘要" : "Trip summary sent to customer")
                      : message.kind === "SUMMARY_TO_INTERNAL"
                        ? (locale === "zh-TW" ? `由 ${message.senderName} 發送至內部通訊` : `Sent to internal chat by ${message.senderName}`)
                        : message.senderName === "Klook Trip Assistant" ? <><Bot size={11} />Klook Trip Assistant</> : message.senderName}</strong>
                    {message.text.includes("_WEB]") ? <div className="whatsapp-pdf-card"><div><Globe2 size={24} /><span><b>{message.text.match(/url=([^\n]+)/)?.[1] ?? "Secure Klook itinerary URL"}</b><small>Responsive webpage · Customer-safe · Versioned</small></span></div><p>Open the itinerary webpage, confirm this version, then continue replying in WhatsApp whenever needed.</p><button onClick={() => setQuotePreviewOpen(true)}><Eye size={12} />Open itinerary webpage</button></div> : <p>{message.text}</p>}
                    <time>{new Date(message.createdAt).toLocaleTimeString()}</time>
                  </article>
                ))}
                {intakeConfirmationStatus !== "NONE" && <section className="trip-confirmation-card"><header><div><small>Klook Trip Requirement Alignment</small><strong>{selectedCase.destination} Family Custom Tour</strong></div><span className={`confirmation-state ${intakeConfirmationStatus.toLowerCase()}`}>{intakeConfirmationStatus.replaceAll("_", " ")}</span></header><dl>{intakeTopics.map(topic => <div key={topic.id}><dt>{topic.label}</dt><dd>{intakeAnswers[topic.id] || "Not confirmed"}</dd></div>)}</dl><footer>{intakeConfirmationStatus === "WAITING" && <><button onClick={resetIntakeForChanges}>Customer asks for changes</button><button className="primary" onClick={() => { setIntakeConfirmationStatus("CONFIRMED"); setIntakeMessages(current => [...current, intakeMessage(selectedCase.customerName, "CUSTOMER", "This looks good. Please continue.")]); }}>Prototype: customer says it looks good</button></>}{intakeConfirmationStatus === "CONFIRMED" && <button className="primary" onClick={() => setIntakeConfirmationStatus("KLOOK_APPROVED")}>Klook marks plan ready</button>}{intakeConfirmationStatus === "KLOOK_APPROVED" && <button className="primary" onClick={() => { generateStructuredRfq(); setQuoteWorkspaceOpen(true); setInquirySelectionMode(true); }}><FileText size={13} />Generate Supplier RFQ</button>}</footer></section>}
              </div>

              <div className="composer customer-only-composer">
                {!canCommunicate && <div className="claim-required-notice"><LockKeyhole size={13} />{locale === "zh-TW" ? "接手此遊客後才能發送訊息" : "Claim this customer to send messages"}</div>}
                <textarea value={draft} disabled={!canCommunicate || !customerImConnected} onChange={e => setDraft(e.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder={!canCommunicate ? (locale === "zh-TW" ? "請先接手此遊客…" : "Claim this customer before communicating…") : !customerImConnected ? (locale === "zh-TW" ? "遊客 IM 已斷開" : "Customer IM disconnected") : (locale === "zh-TW" ? "發訊息給遊客…" : "Message to the customer…")} />
                <button className="primary composer-send" disabled={!canCommunicate || !customerImConnected} onClick={sendMessage}><Send size={16} />{locale === "zh-TW" ? "發送" : "Send"}</button>
                <button disabled={!canCommunicate || !customerImConnected} className={`intake-composer-button isolated-intake-action ${intakeActive && !intakePaused ? "running" : ""}`} onClick={toggleIntakeAgent}>{intakeActive && !intakePaused ? <Pause size={13} /> : <Bot size={13} />}<span>{!intakeActive ? (locale === "zh-TW" ? "AI 自動提問" : "AI Intake") : intakePaused ? (locale === "zh-TW" ? "繼續" : "Resume") : (locale === "zh-TW" ? "暫停" : "Pause")}</span></button>
              </div>
              </>}
            </>
          ) : <div className="empty">{locale === "zh-TW" ? "請選擇遊客。" : "Select a customer."}</div>}
        </section>

        <SupplierHub locale={locale} suppliers={suppliers} cases={cases} matches={supplierMatches} matching={supplierMatching} inquiryMode={inquirySelectionMode} canContact={canCommunicate} commissionRateForSupplier={supplierId => commissionRates[`${supplierId}:${selectedCaseId}`] ?? 20} onCommissionRateChange={updateCommissionRate} readSupplierIds={readSupplierIds} assignmentRecords={assignmentRecords} inquiredSupplierIds={Object.entries(inquiryTasksBySupplier).filter(([, inquiries]) => inquiries.some(inquiry => inquiry.caseId === selectedCase?.id)).map(([supplierId]) => supplierId)} inquiryTasksBySupplier={inquiryTasksBySupplier} activeSupplierId={supplierChatId} activeInquiryCaseId={supplierChatAnchored ? selectedCaseId : ""} selectedCaseId={selectedCaseId} assignedSupplierId={selectedCase?.assignedSupplierId} supervisedSupplierId={supervisedSupplierId} supplierColor={supplierColor} onAnalyze={() => void analyzeSupplierMatches()} onSupervise={toggleSupervise} onChat={openSupplierChat} onOpenInquiry={(supplierId, caseId) => { setSelectedCaseId(caseId); enterAnchoredSupplierChat(supplierId, caseId); }} onInquiry={sendSupplierInquiry} onAssign={requestAssignment} />
      </section>
    </main>
  );
}
