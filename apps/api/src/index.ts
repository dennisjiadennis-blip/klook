import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import type { AISummary, CaseNote, Message, SummaryChange, SummaryEvidence, Supplier, TourCase, User } from "@klook/shared";

const app = express();
const allowedWebOrigins = ["http://localhost:5174", "http://localhost:5175", "http://localhost:5176"];
app.use(cors({ origin: allowedWebOrigins }));
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: allowedWebOrigins } });

let users: User[] = [
  { id: "u-klook-1", name: "Po An", email: "po.an@example.com", role: "KLOOK_AGENT", locale: "zh-TW" },
  { id: "u-klook-2", name: "Mia Lee", email: "mia.lee@example.com", role: "KLOOK_SUPERVISOR", locale: "en" },
  { id: "u-klook-3", name: "Ryan Tsai", email: "ryan.tsai@partner.example", role: "KLOOK_AGENT", locale: "zh-TW" },
  { id: "u-s1-1", name: "Ken Sato", email: "ken@tokyo-signature.example", role: "SUPPLIER_STAFF", supplierId: "s1", locale: "en" }
];

let suppliers: Supplier[] = [
  { id: "s1", name: "Tokyo Signature Tours", regions: ["Tokyo", "Yokohama"], languages: ["English", "繁體中文"], specialties: ["Food", "Family"], online: true, activeCases: 2, lastActivity: "2m" },
  { id: "s2", name: "Fuji Local Experiences", regions: ["Mt. Fuji", "Hakone"], languages: ["English", "日本語"], specialties: ["Nature", "Photography"], online: true, activeCases: 1, lastActivity: "6m" },
  { id: "s3", name: "Kansai Private Journey", regions: ["Osaka", "Kyoto"], languages: ["English", "繁體中文"], specialties: ["Culture", "Luxury"], online: false, activeCases: 3, lastActivity: "1h" },
  { id: "s4", name: "Hokkaido Tailor Made", regions: ["Sapporo", "Otaru"], languages: ["English", "日本語"], specialties: ["Winter", "Family"], online: true, activeCases: 0, lastActivity: "10m" },
  { id: "s5", name: "Central Japan Walks", regions: ["Nagoya", "Takayama"], languages: ["English", "繁體中文"], specialties: ["Walking", "Food"], online: true, activeCases: 1, lastActivity: "4m" }
];

let cases: TourCase[] = [
  { id: "c1", caseNumber: "CT-20260731-001", customerName: "Emma Chen", destination: "Tokyo", travelDate: "2026-08-18", travelers: 4, budget: "JPY 180,000", language: "繁體中文", status: "KLOOK_REVIEWING", channel: "WHATSAPP", assignedKlookUserId: "u-klook-1", pinnedKlookUserId: "u-klook-1", tags: ["Family", "Private tour"], notes: [], controlState: "KLOOK_HANDLING", unread: 3, lastMessage: "We prefer a private family tour.", lastActivity: new Date().toISOString(), urgent: true },
  { id: "c2", caseNumber: "CT-20260731-002", customerName: "Daniel Wong", destination: "Mt. Fuji", travelDate: "2026-08-21", travelers: 2, budget: "JPY 120,000", language: "English", status: "SUPPLIER_REVIEWING", channel: "LINE", assignedSupplierId: "s2", assignedKlookUserId: "u-klook-1", tags: ["Photography"], notes: [], controlState: "SUPPLIER_HANDLING", unread: 0, lastMessage: "Can we stop at Lake Kawaguchi?", lastActivity: new Date(Date.now()-120000).toISOString() },
  { id: "c3", caseNumber: "CT-20260731-003", orderNumber: "KLK-884201", customerName: "Olivia Lin", destination: "Kyoto", travelDate: "2026-09-02", travelers: 3, budget: "JPY 160,000", language: "繁體中文", status: "QUOTATION_PREPARATION", channel: "WECHAT", assignedSupplierId: "s3", assignedKlookUserId: "u-klook-2", pinnedKlookUserId: "u-klook-2", tags: ["Mandarin guide", "Priority"], notes: [], controlState: "KLOOK_SUPERVISING", unread: 1, lastMessage: "We need a Mandarin-speaking guide.", lastActivity: new Date(Date.now()-300000).toISOString() }
];

let messages: Message[] = [
  { id: "m1", caseId: "c1", tab: "CUSTOMER_CHAT", senderId: "customer-c1", senderName: "Emma Chen", senderRole: "CUSTOMER", text: "We are a family of four and want a relaxed private Tokyo day tour.", createdAt: new Date(Date.now()-360000).toISOString() },
  { id: "m2", caseId: "c1", tab: "CUSTOMER_CHAT", senderId: "u-klook-1", senderName: "Po An", senderRole: "KLOOK_AGENT", text: "Thank you. Do you have any must-visit places or dietary needs?", createdAt: new Date(Date.now()-240000).toISOString() },
  { id: "m3", caseId: "c1", tab: "INTERNAL_CHAT", senderId: "u-klook-1", senderName: "Po An", senderRole: "KLOOK_AGENT", text: "Please assess vehicle availability and family-friendly pacing.", createdAt: new Date(Date.now()-180000).toISOString() }
];

let summaries: Record<string, AISummary> = {
  c1: {
    caseId: "c1",
    destination: "Tokyo",
    travelDate: "2026-08-18",
    travelers: 4,
    budget: "JPY 180,000",
    language: "繁體中文",
    interests: ["Family-friendly", "Food", "Relaxed pace"],
    mustVisit: ["Asakusa", "Tokyo Skytree"],
    specialRequests: ["Private vehicle"],
    openQuestions: ["Dietary restrictions", "Hotel pickup location"],
    updatedAt: new Date().toISOString()
  }
};

const stateFile = fileURLToPath(new URL("../data/pilot-state.json", import.meta.url));
if (existsSync(stateFile)) {
  try {
    const saved = JSON.parse(readFileSync(stateFile, "utf8")) as { users?: User[]; suppliers: Supplier[]; cases: TourCase[]; messages: Message[]; summaries: Record<string, AISummary> };
    if (saved.users?.length) users = saved.users;
    suppliers = saved.suppliers;
    cases = saved.cases.map(item => ({
      ...item,
      publicUnread: item.publicUnread ?? item.unread,
      internalUnread: item.internalUnread ?? 0,
      commercialUnread: item.commercialUnread ?? 0,
      connectedAt: item.connectedAt ?? item.lastActivity,
      lastCustomerMessageAt: item.lastCustomerMessageAt ?? item.lastActivity,
      contactState: item.contactState ?? "ACTIVE"
    }));
    messages = saved.messages;
    summaries = saved.summaries;
  } catch (error) {
    console.warn("Pilot state could not be loaded; using seed data.", error);
  }
}

function persistState() {
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ users, suppliers, cases, messages, summaries }, null, 2));
}

const destinationDictionary = [
  { value: "Tokyo", terms: ["tokyo", "东京", "東京"] },
  { value: "Hakone", terms: ["hakone", "箱根"] },
  { value: "Kyoto", terms: ["kyoto", "京都"] },
  { value: "Osaka", terms: ["osaka", "大阪"] },
  { value: "Mt. Fuji", terms: ["mt. fuji", "mount fuji", "富士山"] },
  { value: "Hokkaido", terms: ["hokkaido", "北海道"] }
];

const interestDictionary = [
  { value: "Food", terms: ["food", "cuisine", "美食", "料理"] },
  { value: "Anime", terms: ["anime", "动漫", "動漫", "アニメ"] },
  { value: "Shopping", terms: ["shopping", "购物", "購物", "買い物"] },
  { value: "Culture", terms: ["culture", "文化", "历史", "歷史"] },
  { value: "Nature", terms: ["nature", "自然", "风景", "風景"] },
  { value: "Photography", terms: ["photography", "photo", "摄影", "攝影"] },
  { value: "Family-friendly", terms: ["family", "children", "kids", "家庭", "亲子", "親子", "小孩"] }
];

function includesAny(text: string, terms: string[]) {
  return terms.some(term => text.includes(term));
}

function updateSummaryFromMessage(tourCase: TourCase, message: Message, emitUpdate = true) {
  if (message.tab !== "CUSTOMER_CHAT") return;
  const current = summaries[tourCase.id] ?? {
    caseId: tourCase.id,
    destination: tourCase.destination,
    travelDate: tourCase.travelDate,
    travelers: tourCase.travelers,
    budget: tourCase.budget ?? "Not confirmed",
    language: tourCase.language,
    interests: [],
    mustVisit: [],
    specialRequests: [],
    openQuestions: [],
    updatedAt: message.createdAt
  };
  const text = message.text.trim();
  const normalized = text.toLowerCase();
  const confirmationNegated = includesAny(normalized, ["not confirmed", "not final", "not decided", "haven't confirmed", "have not confirmed", "未确认", "未確認", "尚未确认", "尚未確認", "还没有最终确认", "還沒有最終確認", "没有决定", "沒有決定"]);
  const confirmed = !confirmationNegated && includesAny(normalized, ["confirm", "confirmed", "decided", "book it", "final", "确认", "確認", "就按", "就这样", "就這樣", "定了", "決定"]);
  const discussing = includesAny(normalized, ["maybe", "consider", "if ", "perhaps", "可能", "考虑", "考慮", "如果", "或许", "或許"]);
  const status: SummaryChange["status"] = confirmed ? "CONFIRMED" : discussing ? "DISCUSSING" : "PREFERENCE";
  const changes: SummaryChange[] = [];
  const evidence: SummaryEvidence[] = [...(current.evidence ?? [])];

  function record(field: string, previousValue: string | undefined, currentValue: string, fieldStatus = status) {
    if (previousValue !== currentValue) changes.push({ field, previousValue, currentValue, status: fieldStatus, messageId: message.id, changedAt: message.createdAt });
    evidence.unshift({ field, value: currentValue, messageId: message.id, quote: text.slice(0, 180), createdAt: message.createdAt });
  }

  const destinations = destinationDictionary.filter(item => includesAny(normalized, item.terms)).map(item => item.value);
  if (destinations.length) {
    const destinationValue = destinations.join(" · ");
    record("Destination", current.destination, destinationValue);
    current.destination = destinationValue;
    tourCase.destination = destinationValue;
  }

  const travelerMatch = normalized.match(/(\d{1,2})\s*(?:(?:个|個)\s*)?(?:people|persons|travellers|travelers|guests|adults|人|位|名)/i);
  if (travelerMatch) {
    const travelers = Number(travelerMatch[1]);
    record("Travelers", String(current.travelers), String(travelers), confirmed ? "CONFIRMED" : "DISCUSSING");
    current.travelers = travelers;
    tourCase.travelers = travelers;
  }

  const budgetMatch = text.match(/(?:JPY|USD|US\$|HKD|TWD|¥|\$)\s*[\d,]+(?:\s*(?:\/\s*person|per\s*person|每人))?|[\d,]+\s*(?:日元|円|美元|港币|港幣|台币|台幣)(?:\s*\/\s*人|每人)?/i);
  const contextualBudgetMatch = text.match(/(?:预算|預算|budget)[^\d]{0,12}([\d,]+)(?:\s*(每人|\/\s*人|per\s*person))?/i);
  if (budgetMatch) {
    const budget = budgetMatch[0].replace(/\s+/g, " ").trim().replace(/[,，。]+$/, "");
    record("Budget", current.budget, budget, confirmed ? "CONFIRMED" : "DISCUSSING");
    current.budget = budget;
    tourCase.budget = budget;
  } else if (contextualBudgetMatch) {
    const budget = `${contextualBudgetMatch[1]}${contextualBudgetMatch[2] ? " / person" : " (currency not specified)"}`;
    record("Budget", current.budget, budget, confirmed ? "CONFIRMED" : "DISCUSSING");
    current.budget = budget;
    tourCase.budget = budget;
  }

  const isoDateMatch = text.match(/20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}(?:\s*(?:to|–|-|至|到)\s*20\d{2}[-/.]\d{1,2}[-/.]\d{1,2})?/i);
  const monthDateMatch = text.match(/(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:\s*(?:to|–|-)\s*\d{1,2})?/i);
  const zhDateMatch = text.match(/\d{1,2}\s*月\s*\d{1,2}\s*日?(?:\s*(?:至|到|-)\s*\d{1,2}\s*日?)?/);
  const detectedDate = isoDateMatch?.[0] ?? monthDateMatch?.[0] ?? zhDateMatch?.[0];
  if (detectedDate) {
    record("Travel date", current.travelDate, detectedDate, confirmed ? "CONFIRMED" : "DISCUSSING");
    current.travelDate = detectedDate;
    tourCase.travelDate = detectedDate;
  }

  const detectedInterests = interestDictionary.filter(item => includesAny(normalized, item.terms)).map(item => item.value);
  if (detectedInterests.length) {
    const nextInterests = Array.from(new Set([...current.interests, ...detectedInterests]));
    record("Interests", current.interests.join(" · "), nextInterests.join(" · "), "PREFERENCE");
    current.interests = nextInterests;
  }

  const specialRequests: string[] = [];
  if (includesAny(normalized, ["private car", "private vehicle", "chartered car", "包车", "包車", "専用車"])) specialRequests.push("Private vehicle");
  if (includesAny(normalized, ["english guide", "english-speaking guide", "英文导游", "英文導遊"])) specialRequests.push("English-speaking guide");
  if (includesAny(normalized, ["mandarin guide", "chinese-speaking guide", "中文导游", "中文導遊"])) specialRequests.push("Mandarin-speaking guide");
  if (includesAny(normalized, ["wheelchair", "轮椅", "輪椅"])) specialRequests.push("Wheelchair accessible");
  if (specialRequests.length) {
    const nextRequests = Array.from(new Set([...current.specialRequests, ...specialRequests]));
    record("Special requests", current.specialRequests.join(" · "), nextRequests.join(" · "), confirmed ? "CONFIRMED" : "DISCUSSING");
    current.specialRequests = nextRequests;
  }

  const mustVisitSignal = includesAny(normalized, ["must visit", "definitely visit", "一定要去", "必去", "必须去", "必須去"]);
  if (mustVisitSignal && destinations.length) {
    const nextMustVisit = Array.from(new Set([...current.mustVisit, ...destinations]));
    record("Must visit", current.mustVisit.join(" · "), nextMustVisit.join(" · "), confirmed ? "CONFIRMED" : "PREFERENCE");
    current.mustVisit = nextMustVisit;
  }

  if (includesAny(normalized, ["dietary", "vegetarian", "vegan", "allergy", "忌口", "素食", "过敏", "過敏"])) current.openQuestions = current.openQuestions.filter(item => !item.toLowerCase().includes("dietary"));
  if (includesAny(normalized, ["hotel", "pickup", "接送", "接駁", "酒店", "饭店", "飯店"])) current.openQuestions = current.openQuestions.filter(item => !item.toLowerCase().includes("pickup"));

  if (!changes.length) return;
  current.lastChanges = changes;
  current.evidence = evidence.slice(0, 30);
  current.updatedAt = message.createdAt;
  summaries[tourCase.id] = current;
  if (emitUpdate) io.emit("summary.updated", current);
}

function currentUser(req: express.Request): User {
  const id = req.header("x-user-id") ?? "u-klook-1";
  return users.find(u => u.id === id) ?? users[0];
}

function canAccessCase(user: User, tourCase: TourCase): boolean {
  if (user.role === "KLOOK_AGENT" || user.role === "KLOOK_SUPERVISOR") return true;
  return user.role === "SUPPLIER_STAFF"
    && user.supplierId === tourCase.assignedSupplierId
    && tourCase.controlState !== "KLOOK_TAKEN_CONTROL";
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/bootstrap", (req, res) => {
  const user = currentUser(req);
  const authorizedCases = cases.filter(c => canAccessCase(user, c));
  const visibleSuppliers = user.role === "SUPPLIER_STAFF"
    ? suppliers.filter(item => item.id === user.supplierId).map(({ inviteToken: _inviteToken, ...item }) => item)
    : suppliers;
  res.json({ user, users: users.filter(item => item.role !== "SUPPLIER_STAFF"), suppliers: visibleSuppliers, cases: authorizedCases });
});

app.get("/api/supplier-invitations/:token", (req, res) => {
  const supplier = suppliers.find(item => item.inviteToken === req.params.token);
  if (!supplier) return res.status(404).json({ code: "INVITATION_NOT_FOUND" });
  res.json({ supplierName: supplier.name, contactName: supplier.contactName ?? "", contactEmail: supplier.contactEmail ?? "", status: supplier.connectionStatus ?? "INVITED" });
});

app.post("/api/supplier-invitations/:token/accept", (req, res) => {
  const supplier = suppliers.find(item => item.inviteToken === req.params.token);
  if (!supplier) return res.status(404).json({ code: "INVITATION_NOT_FOUND" });
  const name = String(req.body.name ?? supplier.contactName ?? "").trim();
  const email = String(req.body.email ?? supplier.contactEmail ?? "").trim().toLowerCase();
  if (!name || !email) return res.status(400).json({ code: "CONTACT_REQUIRED" });
  let connectedUser = users.find(item => item.id === supplier.connectedUserId || (item.role === "SUPPLIER_STAFF" && item.email.toLowerCase() === email));
  if (!connectedUser) {
    connectedUser = { id: `u-supplier-${randomUUID()}`, name, email, role: "SUPPLIER_STAFF", supplierId: supplier.id, locale: "en" };
    users.push(connectedUser);
  } else {
    connectedUser.supplierId = supplier.id;
  }
  supplier.contactName = name;
  supplier.contactEmail = email;
  supplier.connectedUserId = connectedUser.id;
  supplier.connectionStatus = "CONNECTED";
  supplier.lastActivity = new Date().toISOString();
  persistState();
  io.emit("supplier.updated", supplier);
  res.json({ supplier: { ...supplier, inviteToken: undefined }, user: connectedUser });
});

app.get("/api/cases/:caseId/messages", (req, res) => {
  const user = currentUser(req);
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  if (!canAccessCase(user, tourCase)) return res.status(403).json({ code: "CASE_PERMISSION_DENIED" });

  const result = messages.filter(m => {
    if (m.caseId !== tourCase.id) return false;
    if (user.role === "SUPPLIER_STAFF") return true;
    return true;
  });
  res.json(result);
});

app.get("/api/cases/:caseId/summary", (req, res) => {
  const user = currentUser(req);
  if (user.role === "SUPPLIER_STAFF") return res.status(403).json({ code: "SUMMARY_KLOOK_ONLY" });
  const summary = summaries[req.params.caseId];
  res.json(summary ?? null);
});

app.put("/api/cases/:caseId/summary", (req, res) => {
  const user = currentUser(req);
  if (user.role === "SUPPLIER_STAFF") return res.status(403).json({ code: "SUMMARY_KLOOK_ONLY" });
  const current = summaries[req.params.caseId];
  if (!current) return res.status(404).json({ code: "SUMMARY_NOT_FOUND" });
  const manualSummary = String(req.body.manualSummary ?? "").trim();
  if (!manualSummary) return res.status(400).json({ code: "SUMMARY_REQUIRED" });
  const editedAt = new Date().toISOString();
  current.manualSummary = manualSummary;
  current.manuallyEditedAt = editedAt;
  current.manuallyEditedBy = user.name;
  current.manualEdits = [...(current.manualEdits ?? []), { id: `summary-edit-${Date.now()}`, text: manualSummary, editedAt, editedBy: user.name }];
  current.updatedAt = editedAt;
  persistState();
  io.emit("summary.updated", current);
  res.json(current);
});

app.post("/api/cases/:caseId/summary/generate", (req, res) => {
  // Rebuild from conversation evidence only; case metadata is never treated as customer input.
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  const previousUpdatedAt = summaries[tourCase.id]?.updatedAt ?? "1970-01-01T00:00:00.000Z";
  const previousManualSummary = summaries[tourCase.id]?.manualSummary;
  const previousManualEdits = summaries[tourCase.id]?.manualEdits ?? [];
  const previousManualEditor = summaries[tourCase.id]?.manuallyEditedBy;
  const previousManualEditTime = summaries[tourCase.id]?.manuallyEditedAt;
  const pendingMessages = messages.filter(message => message.caseId === tourCase.id && message.tab === "CUSTOMER_CHAT" && message.kind !== "SUMMARY_TO_CUSTOMER" && message.createdAt > previousUpdatedAt);
  const conversationMessages = messages.filter(message => message.caseId === tourCase.id && message.tab === "CUSTOMER_CHAT" && message.kind !== "SUMMARY_TO_CUSTOMER");
  summaries[tourCase.id] = {
    caseId: tourCase.id,
    destination: "",
    travelDate: "",
    travelers: 0,
    budget: "",
    language: "",
    interests: [],
    mustVisit: [],
    specialRequests: [],
    openQuestions: [],
    lastChanges: [],
    evidence: [],
    manualSummary: previousManualSummary,
    manualEdits: previousManualEdits,
    manuallyEditedBy: previousManualEditor,
    manuallyEditedAt: previousManualEditTime,
    updatedAt: "1970-01-01T00:00:00.000Z"
  };
  conversationMessages.forEach(message => updateSummaryFromMessage(tourCase, message, false));
  const result = summaries[tourCase.id];
  if (result) {
    result.updatedAt = new Date().toISOString();
    io.emit("summary.updated", result);
  }
  persistState();
  res.json({ summary: result ?? null, processedMessages: pendingMessages.length });
});

app.post("/api/cases/:caseId/messages", (req, res) => {
  const user = currentUser(req);
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  if (!canAccessCase(user, tourCase)) return res.status(403).json({ code: "CASE_PERMISSION_DENIED" });
  if (user.role.startsWith("KLOOK") && tourCase.claimedByUserId && tourCase.claimedByUserId !== user.id) {
    return res.status(409).json({ code: "CASE_LOCKED", claimedBy: tourCase.claimedByUserName });
  }

  const tab = req.body.tab as "CUSTOMER_CHAT" | "INTERNAL_CHAT";
  const message: Message = {
    id: `m-${Date.now()}`,
    caseId: tourCase.id,
    tab,
    senderId: user.id,
    senderName: user.name,
    senderRole: user.role,
    text: String(req.body.text ?? ""),
    kind: req.body.kind === "SUMMARY_TO_CUSTOMER"
      ? "SUMMARY_TO_CUSTOMER"
      : req.body.kind === "SUMMARY_TO_INTERNAL"
        ? "SUMMARY_TO_INTERNAL"
        : "CHAT",
    createdAt: new Date().toISOString()
  };
  messages.push(message);
  tourCase.lastMessage = message.text;
  tourCase.lastActivity = message.createdAt;

  const containsCommercialTerms = /(價格|价钱|價錢|报价|報價|支付|付款|折扣|優惠|优惠|price|pricing|quote|quotation|payment|pay\s*link|discount|promo|https?:\/\/|www\.)/i.test(message.text);
  if (user.role === "SUPPLIER_STAFF" && containsCommercialTerms) {
    tourCase.commercialUnread = (tourCase.commercialUnread ?? 0) + 1;
  }

  if (user.role.startsWith("KLOOK") && tourCase.controlState === "SUPPLIER_HANDLING" && tab === "CUSTOMER_CHAT") {
    tourCase.controlState = "KLOOK_SUPERVISING";
  }
  persistState();

  io.emit("message.created", message);
  io.emit("case.updated", tourCase);
  res.status(201).json(message);
});

app.post("/api/cases/:caseId/claim", (req, res) => {
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  if (tourCase.claimedByUserId && tourCase.claimedByUserId !== user.id) {
    return res.status(409).json({ code: "CASE_LOCKED", claimedBy: tourCase.claimedByUserName });
  }
  tourCase.claimedByUserId = user.id;
  tourCase.claimedByUserName = user.name;
  tourCase.claimedAt = new Date().toISOString();
  persistState();
  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

app.post("/api/cases/:caseId/release", (req, res) => {
  const user = currentUser(req);
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  if (tourCase.claimedByUserId !== user.id && user.role !== "KLOOK_SUPERVISOR") {
    return res.status(403).json({ code: "NOT_LOCK_OWNER" });
  }
  delete tourCase.claimedByUserId;
  delete tourCase.claimedByUserName;
  delete tourCase.claimedAt;
  tourCase.connectedAt = new Date().toISOString();
  tourCase.lastActivity = tourCase.connectedAt;
  tourCase.contactState = "ACTIVE";
  persistState();
  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

app.patch("/api/cases/:caseId/details", (req, res) => {
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  if (typeof req.body.orderNumber === "string") tourCase.orderNumber = req.body.orderNumber.trim() || undefined;
  if (Array.isArray(req.body.tags)) tourCase.tags = req.body.tags.map(String).map((value: string) => value.trim()).filter(Boolean).slice(0, 12);
  if (typeof req.body.pinnedKlookUserId === "string") tourCase.pinnedKlookUserId = req.body.pinnedKlookUserId || undefined;
  tourCase.lastActivity = new Date().toISOString();
  persistState();
  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

app.post("/api/cases/:caseId/notes", (req, res) => {
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  const text = String(req.body.text ?? "").trim();
  if (!text) return res.status(400).json({ code: "NOTE_REQUIRED" });
  const note: CaseNote = { id: `note-${Date.now()}`, authorId: user.id, authorName: user.name, text, createdAt: new Date().toISOString() };
  tourCase.notes.push(note);
  tourCase.lastActivity = note.createdAt;
  persistState();
  io.emit("case.updated", tourCase);
  res.status(201).json(tourCase);
});

app.post("/api/cases/:caseId/assign", (req, res) => {
  const user = currentUser(req);
  if (user.role === "SUPPLIER_STAFF") return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  const supplier = suppliers.find(s => s.id === req.body.supplierId);
  if (!tourCase || !supplier) return res.status(404).json({ code: "RESOURCE_NOT_FOUND" });
  if (tourCase.assignedSupplierId && tourCase.assignedSupplierId !== supplier.id) {
    return res.status(409).json({ code: "CASE_ALREADY_ASSIGNED", assignedSupplierId: tourCase.assignedSupplierId });
  }

  const previousSupplier = suppliers.find(item => item.id === tourCase.assignedSupplierId);
  if (previousSupplier && previousSupplier.id !== supplier.id) previousSupplier.activeCases = Math.max(0, previousSupplier.activeCases - 1);
  const isNewAssignment = tourCase.assignedSupplierId !== supplier.id;
  tourCase.assignedSupplierId = supplier.id;
  tourCase.status = "SUPPLIER_ASSIGNED";
  tourCase.controlState = "SUPPLIER_HANDLING";
  tourCase.lastActivity = new Date().toISOString();
  if (isNewAssignment) supplier.activeCases += 1;
  persistState();
  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

app.post("/api/cases/:caseId/unassign", (req, res) => {
  const user = currentUser(req);
  if (user.role === "SUPPLIER_STAFF") return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });
  const previousSupplier = suppliers.find(item => item.id === tourCase.assignedSupplierId);
  if (previousSupplier) previousSupplier.activeCases = Math.max(0, previousSupplier.activeCases - 1);
  delete tourCase.assignedSupplierId;
  tourCase.status = "KLOOK_REVIEWING";
  tourCase.controlState = "KLOOK_HANDLING";
  tourCase.lastActivity = new Date().toISOString();
  persistState();
  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

app.post("/api/suppliers", (req, res) => {
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const name = String(req.body.name ?? "").trim();
  if (!name) return res.status(400).json({ code: "SUPPLIER_NAME_REQUIRED" });
  const supplier: Supplier = {
    id: `s-${Date.now()}`,
    name,
    regions: Array.isArray(req.body.regions) ? req.body.regions.map(String).filter(Boolean) : [],
    languages: Array.isArray(req.body.languages) ? req.body.languages.map(String).filter(Boolean) : [],
    specialties: Array.isArray(req.body.specialties) ? req.body.specialties.map(String).filter(Boolean) : [],
    online: true,
    activeCases: 0,
    lastActivity: "now",
    contactName: String(req.body.contactName ?? "").trim() || undefined,
    contactEmail: String(req.body.contactEmail ?? req.body.contactEmails?.[0] ?? "").trim().toLowerCase() || undefined,
    contactEmails: Array.isArray(req.body.contactEmails) ? req.body.contactEmails.map(String).map((email: string) => email.trim().toLowerCase()).filter(Boolean).slice(0, 2) : undefined,
    inviteToken: randomUUID(),
    connectionStatus: "INVITED"
  };
  suppliers.push(supplier);
  persistState();
  io.emit("supplier.created", supplier);
  res.status(201).json(supplier);
});

app.post("/api/suppliers/:supplierId/invite", (req, res) => {
  const user = currentUser(req);
  if (!user.role.startsWith("KLOOK")) return res.status(403).json({ code: "KLOOK_ONLY" });
  const supplier = suppliers.find(item => item.id === req.params.supplierId);
  if (!supplier) return res.status(404).json({ code: "SUPPLIER_NOT_FOUND" });
  supplier.inviteToken = supplier.inviteToken ?? randomUUID();
  supplier.connectionStatus = supplier.connectedUserId ? "CONNECTED" : "INVITED";
  persistState();
  io.emit("supplier.updated", supplier);
  res.json(supplier);
});

app.post("/api/cases/:caseId/control", (req, res) => {
  const user = currentUser(req);
  if (user.role === "SUPPLIER_STAFF") return res.status(403).json({ code: "KLOOK_ONLY" });
  const tourCase = cases.find(c => c.id === req.params.caseId);
  if (!tourCase) return res.status(404).json({ code: "CASE_NOT_FOUND" });

  const action = String(req.body.action);
  if (!['SUPERVISE', 'TAKE_CONTROL', 'RETURN_TO_SUPPLIER'].includes(action)) return res.status(400).json({ code: "INVALID_CONTROL_ACTION" });
  if (action === "SUPERVISE") tourCase.controlState = "KLOOK_SUPERVISING";
  if (action === "TAKE_CONTROL") tourCase.controlState = "KLOOK_TAKEN_CONTROL";
  if (action === "RETURN_TO_SUPPLIER") {
    if (!tourCase.assignedSupplierId) return res.status(409).json({ code: "NO_ASSIGNED_SUPPLIER" });
    tourCase.controlState = "SUPPLIER_HANDLING";
  }

  persistState();

  io.emit("case.updated", tourCase);
  res.json(tourCase);
});

io.on("connection", socket => {
  socket.emit("connected", { ok: true });
});

const port = 4000;
httpServer.listen(port, () => console.log(`API listening on http://localhost:${port}`));
