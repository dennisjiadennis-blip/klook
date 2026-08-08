import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { io } from "socket.io-client";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Globe2, LockKeyhole, MessageCircle, Send, Sparkles, StickyNote, UnlockKeyhole, Users } from "lucide-react";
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
  }, [selectedCaseId]);
  const visibleMessages = messages;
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

  async function sendMessage() {
    if (!selectedCase || !draft.trim()) return;
    if (!canCommunicate) {
      setCaseError("Claim this customer before communicating.");
      return;
    }
    try {
      await api.sendMessage(selectedCase.id, tab, draft.trim());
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

              {!activeSupplierChat && <section className={`summary ${caseDetailsCollapsed ? "collapsed" : ""}`}>
                <div className="summary-header">
                  <div className="summary-heading">
                    <strong>{t(locale, "aiSummary")}</strong>
                    {aiAnalyzing ? <span className="ai-live-state analyzing"><Sparkles size={12} />{locale === "zh-TW" ? "AI 分析中…" : "AI analyzing…"}</span>
                      : pendingSummaryMessages > 0 ? <span className="ai-live-state pending"><AlertCircle size={12} />{pendingSummaryMessages} {locale === "zh-TW" ? "則新訊息待總結" : `new message${pendingSummaryMessages > 1 ? "s" : ""} to summarize`}</span>
                      : aiUpdatedFields.length > 0 ? <span className="ai-live-state updated"><CheckCircle2 size={12} />{locale === "zh-TW" ? "已更新" : "Updated"}: {aiUpdatedFields.join(" · ")}</span>
                      : !caseDetailsCollapsed && <> · <span>{locale === "zh-TW" ? "僅總結遊客對話" : "Customer conversation only"}</span> · <span>{t(locale, "klookOnly")}</span> · <span>{summary ? new Date(summary.updatedAt).toLocaleTimeString() : "—"}</span></>}
                  </div>
                  <div className="summary-actions">
                    <button className={`generate-summary ${pendingSummaryMessages > 0 ? "has-updates" : ""}`} onClick={generateAiSummary} disabled={aiAnalyzing}>
                      <Sparkles size={14} />{summary ? (locale === "zh-TW" ? "重新總結" : "Refresh summary") : (locale === "zh-TW" ? "生成總結" : "Generate summary")}
                    </button>
                    {!caseDetailsCollapsed && <>
                      <button onClick={beginEditingSummary} disabled={!summary}>{t(locale, "edit")}</button>
                      <button className="send-summary-button" onClick={sendSummaryToCustomer} disabled={sendingSummary || !summary || !canCommunicate} title={!canCommunicate ? "Claim this customer first" : undefined}>
                        <Send size={14} />{sendingSummary ? (locale === "zh-TW" ? "發送中…" : "Sending…") : (locale === "zh-TW" ? "遊客" : "Customer")}
                      </button>
                      <button className="send-supplier-inquiry" onClick={() => void startSupplierInquiry()} disabled={!summary || supplierMatching || !canCommunicate || Boolean(selectedCase.assignedSupplierId)} title={selectedCase.assignedSupplierId ? "Supplier already assigned" : !canCommunicate ? "Claim this customer first" : undefined}><MessageCircle size={14} />{supplierMatching ? "AI matching…" : "Supplier"}</button>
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
                    {editingSummary ? (
                      <div className="summary-editor">
                        <textarea value={summaryDraft} onChange={e => setSummaryDraft(e.target.value)} />
                        <div className="summary-editor-actions"><button onClick={() => setEditingSummary(false)}>Cancel</button><button className="primary" onClick={saveSummary}>Save changes</button></div>
                      </div>
                    ) : summary?.manualSummary ? (
                      <div className="manual-summary-card">
                        <div className="manual-summary-meta"><StickyNote size={13} /><strong>Manually edited</strong><span>{summary.manuallyEditedBy} · {summary.manuallyEditedAt ? new Date(summary.manuallyEditedAt).toLocaleTimeString() : ""}</span></div>
                        <div className="manual-summary-text">{summary.manualSummary}</div>
                      </div>
                    ) : summary ? (
                      <div className="summary-content">
                    <div className="summary-section">
                      <div className="summary-section-title">
                        <Sparkles size={13} />
                        {locale === "zh-TW" ? "目前結論" : "Current conclusions"}
                      </div>
                      <dl className="summary-list">
                        {summary.destination && <div><dt>{locale === "zh-TW" ? "目的地" : "Destination"}</dt><dd>{summary.destination}</dd></div>}
                        {summary.travelDate && <div><dt>{locale === "zh-TW" ? "日期" : "Travel date"}</dt><dd>{summary.travelDate}</dd></div>}
                        {summary.travelers > 0 && <div><dt>{locale === "zh-TW" ? "人數" : "Travelers"}</dt><dd>{summary.travelers} {locale === "zh-TW" ? "人" : "people"}</dd></div>}
                        {summary.budget && <div><dt>{locale === "zh-TW" ? "預算" : "Budget"}</dt><dd>{summary.budget}</dd></div>}
                        {summary.language && <div><dt>{locale === "zh-TW" ? "語言" : "Language"}</dt><dd>{summary.language}</dd></div>}
                        {summary.interests.length > 0 && <div><dt>{locale === "zh-TW" ? "興趣" : "Interests"}</dt><dd>{summary.interests.join(" · ")}</dd></div>}
                        {summary.mustVisit.length > 0 && <div><dt>{locale === "zh-TW" ? "提及地點" : "Mentioned places"}</dt><dd>{summary.mustVisit.join(" · ")}</dd></div>}
                        {summary.specialRequests.length > 0 && <div><dt>{locale === "zh-TW" ? "其他需求" : "Other requests"}</dt><dd>{summary.specialRequests.join(" · ")}</dd></div>}
                      </dl>
                    </div>
                      </div>
                    ) : <div className="empty">No summary yet.</div>}
                  </div>
                </div>
              </section>}

              {supplierChatId && suppliers.find(item => item.id === supplierChatId) ? <SupplierDirectConversation supplier={suppliers.find(item => item.id === supplierChatId)!} tourCase={selectedCase} inquiries={supplierInquiries[supplierChatId] ?? []} canSend={canCommunicate} onClose={() => setSupplierChatId("")} /> : <>
              <div className="conversation-header">
                <div>
                  <strong>{locale === "zh-TW" ? "案件對話" : "Case conversation"}</strong>
                  <span>{locale === "zh-TW" ? "公開與內部訊息依時間排列" : "Customer and internal messages in one timeline"}</span>
                </div>
              </div>

              <div className="messages">
                {visibleMessages.map(message => (
                  <article key={message.id} className={`message ${message.senderId === user?.id ? "mine" : ""} ${message.tab === "INTERNAL_CHAT" ? "internal-message" : ""} ${message.kind === "SUMMARY_TO_CUSTOMER" ? "summary-message" : ""} ${message.kind === "SUMMARY_TO_INTERNAL" ? "internal-summary-message" : ""}`}>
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
                      ? (locale === "zh-TW" ? "已發送給客戶的行程摘要" : "Trip summary sent to customer")
                      : message.kind === "SUMMARY_TO_INTERNAL"
                        ? (locale === "zh-TW" ? `由 ${message.senderName} 發送至內部通訊` : `Sent to internal chat by ${message.senderName}`)
                        : message.senderName}</strong>
                    <p>{message.text}</p>
                    <time>{new Date(message.createdAt).toLocaleTimeString()}</time>
                  </article>
                ))}
              </div>

              <div className="composer">
                <div className="composer-visibility" role="group" aria-label={locale === "zh-TW" ? "選擇訊息對象" : "Choose message audience"}>
                  <button className={tab === "CUSTOMER_CHAT" ? "active public" : ""} onClick={() => setTab("CUSTOMER_CHAT")} title="Visible to customer"><Globe2 size={14} />Public</button>
                  <button className={tab === "INTERNAL_CHAT" ? "active private" : ""} onClick={() => setTab("INTERNAL_CHAT")} title="Only Klook and suppliers can see"><LockKeyhole size={14} />Private</button>
                </div>
                {!canCommunicate && <div className="claim-required-notice"><LockKeyhole size={13} />Claim this customer to send messages</div>}
                <textarea value={draft} disabled={!canCommunicate} onChange={e => setDraft(e.target.value)} placeholder={canCommunicate ? (tab === "CUSTOMER_CHAT" ? "Message to the customer…" : "Private note to the supplier…") : "Claim this customer before communicating…"} />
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
