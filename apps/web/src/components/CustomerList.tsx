import React from "react";
import { AlertTriangle, ChevronDown, ChevronUp, LockKeyhole, Sparkles, UnlockKeyhole, Users } from "lucide-react";
import type { CSSProperties } from "react";
import type { Supplier, TourCase } from "@klook/shared";
import type { CustomerPriority } from "../features/rfq/types";

interface Props {
  locale: "en" | "zh-TW";
  cases: TourCase[];
  suppliers: Supplier[];
  selectedCaseId: string;
  supervisedSupplierId: string;
  priorities: CustomerPriority[];
  analyzing: boolean;
  now: number;
  commercialLocked: boolean;
  commercialTargetCaseId: string;
  anchorSupplierId: string;
  eligibleAnchorCaseIds: string[];
  currentUserId?: string;
  supplierColor: (id?: string) => string;
  onSelect: (caseId: string) => void;
  onClaim: (caseId: string) => void;
  onRelease: (caseId: string) => void;
  onExitSupervision: () => void;
}

function waitingTime(startAt: string | undefined, now: number) {
  if (!startAt) return "00:00:00";
  const seconds = Math.max(0, Math.floor((now - new Date(startAt).getTime()) / 1000));
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
}

export function CustomerList({ locale, cases, suppliers, selectedCaseId, supervisedSupplierId, priorities, analyzing, now, commercialLocked, commercialTargetCaseId, currentUserId, supplierColor, onSelect, onClaim, onRelease, onExitSupervision }: Props) {
  const zh = locale === "zh-TW";
  const [completedOpen, setCompletedOpen] = React.useState(false);
  const cardRefs = React.useRef(new Map<string, HTMLElement>());
  const previousPositions = React.useRef(new Map<string, DOMRect>());
  const priorityById = new Map(priorities.map(item => [item.caseId, item]));
  const supervising = suppliers.find(item => item.id === supervisedSupplierId);
  const visibleCases = cases.filter(item => !item.claimedByUserId || item.claimedByUserId === currentUserId);
  const active = visibleCases.filter(item => item.status !== "BOOKED").sort((a, b) => {
    const aWaitingForClaim = !a.claimedByUserId ? 0 : 1;
    const bWaitingForClaim = !b.claimedByUserId ? 0 : 1;
    if (aWaitingForClaim !== bWaitingForClaim) return aWaitingForClaim - bWaitingForClaim;
    if (aWaitingForClaim === 0 && bWaitingForClaim === 0) {
      const aWaitingSince = new Date(a.connectedAt ?? a.lastActivity).getTime();
      const bWaitingSince = new Date(b.connectedAt ?? b.lastActivity).getTime();
      if (aWaitingSince !== bWaitingSince) return aWaitingSince - bWaitingSince;
    }
    if (aWaitingForClaim === 1 && bWaitingForClaim === 1) {
      const aSelected = a.id === selectedCaseId ? 0 : 1;
      const bSelected = b.id === selectedCaseId ? 0 : 1;
      if (aSelected !== bSelected) return aSelected - bSelected;
    }
    const aSupervised = supervisedSupplierId && a.assignedSupplierId === supervisedSupplierId ? 0 : 1;
    const bSupervised = supervisedSupplierId && b.assignedSupplierId === supervisedSupplierId ? 0 : 1;
    if (aSupervised !== bSupervised) return aSupervised - bSupervised;
    return (priorityById.get(b.id)?.score ?? 0) - (priorityById.get(a.id)?.score ?? 0);
  });
  const completed = visibleCases.filter(item => item.status === "BOOKED");

  React.useLayoutEffect(() => {
    const nextPositions = new Map<string, DOMRect>();
    cardRefs.current.forEach((element, id) => {
      const next = element.getBoundingClientRect();
      nextPositions.set(id, next);
      const previous = previousPositions.current.get(id);
      if (previous) {
        const deltaX = previous.left - next.left;
        const deltaY = previous.top - next.top;
        if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) element.animate([{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }], { duration: 650, easing: "cubic-bezier(.22, 1, .36, 1)" });
      }
    });
    previousPositions.current = nextPositions;
  }, [active.map(item => item.id).join("|"), completedOpen]);

  const renderCard = (item: TourCase) => {
    const priority = priorityById.get(item.id);
    const supplier = suppliers.find(value => value.id === item.assignedSupplierId);
    const fresh = !item.claimedByUserId;
    const supervised = Boolean(supervisedSupplierId && item.assignedSupplierId === supervisedSupplierId);
    const ownedByCurrentUser = Boolean(item.claimedByUserId && item.claimedByUserId === currentUserId);
    return <article ref={element => { if (element) cardRefs.current.set(item.id, element); else cardRefs.current.delete(item.id); }} key={item.id} className={`customer-card priority-card ${item.id === selectedCaseId ? "selected" : ""} ${item.assignedSupplierId ? "assigned" : ""} ${fresh ? "new-unassigned" : ""} ${supervised ? "supervised-customer" : ""} ${commercialLocked ? "commercial-locked" : ""} ${commercialLocked && item.id === commercialTargetCaseId ? "commercial-target" : ""}`} style={item.assignedSupplierId ? { "--supplier-color": supplierColor(item.assignedSupplierId) } as CSSProperties : undefined} onClick={() => onSelect(item.id)}>
      <div className="card-row"><strong className="customer-name">{fresh && <i className="new-customer-pulse" />}<span className="customer-name-text">{item.customerName}</span></strong>{item.urgent && <AlertTriangle size={14} />}</div>
      {priority && <div className={`priority-badge ${priority.level.toLowerCase()}`}><Sparkles size={10} />{priority.level === "HIGH" ? (zh ? "高優先" : "High priority") : priority.level === "MEDIUM" ? (zh ? "優先" : "Priority") : (zh ? "一般" : "Normal")}<b>{priority.score}</b></div>}
      <div className="customer-facts"><span>{item.destination}</span><span>{item.language}</span><span>{item.channel}</span></div>
      <div className="priority-reason">{priority?.reasons.slice(0, 2).join(" · ") ?? (zh ? "等待 AI 排序" : "Waiting for AI priority")}</div>
      <div className={`card-claim-control ${item.claimedByUserId ? "claimed" : "unclaimed"}`}>
        {item.claimedByUserId ? <span><LockKeyhole size={11} /><small>{zh ? "負責人" : "Claimed by"}</small><b>{item.claimedByUserName}</b></span> : <span className="wtg-time"><UnlockKeyhole size={11} /><small>{zh ? "等待時間" : "WTG TIME"}</small><b>{waitingTime(item.connectedAt ?? item.lastActivity, now)}</b></span>}
        {ownedByCurrentUser ? <button onClick={event => { event.stopPropagation(); onRelease(item.id); }}>{zh ? "釋放" : "Release"}</button> : !item.claimedByUserId ? <button className="claim-card-action" onClick={event => { event.stopPropagation(); onClaim(item.id); }}>{zh ? "接手" : "Claim"}</button> : <em>{zh ? "僅監控" : "Monitor only"}</em>}
      </div>
      {supplier && <span className="assigned-supplier"><i />{supplier.name}</span>}
    </article>;
  };

  return <aside className="panel customers">
    <div className={`panel-title customer-panel-title ${supervising ? "supervising" : ""}`} style={supervising ? { "--supplier-color": supplierColor(supervising.id) } as CSSProperties : undefined}>
      <span><Users size={18} /><strong>{supervising ? `${zh ? "監控中" : "Supervising"} · ${supervising.name}` : (zh ? "遊客列表" : "Customer List")}</strong></span>
      {supervising && <button onClick={onExitSupervision}>{zh ? "退出" : "Exit"}</button>}
    </div>
    <div className={`customer-list priority-list ${analyzing ? "analyzing" : ""}`}>
      {analyzing && <div className="priority-progress"><Sparkles size={13} />{zh ? "正在分析緊急程度、價值與供應商狀態…" : "Analyzing urgency, value and supplier status…"}</div>}
      {active.map(renderCard)}
      <button className="completed-toggle" onClick={() => setCompletedOpen(value => !value)}>{completedOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}<span>{zh ? "已完成遊客" : "Completed Customers"}</span><b>{completed.length}</b></button>
      <div className={`completed-list ${completedOpen ? "open" : ""}`}><div>{completed.map(renderCard)}</div></div>
    </div>
  </aside>;
}
