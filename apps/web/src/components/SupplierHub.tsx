import React from "react";
import { Check, ChevronRight, FileText, MessageCircle, Search, Send, Sparkles, X } from "lucide-react";
import type { CSSProperties } from "react";
import type { Supplier, TourCase } from "@klook/shared";
import type { SupplierMatch } from "../features/rfq/types";

interface Props {
  suppliers: Supplier[];
  cases: TourCase[];
  matches: SupplierMatch[];
  matching: boolean;
  inquiryMode: boolean;
  canContact: boolean;
  canAssign: (supplierId: string) => boolean;
  priceConfirmedSupplierId: string;
  commissionRateForSupplier: (supplierId: string) => number;
  onCommissionRateChange: (supplierId: string, rate: number) => void;
  readSupplierIds: string[];
  assignmentRecords: Array<{ supplierId: string; caseId: string; customerName: string; assignedAt: string; inquiryText: string }>;
  inquiredSupplierIds: string[];
  inquiryTasksBySupplier: Record<string, Array<{ caseId: string; customerName: string; inquiryId: string; unread: boolean }>>;
  activeSupplierId: string;
  activeInquiryCaseId: string;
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

export function SupplierHub({ suppliers, cases, matches, matching, inquiryMode, canContact, canAssign, priceConfirmedSupplierId, commissionRateForSupplier, onCommissionRateChange, readSupplierIds, assignmentRecords, inquiredSupplierIds, inquiryTasksBySupplier, activeSupplierId, activeInquiryCaseId, assignedSupplierId, supervisedSupplierId, supplierColor, onAnalyze, onSupervise, onChat, onOpenInquiry, onInquiry, onAssign }: Props) {
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [detailSupplierId, setDetailSupplierId] = React.useState("");
  const visible = suppliers.filter(item => `${item.name} ${item.regions.join(" ")} ${item.languages.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const matchById = new Map(matches.map(item => [item.supplierId, item]));
  const detailSupplier = suppliers.find(item => item.id === detailSupplierId);
  const detailAssigned = detailSupplier?.id === assignedSupplierId;
  const detailCanAssign = detailSupplier ? canAssign(detailSupplier.id) : false;
  const detailMatch = detailSupplier ? matchById.get(detailSupplier.id) : undefined;
  const detailRecords = detailSupplier ? assignmentRecords.filter(record => record.supplierId === detailSupplier.id).sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime()) : [];
  const todayKey = new Date().toLocaleDateString();
  const detailTodayCount = detailRecords.filter(record => new Date(record.assignedAt).toLocaleDateString() === todayKey).length;
  const ordered = (matches.length ? matches.map(match => suppliers.find(item => item.id === match.supplierId)).filter(Boolean) : visible)
    .sort((a, b) => a?.id === assignedSupplierId ? -1 : b?.id === assignedSupplierId ? 1 : 0);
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
      <div className="drawer-heading"><div><small>Supplier profile · Internal only</small><h2>{detailSupplier.name}</h2><span className="supplier-identity-id">Supplier ID · {detailSupplier.id.toUpperCase()}</span></div><button onClick={() => setDetailSupplierId("")}><X size={15} /></button></div>
      {detailMatch && <div className="drawer-match"><strong>{detailMatch.score}% match</strong><span>{detailMatch.reasons.join(" · ")}</span></div>}
      <dl><div><dt>Service areas</dt><dd>{detailSupplier.regions.join(" · ")}</dd></div><div><dt>Languages</dt><dd>{detailSupplier.languages.join(" · ")}</dd></div><div><dt>Specialties</dt><dd>{detailSupplier.specialties.join(" · ") || "Custom tours"}</dd></div><div><dt>Availability</dt><dd>{detailSupplier.online ? "Available now" : "Offline"}</dd></div>{detailMatch && <><div><dt>Response</dt><dd>{detailMatch.responseTime}</dd></div><div><dt>Performance</dt><dd>{detailMatch.completedTours} tours · ★ {detailMatch.rating.toFixed(1)}</dd></div></>}</dl>
      <label className="supplier-commission-setting"><span><strong>Commission for this customer</strong><small>Customer price = supplier base × (1 + commission)</small></span><div><input type="number" min="0" max="200" step="1" value={commissionRateForSupplier(detailSupplier.id)} onChange={event => onCommissionRateChange(detailSupplier.id, Math.max(0, Number(event.target.value) || 0))} /><b>%</b></div><em>Default 20%</em></label>
      <div className="drawer-simple-actions"><button onClick={() => { onChat(detailSupplier.id); setDetailSupplierId(""); }}><MessageCircle size={13} />Chat</button>{inquiredSupplierIds.includes(detailSupplier.id) ? <button disabled className="drawer-send-inquiry inquiry-already-sent"><Check size={13} />已询价</button> : <button disabled={!canContact} className="drawer-send-inquiry" onClick={() => { onInquiry(detailSupplier.id); setDetailSupplierId(""); }}><Send size={13} />询价</button>}<button className={detailAssigned ? "cancel-assignment" : "assign-now"} title={!detailAssigned && !detailCanAssign ? (priceConfirmedSupplierId !== detailSupplier.id ? "Supplier and Klook must both confirm this price first" : "Send the final Itinerary PDF to the customer before assignment") : undefined} disabled={!canContact || (!detailAssigned && !detailCanAssign) || Boolean(assignedSupplierId && !detailAssigned)} onClick={() => { onAssign(detailSupplier.id); setDetailSupplierId(""); }}>{detailAssigned ? "Cancel assignment" : detailCanAssign ? "Assign supplier" : priceConfirmedSupplierId !== detailSupplier.id ? "Both confirm first" : "Assign after PDF"}</button></div>
      <section className="daily-assignment-history"><div className="history-heading"><strong>Daily assignments</strong><span>{detailTodayCount} today · {detailRecords.length} total</span></div>{detailRecords.length ? detailRecords.map(record => <article key={`${record.caseId}-${record.assignedAt}`}><div><strong>{record.customerName}</strong><time>{new Date(record.assignedAt).toLocaleDateString()} · {new Date(record.assignedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div><p>{record.inquiryText}</p></article>) : <div className="empty-history">No assignment records yet.</div>}</section>
    </section></div>}
      <div className="panel-title supplier-title"><span><MessageCircle size={18} /><strong>Supplier Hub</strong></span><div className="supplier-title-actions"><button onClick={() => setSearchOpen(value => !value)}>{searchOpen ? <X size={12} /> : <Search size={12} />}</button></div></div>
    <div className="supplier-list simple-supplier-list">
      <section className={`recommendation-header ${inquiryMode ? "inquiry-selection-header" : ""}`}><div><span>{inquiryMode ? "Select suppliers" : "Suppliers"}</span><small>{inquiryMode ? "AI ranked the matches. Review details, then send to one or more suppliers." : "Click any supplier to start a private chat"}</small></div>{!inquiryMode && <button onClick={onAnalyze} disabled={matching}><Sparkles size={12} />{matching ? "Matching…" : "AI sort"}</button>}</section>
      {matching && <div className="supplier-analyzing"><Sparkles size={14} />Finding the fastest suitable suppliers…</div>}
      {searchOpen && <div className="supplier-search"><Search size={14} /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Search suppliers" /></div>}
      {ordered.map(supplier => {
        if (!supplier) return null;
        const match = matchById.get(supplier.id);
        const assigned = assignedSupplierId === supplier.id;
        const activeChat = activeSupplierId === supplier.id;
        const unread = readSupplierIds.includes(supplier.id) || activeChat ? 0 : cases.filter(item => item.assignedSupplierId === supplier.id).reduce((total, item) => total + (item.commercialUnread ?? 0), 0);
        const assignedLast24h = assignmentRecords.filter(record => record.supplierId === supplier.id && Date.now() - new Date(record.assignedAt).getTime() <= 86_400_000).length;
        const inquirySent = inquiredSupplierIds.includes(supplier.id);
        const inquiryTasks = inquiryTasksBySupplier[supplier.id] ?? [];
        const openSupplier = () => onChat(supplier.id);
        return <article key={supplier.id} ref={element => { if (element) cardRefs.current.set(supplier.id, element); else cardRefs.current.delete(supplier.id); }} role="button" tabIndex={0} onClick={openSupplier} onKeyDown={event => event.key === "Enter" && openSupplier()} className={`supplier-card match-card supplier-chat-entry ${assigned ? "assigned-now" : ""} ${inquiryMode ? "inquiry-mode-card" : ""} ${activeChat ? "active-supplier-chat" : ""}`} style={{ "--supplier-color": supplierColor(supplier.id) } as CSSProperties}>
          <div className="card-row"><div className="supplier-card-identity"><strong>{supplier.name}</strong><span className="supplier-identity-id">ID · {supplier.id.toUpperCase()}</span></div><div className="supplier-card-badges">{unread > 0 && <span className="supplier-unread"><MessageCircle size={10} />{unread}</span>}{assigned ? <span className="assigned-label"><Check size={10} />Assigned</span> : match && <span className="match-score">{match.score}%</span>}</div></div>
          <div className="muted one-line">{supplier.regions.join(" · ")} · {supplier.languages.join(" · ")}</div>
          {inquiryTasks.length > 0 && <section className="supplier-rfq-task-stack" aria-label={`${supplier.name} customer inquiry tasks`}>
            <small>Customer RFQ tasks</small>
            {inquiryTasks.map(task => { const taskActive = activeSupplierId === supplier.id && task.caseId === activeInquiryCaseId; return <div className={`supplier-rfq-task ${taskActive ? "active" : ""}`} key={`${supplier.id}-${task.inquiryId}`}>
              <button className="supplier-rfq-open" onClick={event => { event.stopPropagation(); onOpenInquiry(supplier.id, task.caseId); }}>
                <FileText size={12} />
                <span><strong>{task.customerName}</strong><small>询价单 · Klook ↔ supplier private</small></span>
                {task.unread && <b>NEW</b>}
              </button>
              <button className="supplier-rfq-assign" disabled={!taskActive || !canAssign(supplier.id) || Boolean(assignedSupplierId && !assigned)} title={!taskActive ? "Open this RFQ before assigning" : !canAssign(supplier.id) ? "Both prices must be confirmed and the itinerary sent first" : "Assign this business to this supplier"} onClick={event => { event.stopPropagation(); onAssign(supplier.id); }}>Assign</button>
            </div>; })}
          </section>}
          {match && <div className="match-reasons">{match.reasons.slice(0, 3).map(reason => <span key={reason}><Check size={10} />{reason}</span>)}</div>}
          <div className="supplier-card-all-actions">
            <button className="ranked-details" onClick={event => { event.stopPropagation(); setDetailSupplierId(supplier.id); }}>Details <ChevronRight size={12} /></button>
            <button disabled={!assigned} title={!assigned ? "Assign this supplier before supervision" : "Monitor assigned service delivery"} className={supervisedSupplierId === supplier.id ? "supervising-button" : ""} onClick={event => { event.stopPropagation(); if (assigned) onSupervise(supplier.id); }}>{supervisedSupplierId === supplier.id ? "Supervising" : "Supervise"}</button>
            {inquirySent ? <button disabled className="send-ranked-inquiry inquiry-already-sent"><Check size={12} />已询价</button> : <button disabled={!canContact} className="send-ranked-inquiry" onClick={event => { event.stopPropagation(); onInquiry(supplier.id); }}><Send size={12} />询价</button>}
            <button className={assigned ? "cancel-assignment" : "assign-now"} title={!assigned && !canAssign(supplier.id) ? (priceConfirmedSupplierId !== supplier.id ? "Supplier and Klook must both confirm this price first" : "Complete and send the final itinerary before assignment") : undefined} disabled={!canContact || (!assigned && !canAssign(supplier.id)) || Boolean(assignedSupplierId && !assigned)} onClick={event => { event.stopPropagation(); onAssign(supplier.id); }}>{assigned ? "Cancel assign" : canAssign(supplier.id) ? "Assign" : "Assign（待解锁）"}</button>
          </div>
          <div className="assignment-24h"><span>Assigned in last 24h</span><b>{assignedLast24h}</b></div>
        </article>;
      })}
    </div>
  </aside>;
}
