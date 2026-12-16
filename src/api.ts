// Cliente da API do site público (Vercel).
// Todas as chamadas vão para a função serverless em /api/actions,
// que guarda os dados no banco (Neon/Postgres) e protege os pedidos:
// nome e detalhes só voltam para administradores e intercessores.

export interface PrayerRequest {
  id: number;
  name: string;
  category: string;
  generalReason: string;
  message: string;
  visibility: "public" | "intercessors";
  status: "praying" | "answered";
  prayedCount: number;
  testimony: string;
  createdAt: string;
}

export interface PublicRequest {
  id: number;
  category: string;
  generalReason: string;
  createdAt: string;
}

export interface Scale {
  id: number;
  date: string;
  time: string;
  title: string;
  location: string;
  focus: string;
  members: string[];
  notes: string;
}

export interface ServiceTime {
  id: number;
  weekday: string;
  time: string;
  title: string;
  location: string;
  notes: string;
}

export interface ChurchEvent {
  id: number;
  date: string;
  time: string;
  title: string;
  location: string;
  description: string;
}

export interface Member {
  id: number;
  name: string;
  role: string;
  phone: string;
  birthday: string;
  notes: string;
}

export interface Admin {
  id: number;
  name: string;
  isLeader: boolean;
}

export interface Data {
  prayingCount: number;
  totalPrayed: number;
  canViewRequests: boolean;
  hasIntercessorCode: boolean;
  publicRequests: PublicRequest[];
  isAdmin: boolean;
  requests: PrayerRequest[];
  scales: Scale[];
  serviceTimes: ServiceTime[];
  events: ChurchEvent[];
  members: Member[];
  admins: Admin[];
}

interface ScaleInput {
  actor: string;
  date: string;
  time: string;
  title: string;
  location: string;
  focus: string;
  members: string[];
  notes: string;
}

interface ServiceTimeInput {
  actor: string;
  weekday: string;
  time: string;
  title: string;
  location: string;
  notes: string;
}

interface EventInput {
  actor: string;
  date: string;
  time: string;
  title: string;
  location: string;
  description: string;
}

interface MemberInput {
  actor: string;
  name: string;
  role: string;
  phone: string;
  birthday: string;
  notes: string;
}

async function call<T>(action: string, args: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  } catch {
    throw new Error("Sem conexão com o site agora. Confira a internet e tente de novo.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Não foi possível completar agora. Tente de novo.";
    throw new Error(message);
  }
  return payload as T;
}

const ok = (action: string, args: Record<string, unknown>) => call<{ ok: boolean }>(action, args);
const created = (action: string, args: Record<string, unknown>) => call<{ id: number }>(action, args);

export const api = {
  getData: (args: { actor: string }) => call<Data>("getData", { ...args }),
  createRequest: (args: { name: string; category: string; generalReason: string; message: string }) =>
    created("createRequest", { ...args }),
  prayFor: (args: { actor: string; id: number }) => call<{ prayedCount: number }>("prayFor", { ...args }),
  markAnswered: (args: { actor: string; id: number; testimony: string }) => ok("markAnswered", { ...args }),
  reopenRequest: (args: { actor: string; id: number }) => ok("reopenRequest", { ...args }),
  deleteRequest: (args: { actor: string; id: number }) => ok("deleteRequest", { ...args }),
  createScale: (args: ScaleInput) => created("createScale", { ...args }),
  updateScale: (args: ScaleInput & { id: number }) => ok("updateScale", { ...args }),
  deleteScale: (args: { actor: string; id: number }) => ok("deleteScale", { ...args }),
  createServiceTime: (args: ServiceTimeInput) => created("createServiceTime", { ...args }),
  updateServiceTime: (args: ServiceTimeInput & { id: number }) => ok("updateServiceTime", { ...args }),
  deleteServiceTime: (args: { actor: string; id: number }) => ok("deleteServiceTime", { ...args }),
  createEvent: (args: EventInput) => created("createEvent", { ...args }),
  updateEvent: (args: EventInput & { id: number }) => ok("updateEvent", { ...args }),
  deleteEvent: (args: { actor: string; id: number }) => ok("deleteEvent", { ...args }),
  claimAdmin: (args: { name: string; pin: string; setupCode: string }) => created("claimAdmin", { ...args }),
  addAdmin: (args: { actor: string; name: string; isLeader: boolean }) => created("addAdmin", { ...args }),
  removeAdmin: (args: { actor: string; id: number }) => ok("removeAdmin", { ...args }),
  setIntercessorCode: (args: { actor: string; code: string }) => ok("setIntercessorCode", { ...args }),
  createMember: (args: MemberInput) => created("createMember", { ...args }),
  updateMember: (args: MemberInput & { id: number }) => ok("updateMember", { ...args }),
  deleteMember: (args: { actor: string; id: number }) => ok("deleteMember", { ...args }),
};
