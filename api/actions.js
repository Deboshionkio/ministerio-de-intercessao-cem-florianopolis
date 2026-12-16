// API do Ministério de Intercessão — CEM Florianópolis (função serverless da Vercel).
//
// Dados ficam no banco Neon/Postgres conectado ao projeto na Vercel
// (variável DATABASE_URL, criada automaticamente em Storage).
// Nenhum segredo fica neste arquivo: o repositório é público.
//
// Privacidade dos pedidos de oração:
// - Qualquer pessoa pode enviar um pedido.
// - Publicamente só aparecem categoria e motivo geral, sem nome nem detalhes.
// - Nome e detalhes completos só são entregues a administradores
//   (nome + PIN) e a intercessores (nome cadastrado no grupo ou na escala
//   + código dos intercessores). "Estou orando" também é só para eles.
// - A criação do primeiro administrador exige o código de configuração
//   ADMIN_SETUP_CODE (variável de ambiente da Vercel), para ninguém tomar
//   o site antes de quem o configurou.

import { neon } from "@neondatabase/serverless";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let sqlClient = null;
let schemaReady = null;

function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  if (!url) {
    throw new HttpError(
      500,
      "O banco de dados ainda não foi conectado na Vercel. No painel do projeto, abra Storage, crie um banco Neon (Postgres) gratuito, conecte ao projeto e faça um novo deploy.",
    );
  }
  if (!sqlClient) sqlClient = neon(url);
  return sqlClient;
}

async function ensureSchema(sql) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS prayer_requests (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'Outro',
          general_reason TEXT NOT NULL DEFAULT '',
          message TEXT NOT NULL DEFAULT '',
          visibility TEXT NOT NULL DEFAULT 'intercessors',
          status TEXT NOT NULL DEFAULT 'praying',
          prayed_count INTEGER NOT NULL DEFAULT 0,
          testimony TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS scales (
          id SERIAL PRIMARY KEY,
          date TEXT NOT NULL,
          time TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          location TEXT NOT NULL DEFAULT '',
          focus TEXT NOT NULL DEFAULT '',
          members JSONB NOT NULL DEFAULT '[]'::jsonb,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS service_times (
          id SERIAL PRIMARY KEY,
          weekday TEXT NOT NULL,
          time TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          location TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS events (
          id SERIAL PRIMARY KEY,
          date TEXT NOT NULL,
          time TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          location TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS members (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Intercessor(a)',
          phone TEXT NOT NULL DEFAULT '',
          birthday TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS admins (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          is_leader BOOLEAN NOT NULL DEFAULT false,
          pin_hash TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY,
          intercessor_code_hash TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS auth_attempts (
          key TEXT PRIMARY KEY,
          failures INTEGER NOT NULL DEFAULT 0,
          locked_until BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

/* ---------------- validação ---------------- */

function text(value, max, { min = 0, message = "Confira o que foi escrito e tente de novo." } = {}) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (clean.length < min || clean.length > max) throw new HttpError(400, message);
  return clean;
}

function actorOf(args) {
  return typeof args.actor === "string" ? args.actor.slice(0, 160) : "";
}

function idOf(args) {
  const id = Number(args.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Registro não encontrado.");
  return id;
}

function dateOf(value) {
  const clean = text(value, 10, { min: 10, message: "Escolha a data." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) throw new HttpError(400, "Escolha a data.");
  return clean;
}

function membersOf(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => typeof m === "string" && m.trim())
    .slice(0, 40)
    .map((m) => m.trim().slice(0, 80));
}

/* ---------------- senhas (PIN e código) ---------------- */

function hashSecret(secret) {
  const salt = randomBytes(16);
  const hash = scryptSync(secret, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function verifySecret(secret, stored) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    const actual = scryptSync(secret, salt, expected.length, {
      N: Number(parts[1]),
      r: Number(parts[2]),
      p: Number(parts[3]),
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function sameText(a, b) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/* ---------------- trava contra tentativas repetidas ---------------- */

const MAX_AUTH_FAILURES = 10;
const AUTH_LOCK_MS = 15 * 60 * 1000;

async function authLocked(sql, key) {
  const rows = await sql`SELECT locked_until FROM auth_attempts WHERE key = ${key}`;
  return rows.length > 0 && Number(rows[0].locked_until) > Date.now();
}

async function recordAuthFailure(sql, key) {
  const rows = await sql`SELECT failures, locked_until FROM auth_attempts WHERE key = ${key}`;
  const failures = (rows[0] ? Number(rows[0].failures) : 0) + 1;
  const locked = failures >= MAX_AUTH_FAILURES;
  const lockedUntil = locked ? Date.now() + AUTH_LOCK_MS : rows[0] ? Number(rows[0].locked_until) : 0;
  const nextFailures = locked ? 0 : failures;
  await sql`
    INSERT INTO auth_attempts (key, failures, locked_until, updated_at)
    VALUES (${key}, ${nextFailures}, ${lockedUntil}, now())
    ON CONFLICT (key) DO UPDATE
      SET failures = EXCLUDED.failures,
          locked_until = EXCLUDED.locked_until,
          updated_at = now()`;
}

async function clearAuthFailures(sql, key) {
  await sql`DELETE FROM auth_attempts WHERE key = ${key}`;
}

/* ---------------- quem está acessando ---------------- */

// Administrador chega como "nome|pin".
async function isAdminActor(sql, actorValue) {
  if (!actorValue || actorValue.startsWith("intercessor:")) return false;
  const sep = actorValue.lastIndexOf("|");
  if (sep < 0) return false;
  const name = actorValue.slice(0, sep).trim().toLowerCase();
  const pin = actorValue.slice(sep + 1);
  if (!name || !pin) return false;
  const admins = await sql`SELECT name, pin_hash FROM admins`;
  if (!admins.some((a) => a.name.trim().toLowerCase() === name)) return false;
  const key = `admin:${name}`;
  if (await authLocked(sql, key)) return false;
  const ok = admins.some((a) => a.pin_hash !== "" && verifySecret(`admin-pin:${pin}`, a.pin_hash));
  if (ok) await clearAuthFailures(sql, key);
  else await recordAuthFailure(sql, key);
  return ok;
}

// Intercessor chega como "intercessor:nome|codigo": o nome precisa estar
// entre os membros do grupo ou em alguma escala.
async function isIntercessorActor(sql, actorValue) {
  if (!actorValue.startsWith("intercessor:")) return false;
  const rest = actorValue.slice("intercessor:".length);
  const sep = rest.lastIndexOf("|");
  if (sep < 0) return false;
  const name = rest.slice(0, sep).trim().toLowerCase();
  const code = rest.slice(sep + 1);
  if (!name || !code) return false;
  const settings = await sql`SELECT intercessor_code_hash FROM settings WHERE id = 1`;
  if (settings.length === 0 || settings[0].intercessor_code_hash === "") return false;
  const key = `intercessor:${name}`;
  if (await authLocked(sql, key)) return false;
  const members = await sql`SELECT name FROM members`;
  const scales = await sql`SELECT members FROM scales`;
  const recognized =
    members.some((m) => m.name.trim().toLowerCase() === name) ||
    scales.some(
      (sc) =>
        Array.isArray(sc.members) &&
        sc.members.some((m) => typeof m === "string" && m.trim().toLowerCase() === name),
    );
  const ok = recognized && verifySecret(`intercessor-code:${code}`, settings[0].intercessor_code_hash);
  if (ok) await clearAuthFailures(sql, key);
  else await recordAuthFailure(sql, key);
  return ok;
}

async function requireAdmin(sql, actorValue) {
  const admins = await sql`SELECT id FROM admins LIMIT 1`;
  if (admins.length === 0) {
    throw new HttpError(403, "Configure primeiro o administrador (nome, PIN e código de configuração) para fazer isso.");
  }
  if (!(await isAdminActor(sql, actorValue))) {
    throw new HttpError(403, "Só o administrador pode fazer isso. Entre como administrador, com o PIN, para continuar.");
  }
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

/* ---------------- ações ---------------- */

const actions = {
  async getData(sql, args) {
    const actor = actorOf(args);
    const requests = await sql`SELECT * FROM prayer_requests ORDER BY id DESC`;
    const scales = await sql`SELECT * FROM scales ORDER BY date ASC, time ASC`;
    const serviceTimes = await sql`SELECT * FROM service_times ORDER BY id ASC`;
    const members = await sql`SELECT * FROM members ORDER BY name ASC`;
    const admins = await sql`SELECT id, name, is_leader FROM admins ORDER BY id ASC`;
    const events = await sql`SELECT * FROM events ORDER BY date ASC, time ASC`;
    const settings = await sql`SELECT intercessor_code_hash FROM settings WHERE id = 1`;
    const isAdmin = await isAdminActor(sql, actor);
    const canView = isAdmin || (await isIntercessorActor(sql, actor));
    return {
      isAdmin,
      canViewRequests: canView,
      hasIntercessorCode: settings.length > 0 && settings[0].intercessor_code_hash !== "",
      prayingCount: requests.filter((r) => r.status === "praying").length,
      totalPrayed: requests.reduce((sum, r) => sum + Number(r.prayed_count || 0), 0),
      publicRequests: requests
        .filter((r) => r.status === "praying")
        .map((r) => ({
          id: r.id,
          category: r.category,
          generalReason: r.general_reason,
          createdAt: iso(r.created_at),
        })),
      requests: canView
        ? requests.map((r) => ({
            id: r.id,
            name: r.name,
            category: r.category,
            generalReason: r.general_reason,
            message: r.message,
            visibility: r.visibility === "public" ? "public" : "intercessors",
            status: r.status === "answered" ? "answered" : "praying",
            prayedCount: Number(r.prayed_count || 0),
            testimony: r.testimony,
            createdAt: iso(r.created_at),
          }))
        : [],
      scales: scales.map((s) => ({
        id: s.id,
        date: s.date,
        time: s.time,
        title: s.title,
        location: s.location,
        focus: s.focus,
        members: Array.isArray(s.members) ? s.members : [],
        notes: s.notes,
      })),
      serviceTimes: serviceTimes.map((s) => ({
        id: s.id,
        weekday: s.weekday,
        time: s.time,
        title: s.title,
        location: s.location,
        notes: s.notes,
      })),
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        phone: isAdmin ? m.phone : "",
        birthday: isAdmin ? m.birthday : "",
        notes: isAdmin ? m.notes : "",
      })),
      admins: admins.map((a) => ({ id: a.id, name: a.name, isLeader: a.is_leader === true })),
      events: events.map((e) => ({
        id: e.id,
        date: e.date,
        time: e.time,
        title: e.title,
        location: e.location,
        description: e.description,
      })),
    };
  },

  async createRequest(sql, args) {
    const name = text(args.name, 80);
    const category = text(args.category, 40, { min: 1, message: "Escolha a área do pedido." });
    const generalReason = text(args.generalReason, 120);
    const message = text(args.message, 1000);
    if (!generalReason && !message) {
      throw new HttpError(400, "Escreva o motivo geral do pedido, por exemplo: saúde da minha filha.");
    }
    const rows = await sql`
      INSERT INTO prayer_requests (name, category, general_reason, message, visibility)
      VALUES (${name}, ${category}, ${generalReason}, ${message}, 'intercessors')
      RETURNING id`;
    return { id: rows[0].id };
  },

  async prayFor(sql, args) {
    const actor = actorOf(args);
    const canView = (await isAdminActor(sql, actor)) || (await isIntercessorActor(sql, actor));
    if (!canView) {
      throw new HttpError(
        403,
        "Só os intercessores e administradores podem orar pelos pedidos. Entre como intercessor(a) para continuar.",
      );
    }
    const rows = await sql`
      UPDATE prayer_requests SET prayed_count = prayed_count + 1
      WHERE id = ${idOf(args)} RETURNING prayed_count`;
    if (rows.length === 0) throw new HttpError(404, "Pedido não encontrado.");
    return { prayedCount: Number(rows[0].prayed_count) };
  },

  async markAnswered(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const testimony = text(args.testimony, 1000);
    const rows = await sql`
      UPDATE prayer_requests SET status = 'answered', testimony = ${testimony}
      WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Pedido não encontrado.");
    return { ok: true };
  },

  async reopenRequest(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      UPDATE prayer_requests SET status = 'praying' WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Pedido não encontrado.");
    return { ok: true };
  },

  async deleteRequest(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM prayer_requests WHERE id = ${idOf(args)}`;
    return { ok: true };
  },

  async createScale(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      INSERT INTO scales (date, time, title, location, focus, members, notes)
      VALUES (${dateOf(args.date)}, ${text(args.time, 10)},
              ${text(args.title, 120, { min: 1, message: "Dê um nome à escala." })},
              ${text(args.location, 120)}, ${text(args.focus, 200)},
              ${JSON.stringify(membersOf(args.members))}::jsonb, ${text(args.notes, 500)})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async updateScale(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      UPDATE scales SET date = ${dateOf(args.date)}, time = ${text(args.time, 10)},
        title = ${text(args.title, 120, { min: 1, message: "Dê um nome à escala." })},
        location = ${text(args.location, 120)}, focus = ${text(args.focus, 200)},
        members = ${JSON.stringify(membersOf(args.members))}::jsonb,
        notes = ${text(args.notes, 500)}
      WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Escala não encontrada.");
    return { ok: true };
  },

  async deleteScale(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM scales WHERE id = ${idOf(args)}`;
    return { ok: true };
  },

  async createServiceTime(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      INSERT INTO service_times (weekday, time, title, location, notes)
      VALUES (${text(args.weekday, 30, { min: 1, message: "Escolha o dia da semana." })},
              ${text(args.time, 10)},
              ${text(args.title, 120, { min: 1, message: "Dê um nome ao culto." })},
              ${text(args.location, 120)}, ${text(args.notes, 300)})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async updateServiceTime(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      UPDATE service_times SET
        weekday = ${text(args.weekday, 30, { min: 1, message: "Escolha o dia da semana." })},
        time = ${text(args.time, 10)},
        title = ${text(args.title, 120, { min: 1, message: "Dê um nome ao culto." })},
        location = ${text(args.location, 120)}, notes = ${text(args.notes, 300)}
      WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Horário não encontrado.");
    return { ok: true };
  },

  async deleteServiceTime(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM service_times WHERE id = ${idOf(args)}`;
    return { ok: true };
  },

  async createEvent(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      INSERT INTO events (date, time, title, location, description)
      VALUES (${dateOf(args.date)}, ${text(args.time, 10)},
              ${text(args.title, 120, { min: 1, message: "Dê um nome ao evento." })},
              ${text(args.location, 120)}, ${text(args.description, 600)})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async updateEvent(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      UPDATE events SET date = ${dateOf(args.date)}, time = ${text(args.time, 10)},
        title = ${text(args.title, 120, { min: 1, message: "Dê um nome ao evento." })},
        location = ${text(args.location, 120)}, description = ${text(args.description, 600)}
      WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Evento não encontrado.");
    return { ok: true };
  },

  async deleteEvent(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM events WHERE id = ${idOf(args)}`;
    return { ok: true };
  },

  async claimAdmin(sql, args) {
    const existing = await sql`SELECT id FROM admins LIMIT 1`;
    if (existing.length > 0) throw new HttpError(409, "Já existe administrador configurado.");
    const setupCode = process.env.ADMIN_SETUP_CODE || "";
    if (setupCode.length < 8) {
      throw new HttpError(
        500,
        "Falta criar a variável ADMIN_SETUP_CODE na Vercel (Settings > Environment Variables), com pelo menos 8 caracteres, e fazer um novo deploy. Ela protege a criação do primeiro administrador.",
      );
    }
    const provided = text(args.setupCode, 128, {
      min: 8,
      message: "Digite o código de configuração criado na Vercel (ADMIN_SETUP_CODE).",
    });
    const key = "setup:claim-admin";
    if (await authLocked(sql, key)) {
      throw new HttpError(429, "Muitas tentativas. Aguarde 15 minutos e tente de novo.");
    }
    if (!sameText(provided, setupCode)) {
      await recordAuthFailure(sql, key);
      throw new HttpError(403, "Código de configuração incorreto. Confira o valor de ADMIN_SETUP_CODE na Vercel.");
    }
    await clearAuthFailures(sql, key);
    const name = text(args.name, 80, { min: 1, message: "Escreva o seu nome." });
    const pin = text(args.pin, 64, {
      min: 8,
      message: "Crie um PIN de pelo menos 8 caracteres (pode ser uma frase curta).",
    });
    const rows = await sql`
      INSERT INTO admins (name, is_leader, pin_hash)
      VALUES (${name}, true, ${hashSecret(`admin-pin:${pin}`)})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async addAdmin(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const name = text(args.name, 80, { min: 1, message: "Escreva o nome do novo administrador." });
    const rows = await sql`
      INSERT INTO admins (name, is_leader) VALUES (${name}, ${args.isLeader === true})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async removeAdmin(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM admins WHERE id = ${idOf(args)}`;
    return { ok: true };
  },

  async setIntercessorCode(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const code = text(args.code, 64, {
      min: 8,
      message: "Crie um código de pelo menos 8 caracteres (pode ser uma frase curta do grupo).",
    });
    await sql`
      INSERT INTO settings (id, intercessor_code_hash, updated_at)
      VALUES (1, ${hashSecret(`intercessor-code:${code}`)}, now())
      ON CONFLICT (id) DO UPDATE
        SET intercessor_code_hash = EXCLUDED.intercessor_code_hash, updated_at = now()`;
    return { ok: true };
  },

  async createMember(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      INSERT INTO members (name, role, phone, birthday, notes)
      VALUES (${text(args.name, 80, { min: 1, message: "Escreva o nome do membro." })},
              ${text(args.role, 60) || "Intercessor(a)"},
              ${text(args.phone, 30)}, ${text(args.birthday, 20)}, ${text(args.notes, 300)})
      RETURNING id`;
    return { id: rows[0].id };
  },

  async updateMember(sql, args) {
    await requireAdmin(sql, actorOf(args));
    const rows = await sql`
      UPDATE members SET
        name = ${text(args.name, 80, { min: 1, message: "Escreva o nome do membro." })},
        role = ${text(args.role, 60) || "Intercessor(a)"},
        phone = ${text(args.phone, 30)}, birthday = ${text(args.birthday, 20)},
        notes = ${text(args.notes, 300)}
      WHERE id = ${idOf(args)} RETURNING id`;
    if (rows.length === 0) throw new HttpError(404, "Membro não encontrado.");
    return { ok: true };
  },

  async deleteMember(sql, args) {
    await requireAdmin(sql, actorOf(args));
    await sql`DELETE FROM members WHERE id = ${idOf(args)}`;
    return { ok: true };
  },
};

/* ---------------- entrada da função ---------------- */

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      site: "ministerio-de-intercessao-cem-florianopolis",
      databaseConfigured: Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL),
      setupCodeConfigured: (process.env.ADMIN_SETUP_CODE || "").length >= 8,
    });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const action = body && typeof body.action === "string" ? body.action : "";
  const args = body && body.args && typeof body.args === "object" ? body.args : {};
  const run = actions[action];
  if (!run) return res.status(400).json({ error: "Ação não reconhecida." });
  try {
    const sql = getSql();
    await ensureSchema(sql);
    const result = await run(sql, args);
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error(`[api] ${action} falhou:`, error instanceof Error ? error.message : error);
    return res.status(500).json({ error: "Não foi possível completar agora. Tente de novo em instantes." });
  }
}
