import React from "react";
import { FileText, LockKeyhole, Send } from "lucide-react";
import type { Supplier } from "@klook/shared";

interface ChatMessage {
  id: string;
  sender: "KLOOK" | "SUPPLIER";
  text: string;
  context: string;
}

const supplierConversationCache = new Map<string, ChatMessage[]>();

interface Props {
  supplier: Supplier;
  inquiries: Array<{ id: string; text: string }>;
  showPriceComparison: boolean;
  linkedSuppliers: Supplier[];
  selectedPricingSupplierId: string;
  canSend: boolean;
  onSelectSupplier: (supplierId: string) => void;
  onRequestQuote: () => void;
}

export function SupplierDirectConversation({ supplier, inquiries, showPriceComparison, linkedSuppliers, selectedPricingSupplierId, canSend, onSelectSupplier, onRequestQuote }: Props) {
  const messagesRef = React.useRef<HTMLDivElement>(null);
  const [context, setContext] = React.useState("GENERAL");
  const [draft, setDraft] = React.useState("");
  const [messagesBySupplier, setMessagesBySupplier] = React.useState<Record<string, ChatMessage[]>>({});
  const messages = messagesBySupplier[supplier.id] ?? supplierConversationCache.get(supplier.id) ?? [
    { id: `${supplier.id}-welcome`, sender: "SUPPLIER", text: `Hello Klook team. ${supplier.name} is online and ready to help.`, context: "GENERAL" },
    ...inquiries.map(inquiry => ({ id: inquiry.id, sender: "KLOOK" as const, text: inquiry.text, context: inquiry.id }))
  ];

  React.useEffect(() => setContext("GENERAL"), [supplier.id]);
  React.useEffect(() => {
    if (!inquiries.length) return;
    setMessagesBySupplier(current => {
      const existing = current[supplier.id] ?? messages;
      const missing = inquiries.filter(inquiry => !existing.some(message => message.id === inquiry.id)).map(inquiry => ({ id: inquiry.id, sender: "KLOOK" as const, text: inquiry.text, context: inquiry.id }));
      if (!missing.length) return current;
      const next = [...existing, ...missing];
      supplierConversationCache.set(supplier.id, next);
      return { ...current, [supplier.id]: next };
    });
  }, [inquiries, supplier.id]);

  React.useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const container = messagesRef.current;
      if (container) container.scrollTop = container.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [supplier.id, messages.length, context]);

  function send() {
    if (!draft.trim() || !canSend) return;
    const prefix = context === "GENERAL" ? "" : `@${context} `;
    const next: ChatMessage = { id: `supplier-chat-${Date.now()}`, sender: "KLOOK", text: `${prefix}${draft.trim()}`, context };
    setMessagesBySupplier(current => {
      const updated = [...(current[supplier.id] ?? messages), next];
      supplierConversationCache.set(supplier.id, updated);
      return { ...current, [supplier.id]: updated };
    });
    setDraft("");
  }

  return <section className="direct-supplier-chat">
    {showPriceComparison && <header className="klook-only-price-comparison" data-visibility="klook-only">
      <strong className="compare-price-title"><LockKeyhole size={13} />Compare supplier prices <small>Klook only</small></strong>
      <nav className="linked-rfq-suppliers" aria-label="Suppliers linked to this RFQ">{[supplier, ...linkedSuppliers.filter(item => item.id !== supplier.id)].map(item => <button key={item.id} className={item.id === selectedPricingSupplierId ? "active" : ""} onClick={() => onSelectSupplier(item.id)}><span className={`presence-dot ${item.online ? "online" : ""}`} />{item.name}{item.id === supplier.id && <small>Chat</small>}</button>)}</nav>
      {!inquiries.length && <button className="supplier-toolbar-action request-quote" disabled={!canSend} onClick={onRequestQuote}><FileText size={13} />Request quote</button>}
    </header>}
    <div className="direct-supplier-messages" ref={messagesRef}>{messages.filter(message => context === "GENERAL" ? true : message.context === context || message.context === "GENERAL").map(message => <article key={message.id} className={message.sender === "KLOOK" ? "mine" : "theirs"}><strong>{message.sender === "KLOOK" ? "Klook" : supplier.name}</strong><p>{message.text}</p><small>{message.context === "GENERAL" ? "General" : message.context}</small></article>)}</div>
    <div className="direct-supplier-composer single-line">{!canSend && <div className="claim-required-notice"><LockKeyhole size={13} />Claim this customer to contact the supplier</div>}<input value={draft} disabled={!canSend} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} placeholder={canSend ? `Message ${supplier.name}…` : "Claim this customer before communicating…"} /><button disabled={!canSend || !draft.trim()} onClick={send}><Send size={14} />Send</button></div>
  </section>;
}
