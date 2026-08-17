import React from "react";
import { Check, ChevronRight, FileText, MessageCircle, Search, Send, Sparkles, X } from "lucide-react";
import type { CSSProperties } from "react";
import type { Supplier, TourCase } from "@klook/shared";
import type { SupplierMatch } from "../features/rfq/types";

interface Props {
  locale: "en" | "zh-TW";
  suppliers: Supplier[];
  cases: TourCase[];
  matches: SupplierMatch[];
  matching: boolean;
  inquiryMode: boolean;
  canContact: boolean;
  commissionRateForSupplier: (supplierId: string) => number;
  onCommissionRateChange: (supplierId: string, rate: number) => void;
  readSupplierIds: string[];
  assignmentRecords: Array<{ supplierId: string; caseId: string; customerName: string; assignedAt: string; inquiryText: string }>;
  inquiredSupplierIds: string[];
  inquiryTasksBySupplier: Record<string, Array<{ caseId: string; customerName: string; inquiryId: string; unread: boolean }>>;
  activeSupplierId: string;
  activeInquiryCaseId: string;
  selectedCaseId: string;
  assignedSupplierId?: string;
  supervisedSupplierId: string;
  supplierColor: (id?: string) => string;
  onAnalyze: () => void;
  onSupervise: (supplierId: string) => void;
  onChat: (supplierId: string) => void;
  onOpenInquiry: (supplierId: string, caseId: string) => void;
  onInquiry: (supplierId: string) => void;
  onAssign: (supplierId: string) => void;
}

export function SupplierHub({ locale, suppliers, cases, matches, matching, inquiryMode, canContact, commissionRateForSupplier, onCommissionRateChange, readSupplierIds, assignmentRecords, inquiredSupplierIds, inquiryTasksBySupplier, activeSupplierId, activeInquiryCaseId, selectedCaseId, assignedSupplierId, supervisedSupplierId, supplierColor, onAnalyze, onSupervise, onChat, onOpenInquiry, onInquiry, onAssign }: Props) {
  const zh = locale === "zh-TW";
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [detailSupplierId, setDetailSupplierId] = React.useState("");
  const visible = suppliers.filter(item => `${item.name} ${item.regions.join(" ")} ${item.languages.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const matchById = new Map(matches.map(item => [item.supplierId, item]));
  const detailSupplier = suppliers.find(item => item.id === detailSupplierId);
  const detailAssigned = detailSupplier?.id === assignedSupplierId;
  const detailMatch = detailSupplier ? matchById.get(detailSupplier.id) : undefined;
  const detailRecords = detailSupplier ? assignmentRecords.filter(record => record.supplierId === detailSupplier.id).sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime()) : [];
  const todayKey = new Date().toLocaleDateString();
  const detailTodayCount = detailRecords.filter(record => new Date(record.assignedAt).toLocaleDateString() === todayKey).length;
  const selectedCase = cases.find(item => item.id === selectedCaseId);
  const supplierRelevance = (supplier: Supplier) => {
    if (!selectedCase) return 0;
    const destination = selectedCase.destination.toLowerCase();
    const language = selectedCase.language.toLowerCase();
    const geography = supplier.regions.some(region => destination.includes(region.toLowerCase()) || region.toLowerCase().includes(destination)) ? 100 : 0;
    const guideLanguage = supplier.languages.some(item => language.includes(item.toLowerCase()) || item.toLowerCase().includes(language)) ? 30 : 0;
    return geography + guideLanguage + (supplier.online ? 2 : 0);
  };
  const ordered = [...visible].sort((a, b) => {
    if (a.id === activeSupplierId && b.id !== activeSupplierId) return -1;
    if (b.id === activeSupplierId && a.id !== activeSupplierId) return 1;
    if (a.id === assignedSupplierId && b.id !== assignedSupplierId) return -1;
    if (b.id === assignedSupplierId && a.id !== assignedSupplierId) return 1;
    const relevance = supplierRelevance(b) - supplierRelevance(a);
    return relevance || a.name.localeCompare(b.name);
  });
  const cardRefs = React.useRef(new Map<string, HTMLElement>());
  const previousPositions = React.useRef(new Map<string, DOMRect>());

  React.useLayoutEffect(() => {
    const nextPositions = new Map<string, DOMRect>();
    cardRefs.current.forEach((element, id) => {
      const next = element.getBoundingClientRect();
      nextPositions.set(id, next);
      const previous = previousPositions.current.get(id);
      if (previous) {
        const deltaX = previous.left - next.left;
        const deltaY = previous.top - next.top;
        if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
          element.animate([{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }], { duration: 680, easing: "cubic-bezier(.2,.8,.2,1)" });
        }
      }
    });
    previousPositions.current = nextPositions;
  }, [ordered.map(item => item?.id).join("|")]);

  return <aside className="panel suppliers upgraded-hub">
    {detailSupplier && <div className="supplier-drawer-backdrop" onMouseDown={() => setDetailSupplierId("")}><section className="supplier-drawer" onMouseDown={event => event.stopPropagation()}>
      <div className="drawer-heading"><div><small>{zh ? "供應商資料 · 僅內部可見" : "Supplier profile · Internal only"}</small><h2>{detailSupplier.name}</h2><span className="supplier-identity-id">{zh ? "供應商編號" : "Supplier ID"} · {detailSupplier.id.toUpperCase()}</span></div><button aria-label={zh ? "關閉" : "Close"} onClick={() => setDetailSupplierId("")}><X size={15} /></button></div>
      {detailMatch && <div className="drawer-match"><strong>{detailMatch.score}% {zh ? "匹配" : "match"}</strong><span>{detailMatch.reasons.join(" · ")}</span></div>}
      <dl><div><dt>{zh ? "服務地區" : "Service areas"}</dt><dd>{detailSupplier.regions.join(" · ")}</dd></div><div><dt>{zh ? "語言" : "Languages"}</dt><dd>{detailSupplier.languages.join(" · ")}</dd></div><div><dt>{zh ? "專長" : "Specialties"}</dt><dd>{detailSupplier.specialties.join(" · ") || (zh ? "定制遊" : "Custom tours")}</dd></div><div><dt>{zh ? "可用狀態" : "Availability"}</dt><dd>{detailSupplier.online ? (zh ? "目前可用" : "Available now") : (zh ? "離線" : "Offline")}</dd></div>{detailMatch && <><div><dt>{zh ? "回應速度" : "Response"}</dt><dd>{detailMatch.responseTime}</dd></div><div><dt>{zh ? "服務表現" : "Performance"}</dt><dd>{detailMatch.completedTours} {zh ? "次行程" : "tours"} · ★ {detailMatch.rating.toFixed(1)}</dd></div></>}</dl>
      <label className="supplier-commission-setting"><span><strong>{zh ? "此客戶的佣金比例" : "Commission for this customer"}</strong><small>{zh ? "遊客價格 = 供應商底價 ×（1 + 佣金）" : "Customer price = supplier base × (1 + commission)"}</small></span><div><input type="number" min="0" max="200" step="1" value={commissionRateForSupplier(detailSupplier.id)} onChange={event => onCommissionRateChange(detailSupplier.id, Math.max(0, Number(event.target.value) || 0))} /><b>%</b></div><em>{zh ? "預設 20%" : "Default 20%"}</em></label>
      <div className="drawer-simple-actions"><button onClick={() => { onChat(detailSupplier.id); setDetailSupplierId(""); }}><MessageCircle size={13} />{zh ? "私聊" : "Chat"}</button>{inquiredSupplierIds.includes(detailSupplier.id) ? <button disabled className="drawer-send-inquiry inquiry-already-sent"><Check size={13} />{zh ? "已詢價" : "Inquired"}</button> : <button disabled={!canContact} className="drawer-send-inquiry" onClick={() => { onInquiry(detailSupplier.id); setDetailSupplierId(""); }}><Send size={13} />{zh ? "詢價" : "Inquiry"}</button>}<button className={detailAssigned ? "cancel-assignment" : "assign-now"} onClick={() => { onAssign(detailSupplier.id); setDetailSupplierId(""); }}>{detailAssigned ? (zh ? "取消分配" : "Cancel assignment") : (zh ? "分配供應商" : "Assign supplier")}</button></div>
      <section className="daily-assignment-history"><div className="history-heading"><strong>{zh ? "每日分配記錄" : "Daily assignments"}</strong><span>{zh ? `今日 ${detailTodayCount} · 共 ${detailRecords.length}` : `${detailTodayCount} today · ${detailRecords.length} total`}</span></div>{detailRecords.length ? detailRecords.map(record => <article key={`${record.caseId}-${record.assignedAt}`}><div><strong>{record.customerName}</strong><time>{new Date(record.assignedAt).toLocaleDateString()} · {new Date(record.assignedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div><p>{record.inquiryText}</p></article>) : <div className="empty-history">{zh ? "尚無分配記錄。" : "No assignment records yet."}</div>}</section>
    </section></div>}
      <div className="panel-title supplier-title"><span><MessageCircle size={18} /><strong>{zh ? "供應商中心" : "Supplier Hub"}</strong></span><div className="supplier-title-actions"><button aria-label={zh ? "搜尋供應商" : "Search suppliers"} onClick={() => setSearchOpen(value => !value)}>{searchOpen ? <X size={12} /> : <Search size={12} />}</button></div></div>
    <div className="supplier-list simple-supplier-list">
      {matching && <div className="supplier-analyzing"><Sparkles size={14} />{zh ? "正在尋找最快且合適的供應商…" : "Finding the fastest suitable suppliers…"}</div>}
      {searchOpen && <div className="supplier-search"><Search size={14} /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder={zh ? "搜尋供應商" : "Search suppliers"} /></div>}
      {ordered.map(supplier => {
        if (!supplier) return null;
        const match = matchById.get(supplier.id);
        const assigned = assignedSupplierId === supplier.id;
        const activeChat = activeSupplierId === supplier.id;
        const activePrivateChat = activeChat && !activeInquiryCaseId;
        const conversationUnread = readSupplierIds.includes(supplier.id) || activeChat ? 0 : cases.filter(item => item.assignedSupplierId === supplier.id).reduce((total, item) => total + (item.commercialUnread ?? 0), 0);
        const assignedLast24h = assignmentRecords.filter(record => record.supplierId === supplier.id && Date.now() - new Date(record.assignedAt).getTime() <= 86_400_000).length;
        const inquirySent = inquiredSupplierIds.includes(supplier.id);
        const inquiryTasks = inquiryTasksBySupplier[supplier.id] ?? [];
        const unread = conversationUnread + inquiryTasks.filter(task => task.unread).length;
        return <article key={supplier.id} ref={element => { if (element) cardRefs.current.set(supplier.id, element); else cardRefs.current.delete(supplier.id); }} className={`supplier-card match-card supplier-chat-entry ${assigned ? "assigned-now" : ""} ${inquiryMode ? "inquiry-mode-card" : ""} ${activeChat ? "active-supplier-chat" : ""} ${activePrivateChat ? "active-private-chat" : ""}`} style={{ "--supplier-color": supplierColor(supplier.id) } as CSSProperties}>
          <div className="card-row"><div className="supplier-card-identity"><strong>{supplier.name}</strong><span className="supplier-identity-id">{zh ? "編號" : "ID"} · {supplier.id.toUpperCase()}</span></div><div className="supplier-card-badges">{unread > 0 && <span className="supplier-unread"><MessageCircle size={10} />{unread}</span>}{assigned ? <span className="assigned-label"><Check size={10} />{zh ? "已分配" : "Assigned"}</span> : match && <span className="match-score">{match.score}%</span>}</div></div>
          <div className="muted one-line">{supplier.regions.join(" · ")} · {supplier.languages.join(" · ")}</div>
          <div className="supplier-card-toolbar" aria-label={`${supplier.name} actions`}>
            <button onClick={event => { event.stopPropagation(); setDetailSupplierId(supplier.id); }}>{zh ? "詳情" : "Details"}</button>
            <button disabled={!assigned} title={!assigned ? (zh ? "分配後可使用" : "Available after assignment") : (zh ? "監控已分配服務" : "Monitor assigned service")} className={supervisedSupplierId === supplier.id ? "supervising-button" : ""} onClick={event => { event.stopPropagation(); if (assigned) onSupervise(supplier.id); }}>{supervisedSupplierId === supplier.id ? (zh ? "監控中" : "Supervising") : (zh ? "監控" : "Supervise")}</button>
            {inquirySent ? <button disabled className="inquiry-already-sent"><Check size={9} />{zh ? "已詢價" : "Inquired"}</button> : <button disabled={!canContact} onClick={event => { event.stopPropagation(); onInquiry(supplier.id); }}><Send size={9} />{zh ? "詢價" : "Inquiry"}</button>}
            <button className="supplier-private-chat-button" onClick={event => { event.stopPropagation(); onChat(supplier.id); }}><MessageCircle size={9} />{zh ? "私聊" : "Private chat"}{conversationUnread > 0 && <i className="channel-unread-dot" aria-label={zh ? `${conversationUnread} 則未讀私聊` : `${conversationUnread} unread private chat messages`} />}</button>
          </div>
          {inquiryTasks.length > 0 && <section className="supplier-rfq-task-stack" aria-label={`${supplier.name} customer inquiry tasks`}>
            <small>{zh ? "遊客詢價任務" : "Customer RFQ tasks"}</small>
            {inquiryTasks.map(task => { const taskActive = activeSupplierId === supplier.id && task.caseId === activeInquiryCaseId; const taskAssigned = cases.find(item => item.id === task.caseId)?.assignedSupplierId === supplier.id; return <div className={`supplier-rfq-task ${task.unread ? "unread" : "read"} ${taskActive ? "active" : ""} ${taskAssigned ? "assigned" : ""}`} key={`${supplier.id}-${task.inquiryId}`}>
              <button className="supplier-rfq-open" onClick={event => { event.stopPropagation(); onOpenInquiry(supplier.id, task.caseId); }}>
                {taskAssigned ? <Check size={12} /> : <FileText size={12} />}
                <span><strong>{task.customerName}{taskAssigned ? (zh ? " · ✓ 已分配" : " · ✓ Assigned") : ""}</strong><small>{zh ? "詢價單 · Klook ↔ 供應商私聊" : "RFQ · Klook ↔ supplier private"}</small></span>
                {task.unread && <i className="channel-unread-dot rfq-unread-dot" aria-label="Unread RFQ message" />}
              </button>
              <button className={`supplier-rfq-assign ${taskAssigned ? "assigned unassign-action" : ""}`} title={taskAssigned ? (zh ? "取消此分配" : "Cancel this assignment") : (zh ? "Klook 人工分配" : "Klook manual assignment")} onClick={event => { event.stopPropagation(); onOpenInquiry(supplier.id, task.caseId); onAssign(supplier.id); }}>{taskAssigned ? (zh ? "取消分配" : "Unassign") : (zh ? "分配" : "Assign")}</button>
            </div>; })}
          </section>}
          {match && <div className="match-reasons">{match.reasons.slice(0, 3).map(reason => <span key={reason}><Check size={10} />{reason}</span>)}</div>}
          <div className="assignment-24h"><span>{zh ? "過去 24 小時分配數" : "Assigned in last 24h"}</span><b>{assignedLast24h}</b></div>
        </article>;
      })}
    </div>
  </aside>;
}
