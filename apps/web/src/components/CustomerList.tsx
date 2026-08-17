import React from "react";
import { AlertTriangle, ChevronDown, ChevronUp, LockKeyhole, Sparkles, UnlockKeyhole, Users } from "lucide-react";
import type { CSSProperties } from "react";
import type { Supplier, TourCase } from "@klook/shared";
import type { CustomerPriority } from "../features/rfq/types";

interface Props {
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
  onPrioritize: () => void;
  onClaim: (caseId: string) => void;
  onRelease: (caseId: string) => void;
  onExitSupervision: () => void;
}

function waitingTime(startAt: string | undefined, now: number) {
  if (!startAt) return "00:00:00";
  const seconds = Math.max(0, Math.floor((now - new Date(startAt).getTime()) / 1000));
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
}

export function CustomerList({ cases, suppliers, selectedCaseId, supervisedSupplierId, priorities, analyzing, now, commercialLocked, commercialTargetCaseId, anchorSupplierId, eligibleAnchorCaseIds, currentUserId, supplierColor, onSelect, onPrioritize, onClaim, onRelease, onExitSupervision }: Props) {
  const [completedOpen, setCompletedOpen] = React.useState(false);
  const cardRefs = React.useRef(new Map<string, HTMLElement>());
  const previousPositions = React.useRef(new Map<string, DOMRect>());
  const priorityById = new Map(priorities.map(item => [item.caseId, item]));
  const supervising = suppliers.find(item => item.id === supervisedSupplierId);
  const active = cases.filter(item => item.status !== "BOOKED").sort((a, b) => {
    const aWaitingForClaim = !a.claimedByUserId ? 0 : 1;
    const bWaitingForClaim = !b.claimedByUserId ? 0 : 1;
    if (aWaitingForClaim !== bWaitingForClaim) return aWaitingForClaim - bWaitingForClaim;
    if (aWaitingForClaim === 0 && bWaitingForClaim === 0) {
      const aWaitingSince = new Date(a.connectedAt ?? a.lastActivity).getTime();
      const bWaitingSince = new Date(b.connectedAt ?? b.lastActivity).getTime();
      if (aWaitingSince !== bWaitingSince) return aWaitingSince - bWaitingSince;
    }
    const aSupervised = supervisedSupplierId && a.assignedSupplierId === supervisedSupplierId ? 0 : 1;
    const bSupervised = supervisedSupplierId && b.assignedSupplierId === supervisedSupplierId ? 0 : 1;
    if (aSupervised !== bSupervised) return aSupervised - bSupervised;
    return (priorityById.get(b.id)?.score ?? 0) - (priorityById.get(a.id)?.score ?? 0);
  });
  const completed = cases.filter(item => item.status === "BOOKED");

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
    const fresh = !item.assignedSupplierId && item.contactState !== "PUBLIC_POOL";
    const supervised = Boolean(supervisedSupplierId && item.assignedSupplierId === supervisedSupplierId);
    const ownedByCurrentUser = Boolean(item.claimedByUserId && item.claimedByUserId === currentUserId);
    const eligibleSupplierAnchor = !anchorSupplierId || eligibleAnchorCaseIds.includes(item.id);
    const cardLocked = commercialLocked || !eligibleSupplierAnchor;
    return <article ref={element => { if (element) cardRefs.current.set(item.id, element); else cardRefs.current.delete(item.id); }} aria-disabled={cardLocked} key={item.id} className={`customer-card priority-card ${item.id === selectedCaseId ? "selected" : ""} ${item.assignedSupplierId ? "assigned" : ""} ${fresh ? "new-unassigned" : ""} ${supervised ? "supervised-customer" : ""} ${commercialLocked ? "commercial-locked" : ""} ${commercialLocked && item.id === commercialTargetCaseId ? "commercial-target" : ""} ${anchorSupplierId ? eligibleSupplierAnchor ? "supplier-anchor-eligible" : "supplier-anchor-disabled" : ""}`} style={item.assignedSupplierId ? { "--supplier-color": supplierColor(item.assignedSupplierId) } as CSSProperties : undefined} onClick={() => { if (!cardLocked) onSelect(item.id); }}>
      <div className="card-row"><strong className="customer-name">{fresh && <i className="new-customer-pulse" />}<span className="customer-name-text">{item.customerName}</span></strong>{item.urgent && <AlertTriangle size={14} />}</div>
      {priority && <div className={`priority-badge ${priority.level.toLowerCase()}`}><Sparkles size={10} />{priority.level === "HIGH" ? "High priority" : priority.level === "MEDIUM" ? "Priority" : "Normal"}<b>{priority.score}</b></div>}
      <div className="customer-facts"><span>{item.destination}</span><span>{item.language}</span><span>{item.channel}</span></div>
      <div className="priority-reason">{priority?.reasons.slice(0, 2).join(" · ") ?? "Waiting for AI priority"}</div>
      {anchorSupplierId && <div className="supplier-anchor-status">{eligibleSupplierAnchor ? "✓ Related · click to discuss" : "Not related to this supplier"}</div>}
      <div className={`card-claim-control ${item.claimedByUserId ? "claimed" : "unclaimed"}`}>
        {item.claimedByUserId ? <span><LockKeyhole size={11} /><small>Claimed by</small><b>{item.claimedByUserName}</b></span> : <span><UnlockKeyhole size={11} /><small>Waiting time</small><b>{waitingTime(item.connectedAt ?? item.lastActivity, now)}</b></span>}
        {ownedByCurrentUser ? <button onClick={event => { event.stopPropagation(); onRelease(item.id); }}>Release</button> : !item.claimedByUserId ? <button className="claim-card-action" onClick={event => { event.stopPropagation(); onClaim(item.id); }}>Claim</button> : <em>Monitor only</em>}
      </div>
      {supplier && <span className="assigned-supplier"><i />{supplier.name}</span>}
    </article>;
  };

  return <aside className="panel customers">
    <div className={`panel-title customer-panel-title ${supervising ? "supervising" : ""}`} style={supervising ? { "--supplier-color": supplierColor(supervising.id) } as CSSProperties : undefined}>
      <span><Users size={18} /><strong>{supervising ? `Supervising · ${supervising.name}` : "Customer List"}</strong></span>
      {supervising ? <button onClick={onExitSupervision}>Exit</button> : <button className="ai-prioritize" onClick={onPrioritize} disabled={analyzing}><Sparkles size={11} />{analyzing ? "Prioritizing…" : "AI Prioritize"}</button>}
    </div>
    <div className={`customer-list priority-list ${analyzing ? "analyzing" : ""}`}>
      {analyzing && <div className="priority-progress"><Sparkles size={13} />Analyzing urgency, value and supplier status…</div>}
      {active.map(renderCard)}
      <button className="completed-toggle" onClick={() => setCompletedOpen(value => !value)}>{completedOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}<span>Completed Customers</span><b>{completed.length}</b></button>
      <div className={`completed-list ${completedOpen ? "open" : ""}`}><div>{completed.map(renderCard)}</div></div>
    </div>
  </aside>;
}
