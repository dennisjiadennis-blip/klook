import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { io } from "socket.io-client";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Globe2, LockKeyhole, MessageCircle, Send, Sparkles, StickyNote, UnlockKeyhole, Users } from "lucide-react";
import type { AISummary, ConversationTab, Locale, Message, Supplier, TourCase, User } from "@klook/shared";
import { api } from "./lib/api";
import { t } from "./lib/i18n";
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
  const supervisingSupplier = suppliers.find(item => item.id === supervisedSupplierId);
  const supervisedCaseCount = cases.filter(item => item.assignedSupplierId === supervisedSupplierId).length;
  useEffect(() => {
    setCaseError("");
    setBindingOrderNumber(false);
    setOrderNumberDraft(selectedCase?.orderNumber ?? "");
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
    if (!selectedCase || aiAnalyzing) return;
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
    const previousSupplierId = selectedCase.assignedSupplierId;
    const updated = await api.assign(selectedCase.id, supplierId);
    setCases(current => current.map(item => item.id === updated.id ? updated : item));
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
    if (selectedCase.assignedSupplierId && selectedCase.assignedSupplierId !== supplierId) {
      setAssignmentConfirm({ supplierId, action: "BLOCKED" });
      return;
    }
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

  async function control(action: string) {
    if (!selectedCase) return;
    const updated = await api.control(selectedCase.id, action);
    setCases(current => current.map(item => item.id === updated.id ? updated : item));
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
        <aside className="panel customers">
          <div className={`panel-title customer-panel-title ${supervisingSupplier ? "supervising" : ""}`} style={supervisingSupplier ? { "--supplier-color": supplierColor(supervisingSupplier.id) } as CSSProperties : undefined}>
            <span><Users size={18} /><strong>{supervisingSupplier ? `Supervising · ${supervisingSupplier.name}` : t(locale, "customerList")}</strong></span>
            {supervisingSupplier && <button onClick={() => setSupervisedSupplierId("")}>{supervisedCaseCount} cases · Exit</button>}
          </div>
          <div className="customer-list">
            {sortedCases.map(item => {
              const related = supervisedSupplierId && item.assignedSupplierId === supervisedSupplierId;
              const selected = item.id === selectedCaseId;
              const unassigned = !item.assignedSupplierId;
              const inactiveFor24Hours = listClock - new Date(item.lastCustomerMessageAt ?? item.lastActivity).getTime() >= 24 * 60 * 60 * 1000 || item.contactState === "PUBLIC_POOL";
              const newUnassigned = unassigned && !inactiveFor24Hours && item.contactState !== "PUBLIC_POOL";
              const publicUnread = item.publicUnread ?? item.unread;
              const internalUnread = item.internalUnread ?? 0;
              const commercialUnread = item.commercialUnread ?? 0;
              return (
                <button
                  key={item.id}
                  className={`customer-card ${selected ? "selected" : ""} ${related ? "related" : ""} ${item.assignedSupplierId ? "assigned" : ""} ${newUnassigned ? "new-unassigned" : ""}`}
                  style={item.assignedSupplierId ? { "--supplier-color": supplierColor(item.assignedSupplierId) } as CSSProperties : undefined}
                  onClick={() => setSelectedCaseId(item.id)}
                >
                  <div className="card-row">
                    <strong className="customer-name">
                      {newUnassigned && <i className="new-customer-pulse" />}
                      <span className="customer-name-text">{item.customerName}</span>
                      {newUnassigned && <span className="unassigned-timer">WTG {formatWaitingTime(item.connectedAt ?? item.lastActivity, listClock)}</span>}
                    </strong>
                    {item.urgent && <AlertTriangle size={14} />}
                  </div>
                  <div className="customer-facts"><span>{new Date(item.lastActivity).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span><span>{item.destination}</span><span>{item.language}</span></div>
                  <div className="preview">{item.lastMessage}</div>
                  <div className="card-row">
                    <span className="badge im-badge">{item.channel}</span>
                    {inactiveFor24Hours && <span className="public-pool-status">Public pool</span>}
                    {item.assignedSupplierId && <span className="assigned-supplier"><i />{suppliers.find(supplier => supplier.id === item.assignedSupplierId)?.name ?? "Assigned supplier"}</span>}
                    <span className="message-counters">
                      {publicUnread > 0 && <span className="public-unread" title="Unread public messages">{publicUnread}</span>}
                      {internalUnread > 0 && <span className="internal-unread" title="Unread internal messages">{internalUnread}</span>}
                      {commercialUnread > 0 && <span className="commercial-unread" title="Supplier price, payment, link or discount alert">{commercialUnread}</span>}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="panel center">
          {selectedCase ? (
            <>
              <div className="case-header">
                <div>
                  <div className="case-title-line">
                    <h2>{selectedCase.customerName}</h2>
                    {selectedCase.controlState === "KLOOK_TAKEN_CONTROL" && <span className="official-control-status"><LockKeyhole size={12} />Official control · Supplier blocked</span>}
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
                  <p>{selectedCase.caseNumber} · {selectedCase.destination} · {selectedCase.travelDate} · {selectedCase.travelers} travelers</p>
                </div>
                <div className="control-actions">
                  <button className="case-control-button take-control" onClick={() => control("TAKE_CONTROL")} disabled={selectedCase.controlState === "KLOOK_TAKEN_CONTROL"}>{selectedCase.controlState === "KLOOK_TAKEN_CONTROL" ? "In official control" : t(locale, "takeControl")}</button>
                  <button className="case-control-button return-control" onClick={() => control("RETURN_TO_SUPPLIER")} disabled={!selectedCase.assignedSupplierId || selectedCase.controlState !== "KLOOK_TAKEN_CONTROL"}>{t(locale, "returnSupplier")}</button>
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

              <section className={`summary ${caseDetailsCollapsed ? "collapsed" : ""}`}>
                <div className="summary-header">
                  <div className="summary-heading">
                    <strong>{t(locale, "aiSummary")}</strong>
                    {aiAnalyzing ? <span className="ai-live-state analyzing"><Sparkles size={12} />{locale === "zh-TW" ? "AI 分析中…" : "AI analyzing…"}</span>
                      : pendingSummaryMessages > 0 ? <span className="ai-live-state pending"><AlertCircle size={12} />{pendingSummaryMessages} {locale === "zh-TW" ? "則新訊息待總結" : `new message${pendingSummaryMessages > 1 ? "s" : ""} to summarize`}</span>
                      : aiUpdatedFields.length > 0 ? <span className="ai-live-state updated"><CheckCircle2 size={12} />{locale === "zh-TW" ? "已更新" : "Updated"}: {aiUpdatedFields.join(" · ")}</span>
                      : !caseDetailsCollapsed && <> · <span>{t(locale, "klookOnly")}</span> · <span>{summary ? new Date(summary.updatedAt).toLocaleTimeString() : "—"}</span></>}
                  </div>
                  <div className="summary-actions">
                    <button className={`generate-summary ${pendingSummaryMessages > 0 ? "has-updates" : ""}`} onClick={generateAiSummary} disabled={aiAnalyzing}>
                      <Sparkles size={14} />{summary ? (locale === "zh-TW" ? "重新總結" : "Refresh summary") : (locale === "zh-TW" ? "生成總結" : "Generate summary")}
                    </button>
                    {!caseDetailsCollapsed && <>
                      <button onClick={beginEditingSummary} disabled={!summary}>{t(locale, "edit")}</button>
                      <button className={`send-summary-button ${tab === "INTERNAL_CHAT" ? "internal" : ""}`} onClick={sendSummaryToCurrentChat} disabled={sendingSummary || (tab !== "INTERNAL_CHAT" && !summary)}>
                        <Send size={14} />{sendingSummary ? (locale === "zh-TW" ? "發送中…" : "Sending…") : (locale === "zh-TW" ? "發送到目前聊天" : "Send to the chat")}
                      </button>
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
              </section>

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
                <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder={tab === "CUSTOMER_CHAT" ? "Message to the customer…" : "Private note to the supplier…"} />
                <select className="quick-question-select" aria-label={locale === "zh-TW" ? "常用問題" : "Quick questions"} value="" onChange={event => event.target.value && setDraft(event.target.value)}>
                  <option value="">{locale === "zh-TW" ? "常用" : "Quick"}</option>
                  {quickQuestions.map((question, index) => <option key={question} value={question}>{index + 1}. {question}</option>)}
                </select>
                <button className="primary composer-send" onClick={sendMessage}><Send size={16} />Send</button>
              </div>
            </>
          ) : <div className="empty">Select a customer.</div>}
        </section>

        <aside className="panel suppliers">
          <div className="panel-title supplier-title"><span><MessageCircle size={18} /><strong>{t(locale, "supplierHub")}</strong></span><button onClick={() => setAddingSupplier(value => !value)}>+ Supplier</button></div>
          <div className="supplier-list">
            {supplierCreateFeedback && <div className="supplier-create-feedback"><CheckCircle2 size={13} />{supplierCreateFeedback}</div>}
            {addingSupplier && <div className="supplier-form">
              <strong>Add supplier & prepare invitation</strong>
              <label><span>Supplier name</span><input value={supplierNameDraft} onChange={e => setSupplierNameDraft(e.target.value)} placeholder="e.g. Tokyo Premium Travel" /></label>
              <label><span>Service regions</span><input value={supplierRegionsDraft} onChange={e => setSupplierRegionsDraft(e.target.value)} placeholder="Tokyo, Hakone" /></label>
              <label><span>Guide languages</span><input value={supplierLanguagesDraft} onChange={e => setSupplierLanguagesDraft(e.target.value)} placeholder="English, 日本語, 繁體中文" /></label>
              <label><span>Customer service email 1 · Required</span><input type="email" value={supplierContactEmailDraft} onChange={e => setSupplierContactEmailDraft(e.target.value)} placeholder="support@supplier.com" /></label>
              <label><span>Customer service email 2 · Optional</span><input type="email" value={supplierContactEmail2Draft} onChange={e => setSupplierContactEmail2Draft(e.target.value)} placeholder="second-agent@supplier.com" /></label>
              <small><LockKeyhole size={12} />The backend will send each agent an independent private link and verification code.</small>
              <div><button onClick={() => setAddingSupplier(false)}>Cancel</button><button className="primary create-supplier-button" onClick={addSupplier}>Create & send invite</button></div>
            </div>}
            {suppliers.map(supplier => {
              const assignedCaseCount = cases.filter(item => item.assignedSupplierId === supplier.id).length;
              return (
              <article key={supplier.id} className={`supplier-card ${supervisedSupplierId === supplier.id ? "related" : ""}`} style={{ "--supplier-color": supplierColor(supplier.id) } as CSSProperties}>
                <div className="card-row">
                  <strong>{supplier.name}</strong>
                  <span className={`status ${supplier.online ? "online" : "offline"}`}>{supplier.online ? "Online" : "Offline"}</span>
                </div>
                <div className="muted one-line">{supplier.regions.join(" · ")}</div>
                <div className="tags">{supplier.languages.map(l => <span key={l}>{l}</span>)}</div>
                {(supplier.contactEmails?.length || supplier.contactEmail) && <div className="supplier-contact"><span>{(supplier.contactEmails?.length ? supplier.contactEmails : [supplier.contactEmail]).filter(Boolean).join(" · ")}</span><b className={supplier.connectionStatus === "CONNECTED" ? "connected" : "pending"}>{supplier.connectionStatus === "CONNECTED" ? "Connected" : "Invite pending"}</b></div>}
                <div className="supplier-footer">
                  <small>{assignedCaseCount} {t(locale, "activeCases")}</small>
                  <div>
                    <button className={selectedCase?.assignedSupplierId === supplier.id ? "cancel-assignment-button" : ""} onClick={() => requestAssignment(supplier.id)}>{selectedCase?.assignedSupplierId === supplier.id ? "Cancel" : t(locale, "assign")}</button>
                    <button className={supervisedSupplierId === supplier.id ? "supervising-button" : ""} onClick={() => toggleSupervise(supplier.id)}>
                      <span>{supervisedSupplierId === supplier.id ? "Exit" : t(locale, "supervise")}</span>
                      <b className="supervise-count">{assignedCaseCount}</b>
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        </aside>
      </section>
    </main>
  );
}
