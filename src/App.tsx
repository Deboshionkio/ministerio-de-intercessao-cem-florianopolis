import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
CalendarDays,
Church,
Clock,
Flame,
HandHeart,
HeartHandshake,
Lock,
MapPin,
Pencil,
Phone,
Plus,
Search,
ShieldCheck,
Sparkles,
Trash2,
Users,
X,
} from "lucide-react";
import { api, type Data } from "./api";

// Limites dos campos, iguais aos validados na API (api/actions.js).
const FIELDS = {
  createRequest: { name: { maxLength: 80 }, generalReason: { maxLength: 120 }, message: { maxLength: 1000 } },
  markAnswered: { testimony: { maxLength: 1000 } },
  setIntercessorCode: { code: { maxLength: 64 } },
  createScale: { title: { maxLength: 120 }, location: { maxLength: 120 }, focus: { maxLength: 200 }, notes: { maxLength: 500 } },
  createMember: { name: { maxLength: 80 }, phone: { maxLength: 30 }, birthday: { maxLength: 20 }, notes: { maxLength: 300 } },
  createServiceTime: { title: { maxLength: 120 }, location: { maxLength: 120 }, notes: { maxLength: 300 } },
  createEvent: { title: { maxLength: 120 }, location: { maxLength: 120 }, description: { maxLength: 600 } },
  claimAdmin: { name: { maxLength: 80 }, pin: { maxLength: 64 } },
  addAdmin: { name: { maxLength: 80 } },
};
type PrayerRequest = Data["requests"][number];
type Scale = Data["scales"][number];
type Member = Data["members"][number];
type ServiceTime = Data["serviceTimes"][number];
type ChurchEvent = Data["events"][number];

const CATEGORIES = [
  "Saúde",
  "Cura",
  "Milagre",
  "Emprego",
  "Família",
  "Financeiro",
  "Vida espiritual",
  "Relacionamentos",
  "Outro",
];
const WEEKDAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const ROLES = ["Líder", "Intercessor(a)", "Coordenador(a)", "Secretário(a)", "Convidado(a)", "Outro"];

const NAV = [
  { id: "pedido", label: "Pedido de Oração" },
  { id: "escalas", label: "Escalas de Intercessão" },
  { id: "cultos", label: "Horários de Culto" },
  { id: "programacao", label: "Programação" },
];

function todayStr(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function fmtDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

function dayLabel(date: string): string {
  const today = new Date(`${todayStr()}T12:00:00`);
  const d = new Date(`${date}T12:00:00`);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  if (diff > 1) return `Daqui a ${diff} dias`;
  if (diff === -1) return "Ontem";
  return `Há ${-diff} dias`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-base text-[var(--text)] outline-none focus:border-[var(--gold)]";
const labelCls = "block text-sm font-medium text-[var(--dim)] mb-1.5";

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="font-display text-2xl font-semibold">{title}</h3>
          <button type="button" aria-label="Fechar" onClick={onClose} className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface-2)]">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SectionHead({
  icon,
  title,
  sub,
  action,
}: {
  icon: ReactNode;
  title: string;
  sub: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--plum)] text-[var(--gold)]">{icon}</span>
          <div>
            <h2 className="font-display text-3xl font-semibold leading-none sm:text-4xl">{title}</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">{sub}</p>
          </div>
        </div>
        {action}
      </div>
      <div className="gold-rule mt-4" />
    </div>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] shadow-sm"
    >
      <Plus size={17} /> {label}
    </button>
  );
}

function EmptyState({ text, hint }: { text: string; hint?: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
      <Flame className="flame mx-auto text-[var(--gold)]" size={26} />
      <p className="font-display mt-2 text-xl font-semibold">{text}</p>
      {hint ? <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">{hint}</p> : null}
    </div>
  );
}

function ConfirmDelete({ label, onConfirm, pending }: { label: string; onConfirm: () => void; pending?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" aria-label={label} onClick={() => setAsking(true)} className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface-2)] hover:text-[var(--rose)]">
        <Trash2 size={17} />
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className="text-[var(--dim)]">Apagar?</span>
      <button type="button" disabled={pending} onClick={onConfirm} className="rounded-full bg-[var(--rose)] px-3 py-1.5 font-semibold text-white">
        Sim
      </button>
      <button type="button" onClick={() => setAsking(false)} className="rounded-full bg-[var(--surface-2)] px-3 py-1.5 font-medium">
        Não
      </button>
    </span>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [adminName, setAdminName] = useState<string>(() => {
    try {
      return localStorage.getItem("intercessao-admin") ?? "";
    } catch {
      return "";
    }
  });
  const [adminPin, setAdminPin] = useState<string>(() => {
    try {
      return localStorage.getItem("intercessao-admin-pin") ?? "";
    } catch {
      return "";
    }
  });
  const [intercessorName, setIntercessorName] = useState<string>(() => {
    try {
      return localStorage.getItem("intercessao-intercessor") ?? "";
    } catch {
      return "";
    }
  });
  const [intercessorCode, setIntercessorCode] = useState<string>(() => {
    try {
      return localStorage.getItem("intercessao-intercessor-codigo") ?? "";
    } catch {
      return "";
    }
  });
  const actorValue =
    adminName && adminPin
      ? `${adminName}|${adminPin}`
      : intercessorName && intercessorCode
        ? `intercessor:${intercessorName}|${intercessorCode}`
        : "";
  const data = useQuery({
    queryKey: ["data", actorValue],
    queryFn: () => api.getData({ actor: actorValue }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["data"] });
  const [adminOpen, setAdminOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const admins = data.data?.admins ?? [];
  const isAdmin = data.data?.isAdmin ?? false;
  const canViewRequests = data.data?.canViewRequests ?? false;
  const actor = isAdmin ? actorValue : "";
  const prayActor = canViewRequests ? actorValue : "";

  function enterAdmin(name: string, pin: string) {
    setAdminName(name);
    setAdminPin(pin);
    try {
      localStorage.setItem("intercessao-admin", name);
      localStorage.setItem("intercessao-admin-pin", pin);
    } catch {
      /* ignore */
    }
  }
  function exitAdmin() {
    setAdminName("");
    setAdminPin("");
    try {
      localStorage.removeItem("intercessao-admin");
      localStorage.removeItem("intercessao-admin-pin");
    } catch {
      /* ignore */
    }
  }
  function enterIntercessor(name: string, code: string) {
    setIntercessorName(name);
    setIntercessorCode(code);
    try {
      localStorage.setItem("intercessao-intercessor", name);
      localStorage.setItem("intercessao-intercessor-codigo", code);
    } catch {
      /* ignore */
    }
  }
  function exitIntercessor() {
    setIntercessorName("");
    setIntercessorCode("");
    try {
      localStorage.removeItem("intercessao-intercessor");
      localStorage.removeItem("intercessao-intercessor-codigo");
    } catch {
      /* ignore */
    }
  }

  const requests = data.data?.requests ?? [];
  const scales = data.data?.scales ?? [];
  const members = data.data?.members ?? [];
  const serviceTimes = data.data?.serviceTimes ?? [];
  const events = data.data?.events ?? [];

  const prayingCount = data.data?.prayingCount ?? 0;
  const totalPrayed = data.data?.totalPrayed ?? 0;
  const intercessorNames = [
    ...new Set([...members.map((m) => m.name), ...scales.flatMap((s) => s.members)]),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const nextScale = scales.find((s) => s.date >= todayStr());

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-40 bg-[var(--plum)]/95 text-[#f6efe6] shadow-lg backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 pt-safe">
          <div className="flex items-center justify-between gap-3 py-3">
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="flex items-center gap-2.5 text-left" aria-label="Voltar ao início">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[var(--gold)]">
                <Flame className="flame" size={19} />
              </span>
              <span className="font-display text-xl font-semibold leading-none">
                Ministério de Intercessão
                <span className="mt-0.5 block font-sans text-[11px] font-medium tracking-wide text-white/60">
                  CEM Florianópolis
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 px-3.5 py-2 text-sm font-medium hover:bg-white/10"
            >
              <ShieldCheck size={16} className="text-[var(--gold)]" />
              {isAdmin ? adminName : "Administrador"}
            </button>
          </div>
          <nav aria-label="Seções do site" className="flex flex-wrap gap-1.5 pb-3">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToId(item.id)}
                className="rounded-full bg-white/10 px-3.5 py-2 text-sm font-medium hover:bg-[var(--gold)] hover:text-[#241503]"
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Abertura */}
      <section className="relative overflow-hidden bg-[var(--plum)] text-[#f6efe6]">
        <div className="absolute inset-0 bg-gradient-to-br from-[#3d1f2b] via-[var(--plum)] to-[#7a5a1e] opacity-90" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--plum)]/40 via-transparent to-[var(--plum)]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-16 sm:pb-20 sm:pt-24">
          <div className="rise max-w-2xl">
            <p className="font-display text-2xl italic text-[var(--gold)]">“Orai sem cessar.”</p>
            <p className="mt-1 text-sm tracking-wide text-white/70">1 Tessalonicenses 5:17</p>
            <h1 className="font-display mt-5 text-5xl font-semibold leading-[1.02] sm:text-6xl">
              Estamos orando<br />por você.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
              Qualquer pessoa pode deixar o seu pedido de oração aqui. Para todo
              mundo aparece só a categoria, sem nome e sem detalhes — quem ora
              pelos pedidos são os intercessores do grupo, em área reservada.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => scrollToId("pedido")}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--gold)] px-6 py-3.5 font-semibold text-[#241503] shadow-xl"
              >
                <HandHeart size={19} /> Fazer meu pedido de oração
              </button>
              <button
                type="button"
                onClick={() => scrollToId("escalas")}
                className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-6 py-3.5 font-semibold backdrop-blur"
              >
                <Users size={19} /> Ver escalas de intercessão
              </button>
            </div>
          </div>
          <div className="mt-12 grid max-w-2xl grid-cols-3 gap-3">
            {[
              { value: prayingCount, label: prayingCount === 1 ? "pedido em oração" : "pedidos em oração" },
              { value: totalPrayed, label: totalPrayed === 1 ? "oração registrada" : "orações registradas" },
              { value: members.length, label: members.length === 1 ? "intercessor no grupo" : "intercessores no grupo" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
                <p className="font-display text-3xl font-semibold text-[var(--gold)]">{stat.value}</p>
                <p className="text-xs leading-snug text-white/75 sm:text-sm">{stat.label}</p>
              </div>
            ))}
          </div>
          {nextScale ? (
            <p className="mt-5 text-sm text-white/80">
              <Sparkles size={15} className="mr-1 inline text-[var(--gold)]" />
              Próxima escala: <strong>{nextScale.title}</strong> — {fmtDate(nextScale.date)}
              {nextScale.time ? `, às ${nextScale.time}` : ""} ({dayLabel(nextScale.date).toLowerCase()})
            </p>
          ) : null}
        </div>
      </section>

      {notice ? (
        <div role="status" className="mx-auto max-w-6xl px-4 pt-4">
          <p className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm font-medium shadow-sm ring-1 ring-[var(--border)]">{notice}</p>
        </div>
      ) : null}

      {data.isPending ? (
        <p className="mx-auto max-w-6xl px-4 py-16 text-center text-[var(--dim)]">Carregando…</p>
      ) : data.error ? (
        <div className="mx-auto max-w-6xl px-4 py-16 text-center">
          <p className="mx-auto max-w-xl text-[var(--dim)]">{data.error instanceof Error ? data.error.message : "Não foi possível carregar agora."}</p>
          <button type="button" onClick={() => data.refetch()} className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">
            Tentar de novo
          </button>
        </div>
      ) : (
        <main className="mx-auto max-w-6xl px-4">
          <RequestSection
            requests={requests}
            publicRequests={data.data?.publicRequests ?? []}
            canViewRequests={canViewRequests}
            hasIntercessorCode={data.data?.hasIntercessorCode ?? false}
            intercessorNames={intercessorNames}
            intercessorName={intercessorName}
            isAdmin={isAdmin}
            actor={actor}
            prayActor={prayActor}
            enterIntercessor={(name, code) => {
              enterIntercessor(name, code);
              setNotice(`Você entrou como intercessor(a): ${name}. Agora pode ver os pedidos e orar por eles.`);
            }}
            exitIntercessor={() => {
              exitIntercessor();
              setNotice("Você saiu da área dos intercessores. Os pedidos voltaram a ficar reservados.");
            }}
            invalidate={invalidate}
            setNotice={setNotice}
          />
          <ScaleSection
            scales={scales}
            members={members}
            isAdmin={isAdmin}
            actor={actor}
            invalidate={invalidate}
            setNotice={setNotice}
            openAdmin={() => setAdminOpen(true)}
          />
          <ServiceSection
            serviceTimes={serviceTimes}
            isAdmin={isAdmin}
            actor={actor}
            invalidate={invalidate}
            setNotice={setNotice}
          />
          <ProgramSection
            events={events}
            isAdmin={isAdmin}
            actor={actor}
            invalidate={invalidate}
            setNotice={setNotice}
          />
        </main>
      )}

      <footer className="mt-4 bg-[var(--plum)] text-[#f6efe6]">
        <div className="mx-auto max-w-6xl px-4 py-12 text-center">
          <Flame className="flame mx-auto text-[var(--gold)]" size={26} />
          <p className="font-display mx-auto mt-3 max-w-xl text-2xl italic leading-snug">
            “A oração feita por um justo pode muito em seus efeitos.”
          </p>
          <p className="mt-2 text-sm text-white/65">Tiago 5:16</p>
          <div className="gold-rule mx-auto mt-6 max-w-xs" />
          <p className="mt-6 text-sm text-white/65">Ministério de Intercessão — CEM Florianópolis. Orando uns pelos outros, todos os dias.</p>
        </div>
        <div className="pb-safe" />
      </footer>

      {adminOpen ? (
        <AdminSheet
          admins={admins}
          hasIntercessorCode={data.data?.hasIntercessorCode ?? false}
          isAdmin={isAdmin}
          adminName={adminName}
          actor={actor}
          invalidate={invalidate}
          enterAdmin={(name, pin) => {
            enterAdmin(name, pin);
            setAdminOpen(false);
            setNotice(`Você entrou como administrador: ${name}. Agora pode ver os pedidos de oração, adicionar membros, escalas, cultos e programação.`);
          }}
          exitAdmin={() => {
            exitAdmin();
            setAdminOpen(false);
            setNotice("Você saiu do modo administrador.");
          }}
          onClose={() => setAdminOpen(false)}
        />
      ) : null}
    </div>
  );
}

/* ---------------- Pedido de Oração ---------------- */

function RequestSection({
  requests,
  publicRequests,
  canViewRequests,
  hasIntercessorCode,
  intercessorNames,
  intercessorName,
  isAdmin,
  actor,
  prayActor,
  enterIntercessor,
  exitIntercessor,
  invalidate,
  setNotice,
 }: {
  requests: PrayerRequest[];
  publicRequests: Data["publicRequests"];
  canViewRequests: boolean;
  hasIntercessorCode: boolean;
  intercessorNames: string[];
  intercessorName: string;
  isAdmin: boolean;
  actor: string;
  prayActor: string;
  enterIntercessor: (name: string, code: string) => void;
  exitIntercessor: () => void;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0] ?? "Outro");
  const [generalReason, setGeneralReason] = useState("");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [filter, setFilter] = useState<"praying" | "answered" | "all">("praying");
  const [search, setSearch] = useState("");
  const [prayedIds, setPrayedIds] = useState<number[]>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem("intercessao-orando") ?? "[]");
      return Array.isArray(raw) ? raw.filter((n): n is number => typeof n === "number") : [];
    } catch {
      return [];
    }
  });
  const [answering, setAnswering] = useState<PrayerRequest | null>(null);
  const [testimony, setTestimony] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api.createRequest({ name: name.trim(), category, generalReason: generalReason.trim(), message: message.trim() }),
    onSuccess: () => {
      setName("");
      setGeneralReason("");
      setMessage("");
      setFormError("");
      setNotice("Pedido recebido. Publicamente aparece só a categoria, sem o seu nome — os intercessores vão orar por você. 🙏");
      invalidate();
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo."),
  });

  const pray = useMutation({
    mutationFn: (id: number) => api.prayFor({ actor: prayActor, id }),
    onSuccess: (_data, id) => {
      const next = [...prayedIds, id];
      setPrayedIds(next);
      try {
        localStorage.setItem("intercessao-orando", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      invalidate();
    },
    onError: () => setNotice("Não foi possível registrar agora. Tente de novo."),
  });

  const markAnswered = useMutation({
    mutationFn: () => api.markAnswered({ actor, id: answering?.id ?? 0, testimony: testimony.trim() }),
    onSuccess: () => {
      setAnswering(null);
      setTestimony("");
      setNotice("Pedido marcado como respondido. Glória a Deus!");
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  const reopen = useMutation({
    mutationFn: (id: number) => api.reopenRequest({ actor, id }),
    onSuccess: invalidate,
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteRequest({ actor, id }),
    onSuccess: () => {
      setNotice("Pedido apagado.");
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível apagar."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!generalReason.trim() && !message.trim()) {
      setFormError("Escreva o motivo geral do pedido, por exemplo: saúde da minha filha.");
      return;
    }
    create.mutate();
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (q && !`${r.name} ${r.category} ${r.generalReason} ${r.message}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [requests, filter, search]);

  return (
    <section id="pedido" className="scroll-mt-36 py-12 sm:py-16">
      <SectionHead
        icon={<HandHeart size={21} />}
        title="Pedido de Oração"
        sub="Qualquer pessoa pode pedir, sem se expor: publicamente só a categoria e o motivo geral."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <form onSubmit={submit} className="h-fit rounded-3xl bg-[var(--plum)] p-5 text-[#f6efe6] shadow-xl sm:p-6 lg:sticky lg:top-40">
          <h3 className="font-display text-2xl font-semibold">Deixe o seu pedido</h3>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-white/70">
            <Lock size={15} className="mt-0.5 shrink-0 text-[var(--gold)]" />
            Para todo mundo aparece só “Pedido de oração — categoria”, sem o seu nome e sem detalhes. Nome e detalhes completos ficam só com os intercessores.
          </p>
          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="req-name" className="mb-1.5 block text-sm font-medium text-white/75">Seu nome (opcional — só os intercessores veem)</label>
              <input id="req-name" aria-label="Seu nome" value={name} onChange={(e) => setName(e.target.value)} {...FIELDS.createRequest.name} placeholder="Pode deixar em branco, sem se expor" className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-base text-white placeholder:text-white/40 outline-none focus:border-[var(--gold)]" />
            </div>
            <div>
              <label htmlFor="req-cat" className="mb-1.5 block text-sm font-medium text-white/75">Categoria do pedido</label>
              <select id="req-cat" aria-label="Categoria do pedido" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-white/20 bg-[var(--plum-2)] px-3.5 py-2.5 text-base text-white outline-none focus:border-[var(--gold)]">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="req-general" className="mb-1.5 block text-sm font-medium text-white/75">Motivo geral, sem nomes (é só isso que aparece publicamente)</label>
              <input id="req-general" aria-label="Motivo geral do pedido, sem nomes" value={generalReason} onChange={(e) => setGeneralReason(e.target.value)} {...FIELDS.createRequest.generalReason} placeholder="Ex.: saúde da minha filha, emprego do meu marido" className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-base text-white placeholder:text-white/40 outline-none focus:border-[var(--gold)]" />
            </div>
            <div>
              <label htmlFor="req-msg" className="mb-1.5 block text-sm font-medium text-white/75">Detalhes completos (opcional — só os intercessores veem)</label>
              <textarea id="req-msg" aria-label="Detalhes completos do pedido, só para os intercessores" value={message} onChange={(e) => setMessage(e.target.value)} {...FIELDS.createRequest.message} rows={4} placeholder="Se quiser, conte os detalhes aqui. Fica reservado aos intercessores." className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-base text-white placeholder:text-white/40 outline-none focus:border-[var(--gold)]" />
            </div>
            {formError ? <p role="alert" className="text-sm font-medium text-[#f3b8bd]">{formError}</p> : null}
            <button type="submit" disabled={create.isPending} className="w-full rounded-full bg-[var(--gold)] py-3.5 font-semibold text-[#241503] disabled:opacity-60">
              {create.isPending ? "Enviando…" : "Enviar pedido de oração"}
            </button>
          </div>
        </form>

        {!canViewRequests ? (
          <div className="space-y-6">
            <div>
              <h3 className="font-display text-3xl font-semibold">Pedidos em oração</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Sem nomes e sem detalhes, para não expor quem pediu. Os intercessores
                estão orando por cada um destes pedidos.
              </p>
              {publicRequests.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    text="Nenhum pedido em oração no momento"
                    hint="Quando alguém deixar um pedido, aparece aqui só a categoria, sem nome."
                  />
                </div>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {publicRequests.map((r) => (
                    <article key={r.id} className="rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)]">
                      <p className="flex items-center gap-2 font-semibold">
                        <Flame size={17} className="flame shrink-0 text-[var(--gold)]" />
                        Pedido de oração — {r.category}
                      </p>
                      {r.generalReason ? (
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">{r.generalReason}</p>
                      ) : null}
                      <p className="mt-2 text-xs text-[var(--dim)]">
                        Em oração desde {new Date(r.createdAt).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
            <IntercessorGate
              hasIntercessorCode={hasIntercessorCode}
              intercessorNames={intercessorNames}
              initialName={intercessorName}
              enterIntercessor={enterIntercessor}
            />
          </div>
        ) : (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--dim)]">
              <Lock size={14} className="text-[var(--accent)]" />
              Lista reservada — só intercessores e administradores veem os pedidos.
            </p>
            {!isAdmin ? (
              <button type="button" onClick={exitIntercessor} className="ml-auto rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm font-semibold ring-1 ring-[var(--border)]">
                Sair{intercessorName ? ` (${intercessorName})` : ""}
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { value: "praying", label: "Em oração" },
                { value: "answered", label: "Respondidos" },
                { value: "all", label: "Todos" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={filter === opt.value}
                onClick={() => setFilter(opt.value)}
                className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === opt.value ? "bg-[var(--plum)] text-[var(--gold)]" : "bg-[var(--surface)] text-[var(--dim)] ring-1 ring-[var(--border)]"}`}
              >
                {opt.label}
              </button>
            ))}
            <label className="relative ml-auto min-w-44 flex-1 sm:flex-none">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
              <input aria-label="Buscar pedido" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar pedido…" className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--gold)]" />
            </label>
          </div>

          <div className="mt-4 space-y-3">
            {visible.length === 0 ? (
              <EmptyState
                text={filter === "answered" ? "Nenhum pedido respondido aqui ainda" : "Nenhum pedido aqui ainda"}
                hint="Quando alguém deixar um pedido pelo formulário, ele aparece aqui para os intercessores orarem — ou ajuste a busca e o filtro."
              />
            ) : (
              visible.map((r) => (
                <article key={r.id} className="rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-xs font-semibold text-[var(--accent-strong)]">{r.category}</span>
                    {r.status === "answered" ? (
                      <span className="rounded-full bg-[var(--gold)] px-3 py-1 text-xs font-bold text-[#241503]">Respondido ✓</span>
                    ) : (
                      <span className="rounded-full bg-[var(--plum)] px-3 py-1 text-xs font-semibold text-[var(--gold)]">Em oração</span>
                    )}
                    <span className="ml-auto text-xs text-[var(--dim)]">
                      {new Date(r.createdAt).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}
                    </span>
                  </div>
                  {r.generalReason ? (
                    <p className="mt-3 font-semibold leading-relaxed">Pedido de oração — {r.category}: {r.generalReason}</p>
                  ) : null}
                  {r.message ? (
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed">{r.message}</p>
                  ) : null}
                  <p className="mt-2 text-sm font-medium text-[var(--dim)]">— {r.name.trim() || "Pedido sem nome"}</p>
                  {r.status === "answered" && r.testimony ? (
                    <p className="mt-3 rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-sm leading-relaxed">
                      <strong>Testemunho:</strong> {r.testimony}
                    </p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={prayedIds.includes(r.id) || pray.isPending}
                      onClick={() => pray.mutate(r.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${prayedIds.includes(r.id) ? "bg-[var(--surface-2)] text-[var(--accent-strong)]" : "bg-[var(--accent)] text-[var(--on-accent)]"}`}
                    >
                      <HeartHandshake size={16} />
                      {prayedIds.includes(r.id) ? "Você está orando" : "Estou orando"}
                      {r.prayedCount > 0 ? <span>· {r.prayedCount}</span> : null}
                    </button>
                    {isAdmin ? (
                      <>
                        {r.status === "praying" ? (
                          <button type="button" onClick={() => { setAnswering(r); setTestimony(""); }} className="rounded-full bg-[var(--surface-2)] px-4 py-2 text-sm font-semibold">
                            Marcar respondido
                          </button>
                        ) : (
                          <button type="button" onClick={() => reopen.mutate(r.id)} className="rounded-full bg-[var(--surface-2)] px-4 py-2 text-sm font-semibold">
                            Voltar para em oração
                          </button>
                        )}
                        <span className="ml-auto">
                          <ConfirmDelete label={`Apagar pedido de ${r.name || "sem nome"}`} pending={remove.isPending} onConfirm={() => remove.mutate(r.id)} />
                        </span>
                      </>
                    ) : null}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
        )}
      </div>

      {answering ? (
        <Sheet title="Pedido respondido" onClose={() => setAnswering(null)}>
          <p className="text-sm leading-relaxed text-[var(--dim)]">“{answering.message || answering.generalReason || answering.category}”</p>
          <div className="mt-4">
            <label htmlFor="testimony" className={labelCls}>Testemunho (se quiser contar)</label>
            <textarea id="testimony" aria-label="Testemunho" value={testimony} onChange={(e) => setTestimony(e.target.value)} {...FIELDS.markAnswered.testimony} rows={3} placeholder="Como Deus respondeu…" className={inputCls} />
          </div>
          <button type="button" disabled={markAnswered.isPending} onClick={() => markAnswered.mutate()} className="mt-5 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {markAnswered.isPending ? "Salvando…" : "Confirmar: foi respondido"}
          </button>
        </Sheet>
      ) : null}
    </section>
  );
}

function IntercessorGate({
  hasIntercessorCode,
  intercessorNames,
  initialName,
  enterIntercessor,
}: {
  hasIntercessorCode: boolean;
  intercessorNames: string[];
  initialName: string;
  enterIntercessor: (name: string, code: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  return (
    <div className="h-fit rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)] sm:p-8">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--plum)] text-[var(--gold)]">
        <Lock size={24} />
      </span>
      <h3 className="font-display mt-3 text-3xl font-semibold">Área reservada dos intercessores</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--dim)]">
        Para não expor quem pediu oração, publicamente aparece só a categoria e o
        motivo geral, sem nome. Os detalhes completos ficam nesta área reservada:
        só o pessoal que está na escala e os membros do Ministério de Intercessão
        veem e oram pelos pedidos.
      </p>

      {!hasIntercessorCode ? (
        <p className="mx-auto mt-5 max-w-md rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-sm leading-relaxed">
          O administrador ainda vai criar o <strong>código dos intercessores</strong> (em
          “Administrador”, no topo) e compartilhar com o grupo. Com o código, cada
          intercessor entra aqui com o seu nome.
        </p>
      ) : (
        <form
          className="mx-auto mt-6 max-w-md space-y-3 text-left"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!name.trim()) { setError("Escolha ou escreva o seu nome."); return; }
            if (code.trim().length < 8) { setError("Digite o código dos intercessores (pelo menos 8 caracteres)."); return; }
            setVerifying(true);
            setError("");
            try {
              const check = await api.getData({ actor: `intercessor:${name.trim()}|${code.trim()}` });
              if (check.canViewRequests) {
                enterIntercessor(name.trim(), code.trim());
              } else {
                setError("Não foi possível entrar. Confira se o seu nome está entre os membros/escala e se o código está certo.");
              }
            } catch {
              setError("Não foi possível verificar agora. Tente de novo.");
            } finally {
              setVerifying(false);
            }
          }}
        >
          <p className="text-sm font-semibold">Sou intercessor(a) — entrar para orar:</p>
          <div>
            <label htmlFor="intercessor-name" className={labelCls}>Seu nome (membro do grupo ou da escala)</label>
            {intercessorNames.length > 0 ? (
              <select
                id="intercessor-name"
                aria-label="Seu nome de intercessor"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              >
                <option value="">Escolha o seu nome…</option>
                {intercessorNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            ) : (
              <input
                id="intercessor-name"
                aria-label="Seu nome de intercessor"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Escreva o seu nome"
                className={inputCls}
              />
            )}
          </div>
          <div>
            <label htmlFor="intercessor-code" className={labelCls}>Código dos intercessores</label>
            <input
              id="intercessor-code"
              aria-label="Código dos intercessores"
              type="password"
             
              autoComplete="current-password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              {...FIELDS.setIntercessorCode.code}
              placeholder="Código que o administrador compartilhou"
              className={inputCls}
            />
          </div>
          {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
          <button type="submit" disabled={verifying} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {verifying ? "Verificando…" : "Entrar e ver os pedidos"}
          </button>
        </form>
      )}
    </div>
  );
}

/* ---------------- Escalas de Intercessão + Membros ---------------- */

function ScaleSection({
  scales,
  members,
  isAdmin,
  actor,
  invalidate,
  setNotice,
  openAdmin,
}: {
  scales: Scale[];
  members: Member[];
  isAdmin: boolean;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
  openAdmin: () => void;
}) {
  const [editingScale, setEditingScale] = useState<Scale | "new" | null>(null);
  const [editingMember, setEditingMember] = useState<Member | "new" | null>(null);
  const [showPast, setShowPast] = useState(false);

  const removeScale = useMutation({
    mutationFn: (id: number) => api.deleteScale({ actor, id }),
    onSuccess: () => { setNotice("Escala apagada."); invalidate(); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível apagar."),
  });
  const removeMember = useMutation({
    mutationFn: (id: number) => api.deleteMember({ actor, id }),
    onSuccess: () => { setNotice("Membro removido do grupo."); invalidate(); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível remover."),
  });

  const upcoming = scales.filter((s) => s.date >= todayStr());
  const past = scales.filter((s) => s.date < todayStr()).reverse();

  function scaleCard(s: Scale, dimmed = false) {
    return (
      <article key={s.id} className={`rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)] ${dimmed ? "opacity-70" : ""}`}>
        <div className="flex items-start gap-4">
          <div className="shrink-0 rounded-2xl bg-[var(--plum)] px-3.5 py-2.5 text-center text-[#f6efe6]">
            <p className="font-display text-2xl font-semibold leading-none text-[var(--gold)]">
              {new Date(`${s.date}T12:00:00`).getDate()}
            </p>
            <p className="mt-0.5 text-[11px] uppercase tracking-wide text-white/70">
              {new Date(`${s.date}T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
            </p>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-2xl font-semibold leading-tight">{s.title}</h3>
              <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-strong)]">{dayLabel(s.date)}</span>
            </div>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--dim)]">
              <span className="capitalize">{fmtDate(s.date)}</span>
              {s.time ? <span className="inline-flex items-center gap-1"><Clock size={14} /> {s.time}</span> : null}
              {s.location ? <span className="inline-flex items-center gap-1"><MapPin size={14} /> {s.location}</span> : null}
            </p>
            {s.focus ? <p className="mt-2 text-sm leading-relaxed"><strong>Foco de oração:</strong> {s.focus}</p> : null}
            {s.members.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {s.members.map((m) => (
                  <span key={m} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] py-1 pl-1 pr-3 text-sm font-medium">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--plum)] text-[10px] font-bold text-[var(--gold)]">{initials(m)}</span>
                    {m}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-[var(--dim)]">Intercessores ainda não definidos.</p>
            )}
            {s.notes ? <p className="mt-2 text-sm text-[var(--dim)]">{s.notes}</p> : null}
          </div>
          {isAdmin ? (
            <div className="flex shrink-0 flex-col items-end gap-1">
              <button type="button" aria-label={`Editar escala ${s.title}`} onClick={() => setEditingScale(s)} className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface-2)]">
                <Pencil size={17} />
              </button>
              <ConfirmDelete label={`Apagar escala ${s.title}`} pending={removeScale.isPending} onConfirm={() => removeScale.mutate(s.id)} />
            </div>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <section id="escalas" className="scroll-mt-36 py-12 sm:py-16">
      <SectionHead
        icon={<Users size={21} />}
        title="Escalas de Intercessão"
        sub="Quem está escalado, em cada dia e horário."
        action={isAdmin ? <AddButton label="Nova escala" onClick={() => setEditingScale("new")} /> : undefined}
      />

      {upcoming.length === 0 ? (
        <EmptyState
          text="Nenhuma escala marcada ainda"
          hint={isAdmin ? "Toque em “Nova escala” para montar a primeira." : "Assim que o administrador montar as escalas, elas aparecem aqui."}
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{upcoming.map((s) => scaleCard(s))}</div>
      )}

      {past.length > 0 ? (
        <div className="mt-4">
          <button type="button" aria-expanded={showPast} onClick={() => setShowPast(!showPast)} className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold ring-1 ring-[var(--border)]">
            {showPast ? "Esconder escalas passadas" : `Ver escalas passadas (${past.length})`}
          </button>
          {showPast ? <div className="mt-3 grid gap-3 lg:grid-cols-2">{past.map((s) => scaleCard(s, true))}</div> : null}
        </div>
      ) : null}

      {/* Membros do grupo */}
      <div className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-3xl font-semibold">Membros do grupo</h3>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {members.length === 0
                ? "O grupo de intercessão ainda não tem membros cadastrados."
                : `${members.length} ${members.length === 1 ? "pessoa orando" : "pessoas orando"} neste ministério.`}
            </p>
          </div>
          {isAdmin ? (
            <AddButton label="Adicionar membro" onClick={() => setEditingMember("new")} />
          ) : (
            <button type="button" onClick={openAdmin} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold ring-1 ring-[var(--border)]">
              <ShieldCheck size={16} className="text-[var(--accent)]" /> Sou o administrador
            </button>
          )}
        </div>
        {!isAdmin ? (
          <p className="mt-2 text-sm text-[var(--dim)]">Só o administrador adiciona novos membros ao grupo de intercessão.</p>
        ) : null}

        {members.length > 0 ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {members.map((m) => (
              <article key={m.id} className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
                <div className="flex items-start gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--plum)] font-display text-lg font-semibold text-[var(--gold)]">
                    {initials(m.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold leading-tight">{m.name}</h4>
                    <p className="text-sm font-medium text-[var(--accent-strong)]">{m.role}</p>
                    {m.phone ? (
                      <p className="mt-1 flex items-center gap-1 text-sm text-[var(--dim)]"><Phone size={13} /> {m.phone}</p>
                    ) : null}
                    {m.birthday ? <p className="mt-0.5 text-sm text-[var(--dim)]">Aniversário: {m.birthday}</p> : null}
                    {m.notes ? <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{m.notes}</p> : null}
                  </div>
                  {isAdmin ? (
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <button type="button" aria-label={`Editar membro ${m.name}`} onClick={() => setEditingMember(m)} className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface-2)]">
                        <Pencil size={16} />
                      </button>
                      <ConfirmDelete label={`Remover membro ${m.name}`} pending={removeMember.isPending} onConfirm={() => removeMember.mutate(m.id)} />
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </div>

      {editingScale ? (
        <ScaleForm
          scale={editingScale === "new" ? null : editingScale}
          members={members}
          actor={actor}
          invalidate={invalidate}
          setNotice={setNotice}
          onClose={() => setEditingScale(null)}
        />
      ) : null}
      {editingMember ? (
        <MemberForm
          member={editingMember === "new" ? null : editingMember}
          actor={actor}
          invalidate={invalidate}
          setNotice={setNotice}
          onClose={() => setEditingMember(null)}
        />
      ) : null}
    </section>
  );
}

function ScaleForm({
  scale,
  members,
  actor,
  invalidate,
  setNotice,
  onClose,
}: {
  scale: Scale | null;
  members: Member[];
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(scale?.date ?? todayStr());
  const [time, setTime] = useState(scale?.time ?? "");
  const [title, setTitle] = useState(scale?.title ?? "");
  const [location, setLocation] = useState(scale?.location ?? "");
  const [focus, setFocus] = useState(scale?.focus ?? "");
  const [notes, setNotes] = useState(scale?.notes ?? "");
  const [selected, setSelected] = useState<string[]>(scale?.members ?? []);
  const [extraName, setExtraName] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const payload = { actor, date, time, title: title.trim(), location: location.trim(), focus: focus.trim(), members: selected, notes: notes.trim() };
      return scale ? await api.updateScale({ id: scale.id, ...payload }) : await api.createScale(payload);
    },
    onSuccess: () => {
      setNotice(scale ? "Escala atualizada." : "Escala criada. Que Deus abençoe esse turno de oração!");
      invalidate();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Dê um nome à escala, por exemplo: Vigília de sexta."); return; }
    if (!date) { setError("Escolha a data da escala."); return; }
    save.mutate();
  }

  function toggleMember(name: string) {
    setSelected((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
  }

  return (
    <Sheet title={scale ? "Editar escala" : "Nova escala de intercessão"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="scale-title" className={labelCls}>Nome da escala</label>
          <input id="scale-title" aria-label="Nome da escala" value={title} onChange={(e) => setTitle(e.target.value)} {...FIELDS.createScale.title} placeholder="Ex.: Culto de domingo, Vigília, Madrugada de oração" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="scale-date" className={labelCls}>Data</label>
            <input id="scale-date" aria-label="Data da escala" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="scale-time" className={labelCls}>Horário</label>
            <input id="scale-time" aria-label="Horário da escala" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label htmlFor="scale-location" className={labelCls}>Local</label>
          <input id="scale-location" aria-label="Local da escala" value={location} onChange={(e) => setLocation(e.target.value)} {...FIELDS.createScale.location} placeholder="Ex.: Sala de oração, templo, online" className={inputCls} />
        </div>
        <div>
          <label htmlFor="scale-focus" className={labelCls}>Foco de oração</label>
          <input id="scale-focus" aria-label="Foco de oração" value={focus} onChange={(e) => setFocus(e.target.value)} {...FIELDS.createScale.focus} placeholder="Ex.: Famílias, enfermos, campanha…" className={inputCls} />
        </div>
        <fieldset>
          <legend className={labelCls}>Intercessores escalados</legend>
          {members.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected.includes(m.name)}
                  onClick={() => toggleMember(m.name)}
                  className={`rounded-full px-3.5 py-2 text-sm font-medium ${selected.includes(m.name) ? "bg-[var(--plum)] text-[var(--gold)]" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--dim)]">Ainda não há membros cadastrados — adicione os nomes abaixo, ou cadastre os membros do grupo primeiro.</p>
          )}
          <div className="mt-2.5 flex gap-2">
            <input aria-label="Adicionar nome à escala" value={extraName} onChange={(e) => setExtraName(e.target.value)} placeholder="Outro nome…" className={inputCls} />
            <button
              type="button"
              onClick={() => {
                const n = extraName.trim();
                if (n && !selected.includes(n)) setSelected([...selected, n]);
                setExtraName("");
              }}
              className="shrink-0 rounded-xl bg-[var(--surface-2)] px-4 font-semibold"
            >
              Adicionar
            </button>
          </div>
          {selected.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {selected.map((n) => (
                <button key={n} type="button" aria-label={`Tirar ${n} da escala`} onClick={() => toggleMember(n)} className="inline-flex items-center gap-1 rounded-full bg-[var(--plum)] px-3 py-1.5 text-sm font-medium text-[var(--gold)]">
                  {n} <X size={13} />
                </button>
              ))}
            </div>
          ) : null}
        </fieldset>
        <div>
          <label htmlFor="scale-notes" className={labelCls}>Observações</label>
          <textarea id="scale-notes" aria-label="Observações da escala" value={notes} onChange={(e) => setNotes(e.target.value)} {...FIELDS.createScale.notes} rows={2} className={inputCls} />
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
        <button type="submit" disabled={save.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {save.isPending ? "Salvando…" : scale ? "Salvar alterações" : "Criar escala"}
        </button>
      </form>
    </Sheet>
  );
}

function MemberForm({
  member,
  actor,
  invalidate,
  setNotice,
  onClose,
}: {
  member: Member | null;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState(member?.role ?? "Intercessor(a)");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [birthday, setBirthday] = useState(member?.birthday ?? "");
  const [notes, setNotes] = useState(member?.notes ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const payload = { actor, name: name.trim(), role, phone: phone.trim(), birthday: birthday.trim(), notes: notes.trim() };
      return member ? await api.updateMember({ id: member.id, ...payload }) : await api.createMember(payload);
    },
    onSuccess: () => {
      setNotice(member ? "Dados do membro atualizados." : `${name.trim()} entrou para o grupo de intercessão. Bem-vindo(a)!`);
      invalidate();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError("Escreva o nome do membro."); return; }
    save.mutate();
  }

  return (
    <Sheet title={member ? "Editar membro" : "Novo membro do grupo"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="member-name" className={labelCls}>Nome do membro</label>
          <input id="member-name" aria-label="Nome do membro" value={name} onChange={(e) => setName(e.target.value)} {...FIELDS.createMember.name} placeholder="Nome completo" className={inputCls} />
        </div>
        <div>
          <label htmlFor="member-role" className={labelCls}>Função no grupo</label>
          <select id="member-role" aria-label="Função no grupo" value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
            {ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="member-phone" className={labelCls}>Telefone / WhatsApp</label>
            <input id="member-phone" aria-label="Telefone ou WhatsApp do membro" value={phone} onChange={(e) => setPhone(e.target.value)} {...FIELDS.createMember.phone} placeholder="(00) 00000-0000" className={inputCls} />
          </div>
          <div>
            <label htmlFor="member-birthday" className={labelCls}>Aniversário</label>
            <input id="member-birthday" aria-label="Aniversário do membro" value={birthday} onChange={(e) => setBirthday(e.target.value)} {...FIELDS.createMember.birthday} placeholder="Ex.: 12 de março" className={inputCls} />
          </div>
        </div>
        <div>
          <label htmlFor="member-notes" className={labelCls}>Observações</label>
          <textarea id="member-notes" aria-label="Observações do membro" value={notes} onChange={(e) => setNotes(e.target.value)} {...FIELDS.createMember.notes} rows={2} placeholder="Ex.: Ora pelas madrugadas, mora perto da igreja…" className={inputCls} />
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
        <button type="submit" disabled={save.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {save.isPending ? "Salvando…" : member ? "Salvar alterações" : "Adicionar ao grupo"}
        </button>
      </form>
    </Sheet>
  );
}

/* ---------------- Horários de Culto ---------------- */

function ServiceSection({
  serviceTimes,
  isAdmin,
  actor,
  invalidate,
  setNotice,
}: {
  serviceTimes: ServiceTime[];
  isAdmin: boolean;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const [editing, setEditing] = useState<ServiceTime | "new" | null>(null);
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteServiceTime({ actor, id }),
    onSuccess: () => { setNotice("Horário de culto apagado."); invalidate(); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível apagar."),
  });

  const sorted = [...serviceTimes].sort(
    (a, b) => WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) || a.time.localeCompare(b.time),
  );
  const todayName = WEEKDAYS[new Date().getDay()] ?? "";

  return (
    <section id="cultos" className="scroll-mt-36 py-12 sm:py-16">
      <SectionHead
        icon={<Church size={21} />}
        title="Horários de Culto"
        sub="Os cultos da semana, para ninguém se perder."
        action={isAdmin ? <AddButton label="Novo horário" onClick={() => setEditing("new")} /> : undefined}
      />
      {sorted.length === 0 ? (
        <EmptyState
          text="Horários de culto em breve"
          hint={isAdmin ? "Toque em “Novo horário” para cadastrar os cultos da semana." : "Assim que o administrador cadastrar, os horários aparecem aqui."}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((s) => (
            <article
              key={s.id}
              className={`rounded-3xl p-5 shadow-sm ring-1 ${s.weekday === todayName ? "bg-[var(--plum)] text-[#f6efe6] ring-[var(--plum)]" : "bg-[var(--surface)] ring-[var(--border)]"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm font-semibold uppercase tracking-wide ${s.weekday === todayName ? "text-[var(--gold)]" : "text-[var(--accent-strong)]"}`}>
                  {s.weekday}{s.weekday === todayName ? " · hoje" : ""}
                </p>
                {isAdmin ? (
                  <div className="flex shrink-0 items-center">
                    <button type="button" aria-label={`Editar culto ${s.title}`} onClick={() => setEditing(s)} className="rounded-full p-2 opacity-70 hover:opacity-100">
                      <Pencil size={16} />
                    </button>
                    <ConfirmDelete label={`Apagar culto ${s.title}`} pending={remove.isPending} onConfirm={() => remove.mutate(s.id)} />
                  </div>
                ) : null}
              </div>
              {s.time ? <p className="font-display mt-1 text-4xl font-semibold">{s.time}</p> : null}
              <h3 className="font-display mt-1 text-2xl font-semibold leading-tight">{s.title}</h3>
              {s.location ? (
                <p className={`mt-1.5 flex items-center gap-1 text-sm ${s.weekday === todayName ? "text-white/70" : "text-[var(--dim)]"}`}>
                  <MapPin size={14} /> {s.location}
                </p>
              ) : null}
              {s.notes ? <p className={`mt-1 text-sm ${s.weekday === todayName ? "text-white/70" : "text-[var(--dim)]"}`}>{s.notes}</p> : null}
            </article>
          ))}
        </div>
      )}
      {editing ? (
        <ServiceForm
          item={editing === "new" ? null : editing}
          actor={actor}
          invalidate={invalidate}
          setNotice={setNotice}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

function ServiceForm({
  item,
  actor,
  invalidate,
  setNotice,
  onClose,
}: {
  item: ServiceTime | null;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onClose: () => void;
}) {
  const [weekday, setWeekday] = useState(item?.weekday ?? "Domingo");
  const [time, setTime] = useState(item?.time ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [location, setLocation] = useState(item?.location ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const payload = { actor, weekday, time, title: title.trim(), location: location.trim(), notes: notes.trim() };
      return item ? await api.updateServiceTime({ id: item.id, ...payload }) : await api.createServiceTime(payload);
    },
    onSuccess: () => {
      setNotice(item ? "Horário atualizado." : "Horário de culto adicionado.");
      invalidate();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Dê um nome ao culto, por exemplo: Culto da Família."); return; }
    save.mutate();
  }

  return (
    <Sheet title={item ? "Editar horário de culto" : "Novo horário de culto"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="svc-title" className={labelCls}>Nome do culto</label>
          <input id="svc-title" aria-label="Nome do culto" value={title} onChange={(e) => setTitle(e.target.value)} {...FIELDS.createServiceTime.title} placeholder="Ex.: Culto da Família, Culto de Oração" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="svc-day" className={labelCls}>Dia da semana</label>
            <select id="svc-day" aria-label="Dia da semana do culto" value={weekday} onChange={(e) => setWeekday(e.target.value)} className={inputCls}>
              {WEEKDAYS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="svc-time" className={labelCls}>Horário</label>
            <input id="svc-time" aria-label="Horário do culto" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label htmlFor="svc-location" className={labelCls}>Local</label>
          <input id="svc-location" aria-label="Local do culto" value={location} onChange={(e) => setLocation(e.target.value)} {...FIELDS.createServiceTime.location} className={inputCls} />
        </div>
        <div>
          <label htmlFor="svc-notes" className={labelCls}>Observações</label>
          <input id="svc-notes" aria-label="Observações do culto" value={notes} onChange={(e) => setNotes(e.target.value)} {...FIELDS.createServiceTime.notes} className={inputCls} />
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
        <button type="submit" disabled={save.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {save.isPending ? "Salvando…" : item ? "Salvar alterações" : "Adicionar horário"}
        </button>
      </form>
    </Sheet>
  );
}

/* ---------------- Programação ---------------- */

function ProgramSection({
  events,
  isAdmin,
  actor,
  invalidate,
  setNotice,
}: {
  events: ChurchEvent[];
  isAdmin: boolean;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const [editing, setEditing] = useState<ChurchEvent | "new" | null>(null);
  const [showPast, setShowPast] = useState(false);
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteEvent({ actor, id }),
    onSuccess: () => { setNotice("Item da programação apagado."); invalidate(); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível apagar."),
  });

  const upcoming = events.filter((e) => e.date >= todayStr());
  const past = events.filter((e) => e.date < todayStr()).reverse();

  function eventRow(e: ChurchEvent, dimmed = false) {
    return (
      <article key={e.id} className={`flex gap-4 rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)] ${dimmed ? "opacity-70" : ""}`}>
        <div className="shrink-0 text-center">
          <p className="font-display text-3xl font-semibold leading-none text-[var(--accent-strong)]">
            {new Date(`${e.date}T12:00:00`).getDate()}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">
            {new Date(`${e.date}T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
          </p>
        </div>
        <div className="min-w-0 flex-1 border-l border-[var(--border)] pl-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-2xl font-semibold leading-tight">{e.title}</h3>
            <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-strong)]">{dayLabel(e.date)}</span>
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm capitalize text-[var(--dim)]">
            <span>{fmtDate(e.date)}</span>
            {e.time ? <span className="inline-flex items-center gap-1 normal-case"><Clock size={14} /> {e.time}</span> : null}
            {e.location ? <span className="inline-flex items-center gap-1 normal-case"><MapPin size={14} /> {e.location}</span> : null}
          </p>
          {e.description ? <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{e.description}</p> : null}
        </div>
        {isAdmin ? (
          <div className="flex shrink-0 flex-col items-end gap-1">
            <button type="button" aria-label={`Editar ${e.title}`} onClick={() => setEditing(e)} className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface-2)]">
              <Pencil size={17} />
            </button>
            <ConfirmDelete label={`Apagar ${e.title}`} pending={remove.isPending} onConfirm={() => remove.mutate(e.id)} />
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <section id="programacao" className="scroll-mt-36 py-12 sm:py-16">
      <SectionHead
        icon={<CalendarDays size={21} />}
        title="Programação"
        sub="Vigílias, campanhas de oração e próximos encontros."
        action={isAdmin ? <AddButton label="Novo item" onClick={() => setEditing("new")} /> : undefined}
      />
      {upcoming.length === 0 ? (
        <EmptyState
          text="Nada na programação por enquanto"
          hint={isAdmin ? "Toque em “Novo item” para anunciar a próxima vigília ou campanha." : "Assim que houver vigília ou campanha marcada, aparece aqui."}
        />
      ) : (
        <div className="space-y-3">{upcoming.map((e) => eventRow(e))}</div>
      )}
      {past.length > 0 ? (
        <div className="mt-4">
          <button type="button" aria-expanded={showPast} onClick={() => setShowPast(!showPast)} className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold ring-1 ring-[var(--border)]">
            {showPast ? "Esconder programação passada" : `Ver programação passada (${past.length})`}
          </button>
          {showPast ? <div className="mt-3 space-y-3">{past.map((e) => eventRow(e, true))}</div> : null}
        </div>
      ) : null}
      {editing ? (
        <EventForm
          item={editing === "new" ? null : editing}
          actor={actor}
          invalidate={invalidate}
          setNotice={setNotice}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

function EventForm({
  item,
  actor,
  invalidate,
  setNotice,
  onClose,
}: {
  item: ChurchEvent | null;
  actor: string;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(item?.date ?? todayStr());
  const [time, setTime] = useState(item?.time ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [location, setLocation] = useState(item?.location ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const payload = { actor, date, time, title: title.trim(), location: location.trim(), description: description.trim() };
      return item ? await api.updateEvent({ id: item.id, ...payload }) : await api.createEvent(payload);
    },
    onSuccess: () => {
      setNotice(item ? "Programação atualizada." : "Item adicionado à programação.");
      invalidate();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Dê um nome, por exemplo: Vigília da Virada."); return; }
    if (!date) { setError("Escolha a data."); return; }
    save.mutate();
  }

  return (
    <Sheet title={item ? "Editar programação" : "Novo item da programação"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="evt-title" className={labelCls}>Nome</label>
          <input id="evt-title" aria-label="Nome do evento" value={title} onChange={(e) => setTitle(e.target.value)} {...FIELDS.createEvent.title} placeholder="Ex.: Vigília, Campanha de 7 dias, Tarde de oração" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="evt-date" className={labelCls}>Data</label>
            <input id="evt-date" aria-label="Data do evento" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="evt-time" className={labelCls}>Horário</label>
            <input id="evt-time" aria-label="Horário do evento" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label htmlFor="evt-location" className={labelCls}>Local</label>
          <input id="evt-location" aria-label="Local do evento" value={location} onChange={(e) => setLocation(e.target.value)} {...FIELDS.createEvent.location} className={inputCls} />
        </div>
        <div>
          <label htmlFor="evt-desc" className={labelCls}>Descrição</label>
          <textarea id="evt-desc" aria-label="Descrição do evento" value={description} onChange={(e) => setDescription(e.target.value)} {...FIELDS.createEvent.description} rows={3} className={inputCls} />
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
        <button type="submit" disabled={save.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {save.isPending ? "Salvando…" : item ? "Salvar alterações" : "Adicionar à programação"}
        </button>
      </form>
    </Sheet>
  );
}

/* ---------------- Administrador ---------------- */

function AdminSheet({
  admins,
  hasIntercessorCode,
  isAdmin,
  adminName,
  actor,
  invalidate,
  enterAdmin,
  exitAdmin,
  onClose,
}: {
  admins: Data["admins"];
  hasIntercessorCode: boolean;
  isAdmin: boolean;
  adminName: string;
  actor: string;
  invalidate: () => void;
  enterAdmin: (name: string, pin: string) => void;
  exitAdmin: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [selectedAdmin, setSelectedAdmin] = useState("");
  const [newAdmin, setNewAdmin] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const claim = useMutation({
    mutationFn: () => api.claimAdmin({ name: name.trim(), pin: pin.trim(), setupCode: setupCode.trim() }),
    onSuccess: () => {
      invalidate();
      enterAdmin(name.trim(), pin.trim());
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível configurar."),
  });

  const add = useMutation({
    mutationFn: () => api.addAdmin({ actor, name: newAdmin.trim(), isLeader: false }),
    onSuccess: () => {
      setNewAdmin("");
      invalidate();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível adicionar."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.removeAdmin({ actor, id }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível remover."),
  });

  const [intercessorCode, setIntercessorCode] = useState("");
  const [codeSaved, setCodeSaved] = useState(false);
  const saveCode = useMutation({
    mutationFn: () => api.setIntercessorCode({ actor, code: intercessorCode.trim() }),
    onSuccess: () => {
      setIntercessorCode("");
      setCodeSaved(true);
      setError("");
      invalidate();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível salvar o código."),
  });

  return (
    <Sheet title="Administrador" onClose={onClose}>
      <p className="text-sm leading-relaxed text-[var(--dim)]">
        Só o administrador, com o PIN dele, adiciona membros ao grupo de intercessão e monta as escalas,
        os horários de culto e a programação. Todo mundo pode fazer pedido de oração, mas os detalhes
        dos pedidos só aparecem para administradores e intercessores.
      </p>

      {admins.length === 0 ? (
        <form
          className="mt-5 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) { setError("Escreva o seu nome para ser o administrador."); return; }
            if (pin.trim().length < 8) { setError("Crie um PIN de pelo menos 8 caracteres — pode ser uma frase curta — e guarde bem."); return; }
            if (setupCode.trim().length < 8) { setError("Digite o código de configuração criado na Vercel (ADMIN_SETUP_CODE)."); return; }
            claim.mutate();
          }}
        >
          <p className="font-medium">Ainda não há administrador configurado.</p>
          <div>
            <label htmlFor="admin-name" className={labelCls}>Seu nome</label>
            <input id="admin-name" aria-label="Nome do administrador" value={name} onChange={(e) => setName(e.target.value)} {...FIELDS.claimAdmin.name} placeholder="Ex.: João Carlos" className={inputCls} />
          </div>
          <div>
            <label htmlFor="admin-pin" className={labelCls}>Crie um PIN de pelo menos 8 caracteres (só o administrador sabe)</label>
            <input id="admin-pin" {...FIELDS.claimAdmin.pin} aria-label="PIN do administrador" type="password" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Ex.: uma frase curta só sua" className={inputCls} />
          </div>
          <div>
            <label htmlFor="admin-setup-code" className={labelCls}>Código de configuração (o que você criou na Vercel)</label>
            <input id="admin-setup-code" aria-label="Código de configuração criado na Vercel" type="password" autoComplete="off" maxLength={128} value={setupCode} onChange={(e) => setSetupCode(e.target.value)} placeholder="Só quem configurou o site na Vercel sabe" className={inputCls} />
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">Esse código impede que outra pessoa vire administrador antes de você. Ele é o valor de ADMIN_SETUP_CODE nas variáveis de ambiente da Vercel.</p>
          </div>
          {error ? <p role="alert" className="text-sm font-medium text-[var(--rose)]">{error}</p> : null}
          <button type="submit" disabled={claim.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {claim.isPending ? "Configurando…" : "Ser o administrador"}
          </button>
        </form>
      ) : (
        <div className="mt-5">
          <p className="text-sm font-semibold text-[var(--dim)]">Administradores — toque no seu nome e digite o PIN:</p>
          <div className="mt-2.5 space-y-2">
            {admins.map((a) => {
              const active = isAdmin && a.name.trim().toLowerCase() === adminName.trim().toLowerCase();
              return (
                <div key={a.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setSelectedAdmin(a.name); setError(""); }}
                    className={`flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 text-left font-medium ring-1 ${active ? "bg-[var(--plum)] text-[var(--gold)] ring-[var(--plum)]" : "bg-[var(--surface-2)] ring-[var(--border)]"}`}
                  >
                    <span className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${active ? "bg-white/15 text-[var(--gold)]" : "bg-[var(--plum)] text-[var(--gold)]"}`}>
                      {initials(a.name)}
                    </span>
                    <span>
                      {a.name}
                      {a.isLeader ? <span className="block text-xs font-normal opacity-75">Líder do ministério</span> : null}
                    </span>
                    {active ? <span className="ml-auto text-sm">Você está dentro ✓</span> : null}
                  </button>
                  {isAdmin && !active ? (
                    <ConfirmDelete label={`Remover administrador ${a.name}`} pending={remove.isPending} onConfirm={() => remove.mutate(a.id)} />
                  ) : null}
                </div>
              );
            })}
          </div>

          {!isAdmin && selectedAdmin ? (
            <form
              className="mt-5 space-y-3"
              onSubmit={async (event) => {
                event.preventDefault();
                if (pin.trim().length < 8) { setError("Digite o PIN do administrador."); return; }
                setVerifying(true);
                try {
                  const check = await api.getData({ actor: `${selectedAdmin}|${pin.trim()}` });
                  if (check.isAdmin) {
                    enterAdmin(selectedAdmin, pin.trim());
                  } else {
                    setError("PIN incorreto. Confira e tente de novo.");
                  }
                } catch {
                  setError("Não foi possível verificar agora. Tente de novo.");
                } finally {
                  setVerifying(false);
                }
              }}
            >
              <div>
                <label htmlFor="admin-enter-pin" className={labelCls}>PIN de {selectedAdmin}</label>
                <input id="admin-enter-pin" {...FIELDS.claimAdmin.pin} aria-label="PIN para entrar como administrador" type="password" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Digite o PIN" className={inputCls} />
              </div>
              <button type="submit" disabled={verifying} className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {verifying ? "Verificando…" : "Entrar como administrador"}
              </button>
            </form>
          ) : null}

          {isAdmin ? (
            <>
              <form
                className="mt-5 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!newAdmin.trim()) { setError("Escreva o nome do novo administrador."); return; }
                  add.mutate();
                }}
              >
                <input aria-label="Nome do novo administrador" value={newAdmin} onChange={(e) => setNewAdmin(e.target.value)} {...FIELDS.addAdmin.name} placeholder="Adicionar outro administrador…" className={inputCls} />
                <button type="submit" disabled={add.isPending} className="shrink-0 rounded-xl bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                  Adicionar
                </button>
              </form>
              <div className="mt-6 rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="font-semibold">Código dos intercessores (pelo menos 8 caracteres)</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                  {hasIntercessorCode
                    ? "Já existe um código criado. Compartilhe só com os membros do grupo e o pessoal da escala: com o nome e esse código, eles entram na área reservada, veem os pedidos completos e oram. Trocar o código cancela o antigo."
                    : "Crie um código e compartilhe só com os membros do grupo e o pessoal da escala. Com o nome e esse código, eles entram na área reservada, veem os pedidos completos e oram por eles."}
                </p>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (intercessorCode.trim().length < 8) { setError("Crie um código de pelo menos 8 caracteres — pode ser uma frase curta do grupo."); return; }
                    saveCode.mutate();
                  }}
                >
                  <input
                    aria-label="Novo código dos intercessores"
                    type="password"
                   
                    autoComplete="new-password"
                    value={intercessorCode}
                    onChange={(e) => { setIntercessorCode(e.target.value); setCodeSaved(false); }}
                    {...FIELDS.setIntercessorCode.code}
                    placeholder="Ex.: frase curta do grupo"
                    className={inputCls}
                  />
                  <button type="submit" disabled={saveCode.isPending} className="shrink-0 rounded-xl bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                    {saveCode.isPending ? "Salvando…" : hasIntercessorCode ? "Trocar código" : "Criar código"}
                  </button>
                </form>
                {codeSaved ? (
                  <p role="status" className="mt-2 text-sm font-medium text-[var(--accent-strong)]">
                    Código salvo ✓ Agora compartilhe com os intercessores (sem publicar no site).
                  </p>
                ) : null}
              </div>
              <button type="button" onClick={exitAdmin} className="mt-4 w-full rounded-full bg-[var(--surface-2)] py-3 font-semibold">
                Sair do modo administrador
              </button>
            </>
          ) : null}
          {error ? <p role="alert" className="mt-3 text-sm font-medium text-[var(--rose)]">{error}</p> : null}
        </div>
      )}
    </Sheet>
  );
}
