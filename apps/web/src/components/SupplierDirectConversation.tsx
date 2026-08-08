import React from "react";
import { ArrowLeft, LockKeyhole, MessageCircle, Send } from "lucide-react";
import type { Supplier, TourCase } from "@klook/shared";

interface ChatMessage {
  id: string;
  sender: "KLOOK" | "SUPPLIER";
  text: string;
  context: string;
}

interface Props {
  supplier: Supplier;
  tourCase: TourCase;
  inquiries: Array<{ id: string; text: string }>;
  canSend: boolean;
  onClose: () => void;
}

export function SupplierDirectConversation({ supplier, tourCase, inquiries, canSend, onClose }: Props) {
  const [context, setContext] = React.useState("GENERAL");
  const [draft, setDraft] = React.useState("");
  const [messagesBySupplier, setMessagesBySupplier] = React.useState<Record<string, ChatMessage[]>>({});
  const messages = messagesBySupplier[supplier.id] ?? [
    { id: `${supplier.id}-welcome`, sender: "SUPPLIER", text: `Hello Klook team. ${supplier.name} is online and ready to help.`, context: "GENERAL" },
    ...inquiries.map(inquiry => ({ id: inquiry.id, sender: "KLOOK" as const, text: inquiry.text, context: inquiry.id }))
  ];

  React.useEffect(() => setContext("GENERAL"), [supplier.id]);
  React.useEffect(() => {
    if (!inquiries.length) return;
    setMessagesBySupplier(current => {
      const existing = current[supplier.id] ?? messages;
      const missing = inquiries.filter(inquiry => !existing.some(message => message.id === inquiry.id)).map(inquiry => ({ id: inquiry.id, sender: "KLOOK" as const, text: inquiry.text, context: inquiry.id }));
      return missing.length ? { ...current, [supplier.id]: [...existing, ...missing] } : current;
    });
  }, [inquiries, supplier.id]);

  function send() {
    if (!draft.trim() || !canSend) return;
    const prefix = context === "GENERAL" ? "" : `@${context} `;
    const next: ChatMessage = { id: `supplier-chat-${Date.now()}`, sender: "KLOOK", text: `${prefix}${draft.trim()}`, context };
    setMessagesBySupplier(current => ({ ...current, [supplier.id]: [...(current[supplier.id] ?? messages), next] }));
    setDraft("");
  }

  return <section className="direct-supplier-chat">
    <header>
      <button className="back-customer-chat" onClick={onClose}><ArrowLeft size={14} />Customer conversation</button>
      <div className="supplier-chat-identity"><span className={`presence-dot ${supplier.online ? "online" : ""}`} /><div><strong>{supplier.name}</strong><small>Klook ↔ Supplier private conversation</small></div></div>
      <span className="private-supplier-label"><LockKeyhole size={11} />Customer cannot see</span>
    </header>
    <div className="supplier-chat-context"><div><MessageCircle size={13} /><span>Conversation context</span></div><select value={context} onChange={event => setContext(event.target.value)}><option value="GENERAL">General supplier conversation</option>{inquiries.map(inquiry => <option key={inquiry.id} value={inquiry.id}>{inquiry.id} · {tourCase.customerName}</option>)}</select></div>
    <div className="direct-supplier-messages">{messages.filter(message => context === "GENERAL" ? true : message.context === context || message.context === "GENERAL").map(message => <article key={message.id} className={message.sender === "KLOOK" ? "mine" : "theirs"}><strong>{message.sender === "KLOOK" ? "Klook" : supplier.name}</strong><p>{message.text}</p><small>{message.context === "GENERAL" ? "General" : message.context}</small></article>)}</div>
    <div className="direct-supplier-composer">{!canSend && <div className="claim-required-notice"><LockKeyhole size={13} />Claim this customer to contact the supplier</div>}<textarea value={draft} disabled={!canSend} onChange={event => setDraft(event.target.value)} placeholder={canSend ? (context === "GENERAL" ? `Message ${supplier.name}…` : `Reply about ${context}…`) : "Claim this customer before communicating…"} /><div><span>{canSend ? (context === "GENERAL" ? "General conversation" : `This message will be linked to @${context}`) : "Read only until claimed"}</span><button disabled={!canSend} onClick={send}><Send size={14} />Send</button></div></div>
  </section>;
}
