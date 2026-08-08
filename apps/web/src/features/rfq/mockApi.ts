import type { AISummary, Supplier, TourCase } from "@klook/shared";
import type { CustomerPriority, SupplierMatch } from "./types";

const wait = (duration = 650) => new Promise(resolve => window.setTimeout(resolve, duration));

export async function mockCustomerPriorities(cases: TourCase[]): Promise<CustomerPriority[]> {
  await wait(620);
  return cases.map(item => {
    const daysToTravel = Math.ceil((new Date(item.travelDate).getTime() - Date.now()) / 86_400_000);
    const reasons = [
      ...(daysToTravel <= 7 ? ["Travel date approaching"] : []),
      ...(item.urgent ? ["Marked urgent"] : []),
      ...(!item.assignedSupplierId ? ["Supplier not assigned"] : []),
      ...((item.commercialUnread ?? 0) > 0 ? ["Supplier quote waiting"] : [])
    ];
    const score = Math.min(99, 38 + (item.urgent ? 30 : 0) + (!item.assignedSupplierId ? 18 : 0) + (daysToTravel <= 7 ? 22 : 0));
    return { caseId: item.id, score, level: score >= 75 ? "HIGH" : score >= 55 ? "MEDIUM" : "NORMAL", reasons: reasons.length ? reasons : ["Recent customer activity"] };
  });
}

export async function mockSupplierMatches(summary: AISummary | null, suppliers: Supplier[]): Promise<SupplierMatch[]> {
  await wait(720);
  const destination = summary?.destination.toLowerCase() ?? "";
  const language = summary?.language.toLowerCase() ?? "";
  return suppliers.map((supplier, index) => {
    const regionMatch = supplier.regions.some(region => destination.includes(region.toLowerCase()) || region.toLowerCase().includes(destination));
    const languageMatch = supplier.languages.some(item => language.includes(item.toLowerCase()) || item.toLowerCase().includes(language));
    const score = Math.min(98, 64 + (regionMatch ? 18 : 0) + (languageMatch ? 10 : 0) + (supplier.online ? 5 : 0) - index * 2);
    return {
      supplierId: supplier.id,
      score,
      reasons: [regionMatch ? `Covers ${summary?.destination}` : "Relevant service area", languageMatch ? `${summary?.language} support` : "Multilingual team", supplier.online ? "Available now" : "Proven delivery history"],
      responseTime: `${3 + index * 2} min`,
      completedTours: 128 - index * 17,
      rating: Math.max(4.5, 4.9 - index * 0.1),
      available: supplier.online
    };
  }).sort((a, b) => b.score - a.score);
}

