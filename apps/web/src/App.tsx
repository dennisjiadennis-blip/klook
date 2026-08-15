import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { io } from "socket.io-client";
import { AlertCircle, AlertTriangle, Bot, CheckCircle2, ChevronDown, ChevronUp, Eye, FileText, Globe2, LockKeyhole, MessageCircle, Paperclip, Pause, Play, Send, Sparkles, StickyNote, UnlockKeyhole, Users, X } from "lucide-react";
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
  { id: "destination", label: "Destination", question: "Which destination or destinations would you most like to visit?", answer: "Tokyo, with one day around Mt. Fuji" },
  { id: "dates", label: "Dates", question: "What dates do you plan to travel, and how many days will the trip be?", answer: "August 20 to 25, for 6 days" },
  { id: "departure", label: "Departure & pickup", question: "Where will you arrive from, and where should the first pickup be arranged?", answer: "We arrive at Haneda Airport and would like airport pickup" },
  { id: "travelers", label: "Travelers", question: "How many adults and children are traveling? Please include the children’s ages.", answer: "2 adults and 2 children, aged 6 and 10" },
  { id: "budget", label: "Budget", question: "What is your approximate total or per-person budget, and which currency should we use?", answer: "Around JPY 180,000 total" },
  { id: "style", label: "Travel style", question: "What travel style and pace would feel most comfortable for your group?", answer: "A relaxed family trip without rushing" },
  { id: "hotel", label: "Hotel", question: "What type of hotel, room arrangement or location would you prefer?", answer: "A family-friendly four-star hotel with one family room" },
  { id: "transport", label: "Transport", question: "Would you prefer a private vehicle, public transport, or a combination of both?", answer: "Private vehicle for the main sightseeing days" },
  { id: "services", label: "Guide & activities", question: "Do you need a guide, attraction tickets or any specific experiences?", answer: "A Mandarin guide and tickets for family attractions" },
  { id: "special", label: "Special requirements", question: "Are there any must-visit places, dietary needs, accessibility needs or other special requests?", answer: "Child seats, hotel pickup and a vegetarian meal option" }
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
  const [locale, setLocale] = useState<Locale>("en");
  const [user, setUser] = useState<User | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [cases, setCases] = useState<TourCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [supervisedSupplierId, setSupervisedSupplierId] = useState<string>("");
  const [tab, setTab] = useState<ConversationTab>("CUSTOMER_CHAT");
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
  const [quoteBasis, setQuoteBasis] = useState<"TOTAL" | "PER_PERSON">("TOTAL");
  const [quoteValidUntil, setQuoteValidUntil] = useState("");
  const [quoteInclusions, setQuoteInclusions] = useState("Private transport, itinerary planning and local support");
  const [quoteExclusions, setQuoteExclusions] = useState("Flights, personal expenses and services not listed above");
  const [quoteTerms, setQuoteTerms] = useState("Subject to availability. Final booking is confirmed after payment and written confirmation from Klook.");
  const [quoteAttachments, setQuoteAttachments] = useState<string[]>([]);
  const [quoteWorkspaceOpen, setQuoteWorkspaceOpen] = useState(false);
  const [quoteSelectedLine, setQuoteSelectedLine] = useState("vehicle");
  const [quotePreviewOpen, setQuotePreviewOpen] = useState(false);
  const [tripWorkflowStage, setTripWorkflowStage] = useState<"TRIP_PLAN" | "RFQ_COLLABORATION" | "KLOOK_FINAL_REVIEW" | "WAITING_CUSTOMER" | "CUSTOMER_CONFIRMED" | "ASSIGNED">("TRIP_PLAN");
  const [tripTitle, setTripTitle] = useState("Tokyo Family Discovery");
  const [tripIntroduction, setTripIntroduction] = useState("A relaxed private family journey designed around meaningful local experiences, comfortable pacing and seamless Klook support.");
  const [supplierVehicleResult, setSupplierVehicleResult] = useState("");
  const [supplierVehicleCost, setSupplierVehicleCost] = useState("");
  const [supplierGuideResult, setSupplierGuideResult] = useState("");
  const [supplierGuideCost, setSupplierGuideCost] = useState("");
  const [tripEditLog, setTripEditLog] = useState<Array<{id: string; actor: string; role: string; action: string; createdAt: string}>>([]);
  const [assignmentConfirm, setAssignmentConfirm] = useState<{ supplierId: string; action: "ASSIGN" | "UNASSIGN" | "BLOCKED" } | null>(null);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [listClock, setListClock] = useState(Date.now());
  const [priorities, setPriorities] = useState<CustomerPriority[]>([]);
  const [priorityAnalyzing, setPriorityAnalyzing] = useState(false);
  const [supplierMatches, setSupplierMatches] = useState<SupplierMatch[]>([]);
  const [supplierMatching, setSupplierMatching] = useState(false);
  const [supplierChatId, setSupplierChatId] = useState("");
  const [readSupplierIds, setReadSupplierIds] = useState<string[]>([]);
  const [inquirySelectionMode, setInquirySelectionMode] = useState(false);
  const [supplierInquiries, setSupplierInquiries] = useState<Record<string, Array<{ id: string; text: string }>>>({});
  const [assignmentRecords, setAssignmentRecords] = useState<Array<{ supplierId: string; caseId: string; customerName: string; assignedAt: string; inquiryText: string }>>([]);
  const quickQuestions = locale === "zh-TW" ? [
    "您好，我是 Klook 的人工客服人員，請問有什麼可以幫到您？",
    "請問您想去哪些目的地？預計什麼日期出發、旅行幾天？",
    "請問共有幾位旅客？是否有兒童、長者或行動需求需要安排？",
    "請問這次旅行的總預算或每人預算是多少？希望包含哪些項目？",
    "有哪些必去景點或興趣偏好？偏好包車或大眾交通，是否有酒店接送或飲食需求？",
    "稍後我們會安排當地旅遊服務機構的服務人員加入對話，您可以直接向他們諮詢任何問題。作為 Klook 官方客服，我也會隨時在線並可介入協助，請您稍候。"
  ] : [
    "Hello, I’m a Klook customer service agent. How may I assist you today?",
    "Which destinations would you like to visit, when do you plan to depart, and how many days will you travel?",
    "How many travelers are joining, and are there any children, seniors, or mobility needs?",
    "What is your total or per-person budget, and what would you like it to include?",
    "What are your must-visit places or interests, and do you prefer private transport or public transport? Are there any hotel pickup or dietary requirements?",
    "We will shortly connect you with a local travel service specialist, and you may ask them any questions directly. As your official Klook customer service agent, I will remain available and can step in whenever needed. Please hold on for a moment."
  ];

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
    setQuoteHotel("Hotel to be confirmed · Subject to availability");
    const detectedCurrency = selectedCase.budget?.match(/JPY|USD|HKD|TWD|CNY/)?.[0];
    const detectedAmount = selectedCase.budget?.match(/[\d,]+/)?.[0];
    setQuoteCurrency(detectedCurrency ?? "JPY");
    setQuoteAmount(detectedAmount ?? "");
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + 7);
    setQuoteValidUntil(validUntil.toISOString().slice(0, 10));
    setQuoteAttachments([]);
    setQuoteWorkspaceOpen(false);
    setQuotePreviewOpen(false);
    setTripWorkflowStage("TRIP_PLAN");
    setTripTitle(`${selectedCase.destination} Custom Journey`);
    setTripIntroduction("A thoughtfully designed private journey with comfortable pacing, local expertise and seamless Klook support.");
    setSupplierVehicleResult("");
    setSupplierVehicleCost("");
    setSupplierGuideResult("");
    setSupplierGuideCost("");
    setTripEditLog([]);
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
  const activeSupplierChat = suppliers.find(item => item.id === supplierChatId);
  const supervisingSupplier = suppliers.find(item => item.id === supervisedSupplierId);
  const supervisedCaseCount = cases.filter(item => item.assignedSupplierId === supervisedSupplierId).length;
  useEffect(() => {
    setCaseError("");
    setBindingOrderNumber(false);
    setOrderNumberDraft(selectedCase?.orderNumber ?? "");
    setSupplierMatches([]);
    setSupplierChatId("");
    setInquirySelectionMode(false);
    setIntakeActive(false);
    setIntakePaused(false);
    setIntakeAnswers({});
    setIntakeMessages([]);
    setIntakeConfirmationStatus("NONE");
  }, [selectedCaseId]);
  const visibleMessages = [...messages, ...intakeMessages].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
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
    try {
      await api.sendMessage(selectedCase.id, "CUSTOMER_CHAT", draft.trim());
      if (intakeActive) setIntakePaused(true);
      setDraft("");
      setCaseError("");
    } catch (error) {
      setAiAnalyzing(false);
      setCaseError(error instanceof Error && error.message === "CASE_LOCKED" ? "This case is currently being handled by another agent." : "Message could not be sent.");
    }
  }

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
      "[FINAL_ITINERARY_PDF]",
      `filename=Klook_${selectedCase.destination.replaceAll(" ", "_")}_Final_Itinerary_V1.pdf`,
      `title=${tripTitle}`,
      `price=${quoteCurrency} ${quoteAmount || "—"}`,
      `validUntil=${quoteValidUntil || "—"}`,
      "layout=MOBILE_SINGLE_COLUMN",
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
      recordTripEdit("Klook Agent", "KLOOK", "Generated and sent the mobile-optimized Final Itinerary PDF Version 1 in WhatsApp");
      setSummarySendFeedback("Final Itinerary PDF sent in WhatsApp · Version 1");
      window.setTimeout(() => setSummarySendFeedback(""), 3600);
    } catch {
      setSummarySendFeedback("Quote could not be sent. Please try again.");
    } finally {
      setSendingSummary(false);
    }
  }

  function recordTripEdit(actor: string, role: string, action: string) {
    setTripEditLog(current => [{ id: crypto.randomUUID(), actor, role, action, createdAt: new Date().toISOString() }, ...current]);
  }

  function generateStructuredRfq() {
    setTripWorkflowStage("RFQ_COLLABORATION");
    recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Generated RFQ Version 1 from the approved customer requirements");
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
    if (!canCommunicate) {
      setCaseError("Only the Klook employee who claimed this customer can change the assignment.");
      return;
    }
    const previousSupplierId = selectedCase.assignedSupplierId;
    const updated = await api.assign(selectedCase.id, supplierId);
    setCases(current => current.map(item => item.id === updated.id ? updated : item));
    setInquirySelectionMode(false);
    setSupervisedSupplierId(supplierId);
    openSupplierChat(supplierId);
    const latestInquiry = [...(supplierInquiries[supplierId] ?? [])].reverse().find(inquiry => inquiry.text.includes(`Customer: ${selectedCase.customerName}`));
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
    if (!canCommunicate) {
      setCaseError("Only the Klook employee who claimed this customer can change the assignment.");
      return;
    }
    if (selectedCase.assignedSupplierId && selectedCase.assignedSupplierId !== supplierId) {
      setAssignmentConfirm({ supplierId, action: "BLOCKED" });
      return;
    }
    setAssignmentConfirm({ supplierId, action: selectedCase.assignedSupplierId === supplierId ? "UNASSIGN" : "ASSIGN" });
  }

  async function confirmAssignment() {
    if (!selectedCase || !assignmentConfirm || assignmentBusy) return;
    if (!canCommunicate) {
      setAssignmentConfirm(null);
      setCaseError("Only the Klook employee who claimed this customer can change the assignment.");
      return;
    }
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
    const firstAssignedCase = sortedCases.find(item => item.assignedSupplierId === supplierId)
      ?? cases.find(item => item.assignedSupplierId === supplierId);
    if (firstAssignedCase) setSelectedCaseId(firstAssignedCase.id);
  }

  function openSupplierChat(supplierId: string) {
    setSupplierChatId(supplierId);
    setReadSupplierIds(current => current.includes(supplierId) ? current : [...current, supplierId]);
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
    if (!selectedCase || !summary) {
      setCaseError("Generate the AI Summary before sending a supplier inquiry.");
      return;
    }
    if (!canCommunicate) {
      setCaseError("Claim this customer before sending a supplier inquiry.");
      return;
    }
    const id = `INQ-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-3)}`;
    const text = `${id}\nCustomer: ${selectedCase.customerName}\n\n${summary.manualSummary ?? summaryToText(summary, locale)}`;
    setSupplierInquiries(current => ({ ...current, [supplierId]: [...(current[supplierId] ?? []), { id, text }] }));
    openSupplierChat(supplierId);
    setCaseError("");
  }

  return (
    <main className="app-shell">
      {assignmentConfirm && selectedCase && <div className="assignment-confirm-backdrop" role="presentation" onMouseDown={() => !assignmentBusy && setAssignmentConfirm(null)}>
        <section className="assignment-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="assignment-confirm-title" onMouseDown={event => event.stopPropagation()}>
          <div className={`assignment-confirm-icon ${assignmentConfirm.action === "UNASSIGN" ? "cancel" : assignmentConfirm.action === "BLOCKED" ? "blocked" : "assign"}`}>{assignmentConfirm.action === "UNASSIGN" ? <UnlockKeyhole size={22} /> : assignmentConfirm.action === "BLOCKED" ? <AlertTriangle size={22} /> : <Users size={22} />}</div>
          <h2 id="assignment-confirm-title">{assignmentConfirm.action === "UNASSIGN" ? "Cancel this assignment?" : assignmentConfirm.action === "BLOCKED" ? "Customer already assigned" : "Assign this customer?"}</h2>
          <p>{assignmentConfirm.action === "UNASSIGN"
            ? <><strong>{selectedCase.customerName}</strong> will be removed from <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong> and return to the unassigned list.</>
            : assignmentConfirm.action === "BLOCKED"
              ? <><strong>{selectedCase.customerName}</strong> is already assigned to <strong>{suppliers.find(item => item.id === selectedCase.assignedSupplierId)?.name}</strong>. Cancel the current assignment first, then assign this customer to another supplier.</>
              : <><strong>{selectedCase.customerName}</strong> will be assigned to <strong>{suppliers.find(item => item.id === assignmentConfirm.supplierId)?.name}</strong>.</>}</p>
          <div className="assignment-confirm-actions">
            {assignmentConfirm.action !== "BLOCKED" && <button onClick={() => setAssignmentConfirm(null)} disabled={assignmentBusy}>Back</button>}
            <button className={assignmentConfirm.action === "UNASSIGN" ? "danger-confirm" : "primary"} onClick={confirmAssignment} disabled={assignmentBusy}>{assignmentConfirm.action === "BLOCKED" ? "Got it" : assignmentBusy ? "Updating…" : "Confirm"}</button>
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
        <CustomerList cases={cases} suppliers={suppliers} selectedCaseId={selectedCaseId} supervisedSupplierId={supervisedSupplierId} priorities={priorities} analyzing={priorityAnalyzing} now={listClock} supplierColor={supplierColor} onSelect={setSelectedCaseId} onPrioritize={() => void prioritizeCustomers()} onExitSupervision={() => setSupervisedSupplierId("")} />

        <section className="panel center">
          {selectedCase ? (
            <>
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
                    ? `Private supplier conversation · ${activeSupplierChat.regions.join(" · ")} · ${activeSupplierChat.languages.join(" · ")}`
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
                    <button className={`generate-summary ${pendingSummaryMessages > 0 ? "has-updates" : ""}`} onClick={generateAiSummary} disabled={aiAnalyzing}>
                      <Sparkles size={14} />{locale === "zh-TW" ? "AI 更新" : "Update from AI"}
                    </button>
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

              {quoteWorkspaceOpen && selectedCase && <div className="quote-workspace-backdrop"><section className="quote-workspace-page" role="dialog" aria-modal="true" aria-labelledby="quote-workspace-title">
                <header className="quote-workspace-header"><div><span className="quote-workspace-kicker">Klook Custom Tour · Trip production workspace</span><h2 id="quote-workspace-title">Trip plan, RFQ & Final Itinerary</h2><p>{selectedCase.customerName} · {selectedCase.destination} · {selectedCase.travelDate} · {selectedCase.travelers} travelers</p></div><div className="quote-workspace-header-actions"><span className={`quote-draft-status stage-${tripWorkflowStage.toLowerCase()}`}>{tripWorkflowStage.replaceAll("_", " ")} · V1</span>{tripWorkflowStage !== "TRIP_PLAN" && <button onClick={() => setQuotePreviewOpen(true)}><Eye size={14} />Customer preview</button>}<button className="quote-workspace-close" onClick={() => setQuoteWorkspaceOpen(false)}><X size={17} /></button></div></header>
                <div className="trip-workflow-steps">{[
                  ["TRIP_PLAN", "1", "Trip plan"], ["RFQ_COLLABORATION", "2", "Supplier RFQ"], ["KLOOK_FINAL_REVIEW", "3", "Klook final"], ["WAITING_CUSTOMER", "4", "Customer confirmation"], ["ASSIGNED", "5", "Assigned"]
                ].map(([stage, number, label]) => { const order = ["TRIP_PLAN", "RFQ_COLLABORATION", "KLOOK_FINAL_REVIEW", "WAITING_CUSTOMER", "CUSTOMER_CONFIRMED", "ASSIGNED"]; const currentIndex = order.indexOf(tripWorkflowStage); const stageIndex = order.indexOf(stage as typeof tripWorkflowStage); const complete = currentIndex > stageIndex || (stage === "WAITING_CUSTOMER" && tripWorkflowStage === "CUSTOMER_CONFIRMED"); return <div key={stage} className={`${tripWorkflowStage === stage || (stage === "WAITING_CUSTOMER" && tripWorkflowStage === "CUSTOMER_CONFIRMED") ? "active" : ""} ${complete ? "complete" : ""}`}><b>{complete ? "✓" : number}</b><span>{label}</span></div>; })}</div>
                <div className="quote-workspace-legend"><strong>Cell status</strong><span className="legend-empty">No information</span><span className="legend-ai">AI extracted</span><span className="legend-supplier">Supplier response</span><span className="legend-confirmed">Klook confirmed</span><span className="legend-risk">Conflict / expired</span><em>The table structure is permanent. Empty cells stay visible.</em></div>
                <div className="quote-workspace-body">
                  <main className="quote-result-area">
                    <section className="trip-plan-hero"><span>Editable trip concept · Klook owned</span><input aria-label="Trip title" value={tripTitle} onChange={event => setTripTitle(event.target.value)} onBlur={() => recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Edited the trip title")} /><textarea aria-label="Trip introduction" value={tripIntroduction} onChange={event => setTripIntroduction(event.target.value)} onBlur={() => recordTripEdit(user?.name ?? "Klook Agent", "KLOOK", "Edited the trip introduction")} /></section>
                    <div className="quote-result-toolbar"><div><strong>Fixed RFQ result table</strong><span>Supplier collaboration updates structured fields; every change remains auditable</span></div><button className="generate-summary" onClick={generateAiSummary}><Sparkles size={13} />Update from customer chat</button></div>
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
                  <aside className="quote-linked-chat"><header><div><strong>Linked conversations</strong><span>{quoteSelectedLine === "vehicle" ? "Vehicle & driver" : quoteSelectedLine === "guide" ? "Guide" : quoteSelectedLine === "hotel" ? "Hotel" : quoteSelectedLine === "tickets" ? "Tickets / experiences" : "Other service"}</span></div><span className="internal-channel"><LockKeyhole size={10} />Internal</span></header>
                    <nav><button className="active">Supplier</button><button>Klook internal</button><button>Customer</button></nav>
                    <div className="quote-chat-context"><span>Linked result row</span><strong>{quoteSelectedLine === "vehicle" ? "Vehicle & driver" : quoteSelectedLine === "guide" ? "Guide" : quoteSelectedLine === "hotel" ? "Hotel" : quoteSelectedLine === "tickets" ? "Tickets / experiences" : "Other service"}</strong><small>New messages and quotes update this row only.</small></div>
                    <div className="quote-chat-messages">{quoteSelectedLine === "vehicle" ? <><article><strong>Klook Agent</strong><p>Please quote a private vehicle for 4 guests in Tokyo.</p></article><article className="supplier"><strong>Fuji Local Experiences · S2</strong><p>Alphard is available for 10 hours. Cost is JPY 82,000.</p></article><div className="internal-file-vault"><div><LockKeyhole size={14} /><span><strong>Supplier_S2_vehicle_quote.pdf</strong><small>INTERNAL RFQ FILE · Supplier cost included</small></span></div><button disabled title="Internal RFQ files cannot be sent to customers">Customer sharing blocked</button><p>This file is isolated from Customer Conversation and customer Proposal attachments.</p></div><div className="chat-result-update"><CheckCircle2 size={13} />Result table updated</div></> : quoteSelectedLine === "guide" ? <><article><strong>Klook Agent</strong><p>Can you provide a Mandarin-speaking guide?</p></article><article className="supplier"><strong>Kansai Private Journey · S3</strong><p>Yes, 8 hours at JPY 38,000. Please confirm by tomorrow.</p></article><div className="internal-file-vault empty-vault"><LockKeyhole size={14} /><span><strong>Internal RFQ file vault</strong><small>Files uploaded here can never enter customer chat</small></span></div></> : <div className="quote-chat-empty"><MessageCircle size={24} /><strong>No conversation yet</strong><span>Start an inquiry for this result row.</span></div>}</div>
                    <section className="trip-edit-history"><header><strong>Version & edit history</strong><span>{tripEditLog.length} recorded events</span></header>{tripEditLog.length === 0 ? <p>No edits recorded yet. Every Klook and supplier change will appear here.</p> : tripEditLog.slice(0, 6).map(entry => <article key={entry.id}><b>{entry.actor}</b><span>{entry.role}</span><p>{entry.action}</p><time>{new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></article>)}</section>
                    <div className="quote-linked-composer"><textarea placeholder={`Message about ${quoteSelectedLine}…`} /><button><Send size={14} />Send</button></div>
                  </aside>
                </div>
              </section></div>}

              {quotePreviewOpen && selectedCase && <div className="quote-preview-backdrop" onMouseDown={() => setQuotePreviewOpen(false)}><section className="quote-preview mobile-pdf-preview" role="dialog" aria-modal="true" aria-labelledby="quote-preview-title" onMouseDown={event => event.stopPropagation()}>
                <button className="quote-preview-close" onClick={() => setQuotePreviewOpen(false)}><X size={15} /></button>
                <div className="mobile-pdf-badge"><FileText size={13} />Mobile PDF · Final Itinerary V1</div><small>Customer preview · Internal RFQ and supplier costs hidden</small><h2 id="quote-preview-title">{tripTitle}</h2><p className="quote-preview-subtitle">Final Itinerary · Prepared and priced by Klook Travel Planner</p><p className="quote-preview-introduction">{tripIntroduction}</p>
                <div className="quote-preview-price"><strong>{quoteCurrency} {quoteAmount || "—"}</strong><span>{quoteBasis === "TOTAL" ? "Total price" : "Price per person"} · {selectedCase.travelers} travelers</span><b>Valid until {quoteValidUntil || "—"}</b></div>
                <div className="quote-preview-content"><article><span>Itinerary</span><p>{quoteItinerary}</p></article><article><span>Hotel</span><p>{quoteHotel}</p></article><article><span>Includes</span><p>{quoteInclusions}</p></article><article><span>Excludes</span><p>{quoteExclusions}</p></article><article><span>Service terms</span><p>{quoteTerms}</p></article>{quoteAttachments.length > 0 && <article><span>Attachments</span><p>{quoteAttachments.join(" · ")}</p></article>}</div>
                <div className="quote-preview-actions"><button onClick={() => setQuotePreviewOpen(false)}>Back to edit</button>{tripWorkflowStage === "KLOOK_FINAL_REVIEW" && <button className="primary" disabled={sendingSummary || !canCommunicate || !quoteAmount.trim() || !quoteValidUntil || !quoteItinerary.trim() || !quoteTerms.trim()} onClick={() => void sendOfficialQuote()}><Send size={14} />{sendingSummary ? "Sending…" : "Send Final Itinerary"}</button>}</div>
              </section></div>}

              {supplierChatId && suppliers.find(item => item.id === supplierChatId) ? <SupplierDirectConversation supplier={suppliers.find(item => item.id === supplierChatId)!} tourCase={selectedCase} inquiries={supplierInquiries[supplierChatId] ?? []} canSend={canCommunicate} onClose={() => setSupplierChatId("")} /> : <>
              <div className="conversation-header">
                <div>
                  <strong>{locale === "zh-TW" ? "遊客對話" : "Customer Conversation"}</strong>
                  <span>WhatsApp / IM · Customer-visible conversation only</span>
                </div>
                <button className={`intake-agent-toggle ${intakeActive && !intakePaused ? "running" : ""}`} onClick={toggleIntakeAgent}>{intakeActive && !intakePaused ? <Pause size={13} /> : <Play size={13} />}{!intakeActive ? "Start Intake Agent" : intakePaused ? "Resume Intake Agent" : "Pause Intake Agent"}</button>
              </div>

              <div className="messages">
                {(intakeActive || Object.keys(intakeAnswers).length > 0) && <section className="intake-progress-card"><header><div><Bot size={15} /><span><strong>Klook Trip Assistant</strong><small>{intakePaused ? "Paused by human agent" : intakeConfirmationStatus === "WAITING" ? "Waiting for customer confirmation" : "Collecting requirements in WhatsApp"}</small></span></div><b>{Object.keys(intakeAnswers).length}/10</b></header><div>{intakeTopics.map(topic => <span key={topic.id} className={intakeAnswers[topic.id] ? "complete" : "missing"}>{intakeAnswers[topic.id] && <CheckCircle2 size={9} />}{topic.label}</span>)}</div>{intakeActive && !intakePaused && <button className="prototype-incoming-reply" onClick={simulateNextCustomerAnswer}>Prototype: receive next WhatsApp reply</button>}</section>}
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
                      ? message.text.startsWith("[FINAL_ITINERARY_PDF]") ? (locale === "zh-TW" ? "Klook 最終行程 PDF" : "Klook Final Itinerary PDF") : (locale === "zh-TW" ? "已發送給客戶的行程摘要" : "Trip summary sent to customer")
                      : message.kind === "SUMMARY_TO_INTERNAL"
                        ? (locale === "zh-TW" ? `由 ${message.senderName} 發送至內部通訊` : `Sent to internal chat by ${message.senderName}`)
                        : message.senderName === "Klook Trip Assistant" ? <><Bot size={11} />Klook Trip Assistant</> : message.senderName}</strong>
                    {message.text.startsWith("[FINAL_ITINERARY_PDF]") ? <div className="whatsapp-pdf-card"><div><FileText size={24} /><span><b>{message.text.match(/filename=([^\n]+)/)?.[1] ?? "Klook_Final_Itinerary_V1.pdf"}</b><small>PDF · Mobile optimized · Customer-safe</small></span></div><p>Please review this Final Itinerary PDF and confirm this exact version in WhatsApp.</p><button onClick={() => { setQuotePreviewOpen(true); setTripWorkflowStage(current => current === "WAITING_CUSTOMER" ? current : current); }}><Eye size={12} />Open PDF preview</button></div> : <p>{message.text}</p>}
                    <time>{new Date(message.createdAt).toLocaleTimeString()}</time>
                  </article>
                ))}
                {intakeConfirmationStatus !== "NONE" && <section className="trip-confirmation-card"><header><div><small>Klook Trip Requirement Confirmation</small><strong>{selectedCase.destination} Family Custom Tour</strong></div><span className={`confirmation-state ${intakeConfirmationStatus.toLowerCase()}`}>{intakeConfirmationStatus.replaceAll("_", " ")}</span></header><dl>{intakeTopics.map(topic => <div key={topic.id}><dt>{topic.label}</dt><dd>{intakeAnswers[topic.id] || "Not confirmed"}</dd></div>)}</dl><footer>{intakeConfirmationStatus === "WAITING" && <><button onClick={resetIntakeForChanges}>Request changes</button><button className="primary" onClick={() => { setIntakeConfirmationStatus("CONFIRMED"); setIntakeMessages(current => [...current, intakeMessage(selectedCase.customerName, "CUSTOMER", "Confirmed.")]); }}>Prototype: customer confirms</button></>}{intakeConfirmationStatus === "CONFIRMED" && <button className="primary" onClick={() => setIntakeConfirmationStatus("KLOOK_APPROVED")}>Klook review & approve</button>}{intakeConfirmationStatus === "KLOOK_APPROVED" && <button className="primary" onClick={() => setQuoteWorkspaceOpen(true)}><FileText size={13} />Create RFQ</button>}</footer></section>}
              </div>

              <div className="composer customer-only-composer">
                <div className="customer-only-badge"><Globe2 size={13} /><span><strong>Customer</strong><small>WhatsApp / IM</small></span></div>
                {!canCommunicate && <div className="claim-required-notice"><LockKeyhole size={13} />Claim this customer to send messages</div>}
                <textarea value={draft} disabled={!canCommunicate} onChange={e => setDraft(e.target.value)} placeholder={canCommunicate ? "Message to the customer…" : "Claim this customer before communicating…"} />
                <select disabled={!canCommunicate} className="quick-question-select" aria-label={locale === "zh-TW" ? "常用問題" : "Quick questions"} value="" onChange={event => event.target.value && setDraft(event.target.value)}>
                  <option value="">{locale === "zh-TW" ? "常用" : "Quick"}</option>
                  {quickQuestions.map((question, index) => <option key={question} value={question}>{index + 1}. {question}</option>)}
                </select>
                <button className="primary composer-send" disabled={!canCommunicate} onClick={sendMessage}><Send size={16} />Send</button>
              </div>
              </>}
            </>
          ) : <div className="empty">Select a customer.</div>}
        </section>

        <SupplierHub suppliers={suppliers} cases={cases} matches={supplierMatches} matching={supplierMatching} inquiryMode={inquirySelectionMode} canContact={canCommunicate} readSupplierIds={readSupplierIds} assignmentRecords={assignmentRecords} inquiredSupplierIds={Object.entries(supplierInquiries).filter(([, inquiries]) => inquiries.some(inquiry => inquiry.text.includes(`Customer: ${selectedCase?.customerName ?? ""}`))).map(([supplierId]) => supplierId)} activeSupplierId={supplierChatId} assignedSupplierId={selectedCase?.assignedSupplierId} supervisedSupplierId={supervisedSupplierId} supplierColor={supplierColor} onAnalyze={() => void analyzeSupplierMatches()} onCancelInquiry={() => setInquirySelectionMode(false)} onSupervise={toggleSupervise} onChat={openSupplierChat} onInquiry={sendSupplierInquiry} onAssign={requestAssignment} />
      </section>
    </main>
  );
}
