// Execução automatizada dos casos de teste do MedAgenda pela API (caixa-preta).
// Uso (na raiz do repositório, com o MedAgenda no ar):
//   node testes/casos/executar_casos_teste.mjs --compose <pasta do docker-compose.yml>
// Roda o seed, executa os casos e grava testes/casos/evidencias_casos_teste.json.
// Nenhum arquivo da aplicação é alterado. Datas e horas são calculadas na hora da execução.
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const API = process.env.API_URL || "http://localhost:3000/api";
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const COMPOSE = arg("--compose") || process.cwd();
const PROJETO = arg("--projeto") || "medagenda";
const PYTHON = process.env.PYTHON || "python";
const SO_CASOS = (arg("--casos") || "").split(",").filter(Boolean);
const PASTA_PDF = join(AQUI, "evidencias", "pdfs");
mkdirSync(PASTA_PDF, { recursive: true });

const MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA;
const SENHAS = { admin: "Admin@2026", medico: "Medico@2026", secretaria: "Secretaria@2026", paciente: "Paciente@2026" };
const EMAIL = {
  admin: "admin@medagenda.dev", helena: "helena.costa@medagenda.dev", ricardo: "ricardo.alves@medagenda.dev",
  marina: "marina.duarte@medagenda.dev", joana: "joana.lima@medagenda.dev", pedro: "pedro.santos@medagenda.dev",
  ana: "ana.souza@email.dev", carlos: "carlos.lima@email.dev", fernanda: "fernanda.rocha@email.dev",
};

const agoraISO = () => new Date().toISOString();
const horaBR = d => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const curto = (v, n = 400) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };

// ---------------------------------------------------------------- infraestrutura
function docker(args, opts = {}) {
  return execFileSync("docker", ["compose", "-p", PROJETO, ...args], { cwd: COMPOSE, encoding: "utf8", ...opts });
}
function seed() { return docker(["exec", "-T", "api", "npm", "run", "seed"]).trim().split("\n").pop(); }

let caso = null;
async function chamar(metodo, rota, { token, corpo, cru, perfil, binario } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (corpo !== undefined || cru !== undefined) headers["content-type"] = "application/json";
  const ini = Date.now();
  const r = await fetch(API + rota, { method: metodo, headers, body: cru !== undefined ? cru : corpo !== undefined ? JSON.stringify(corpo) : undefined });
  const tipo = r.headers.get("content-type") || "";
  let corpoResp, bytes = null;
  if (tipo.includes("application/pdf") || binario) {
    bytes = Buffer.from(await r.arrayBuffer());
    corpoResp = `<PDF ${bytes.length} bytes, início ${JSON.stringify(bytes.subarray(0, 5).toString("latin1"))}>`;
  } else if (r.status === 204) corpoResp = "";
  else { const t = await r.text(); try { corpoResp = JSON.parse(t); } catch { corpoResp = t; } }
  const reg = {
    hora: horaBR(ini), metodo, rota, perfil: perfil || (token ? "autenticado" : "sem token"),
    entrada: cru !== undefined ? cru : corpo, status: r.status, tempo_ms: Date.now() - ini, resposta: curto(corpoResp, 600),
  };
  if (caso) caso.chamadas.push(reg);
  return { status: r.status, body: corpoResp, tipo, bytes };
}

const tokens = {};
const ids = {};
async function login(chave, email = EMAIL[chave], senha) {
  if (tokens[chave]) return tokens[chave];
  const pad = chave === "admin" ? SENHAS.admin : ["helena", "ricardo", "marina"].includes(chave) ? SENHAS.medico
    : ["joana", "pedro"].includes(chave) ? SENHAS.secretaria : SENHAS.paciente;
  const salvo = caso; caso = null;
  const r = await chamar("POST", "/auth/login", { corpo: { email, senha: senha || pad } });
  caso = salvo;
  if (r.status !== 200) throw new Error(`login ${chave}: ${r.status}`);
  tokens[chave] = r.body.token; ids[chave] = r.body.usuario._id;
  return tokens[chave];
}
const T = {
  get admin() { return { token: tokens.admin, perfil: "ADMIN (admin@medagenda.dev)" }; },
  get sec() { return { token: tokens.joana, perfil: "SECRETARIA (joana.lima)" }; },
  get helena() { return { token: tokens.helena, perfil: "MEDICO (helena.costa)" }; },
  get ricardo() { return { token: tokens.ricardo, perfil: "MEDICO (ricardo.alves)" }; },
  get marina() { return { token: tokens.marina, perfil: "MEDICO (marina.duarte)" }; },
  get ana() { return { token: tokens.ana, perfil: "PACIENTE (ana.souza)" }; },
};

// ---------------------------------------------------------------- datas
const hoje0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const em = (dia, hhmm) => { const [h, m] = hhmm.split(":").map(Number); const d = new Date(dia); d.setHours(h, m, 0, 0); return d; };
const iso = d => d.toISOString();
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dataBR = d => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const dhBR = d => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const DIAS = { helena: [1, 2, 3, 4, 5], ricardo: [2, 4], marina: [1, 3, 5] };
// Reserva dias distintos para cada caso (a partir de 14 dias à frente, onde o seed não agenda nada)
const usados = { helena: new Set(), ricardo: new Set(), marina: new Set() };
function diaLivre(medico, aPartir = Number(arg("--dia") || 14)) {
  for (let k = aPartir; k < 400; k++) {
    const d = new Date(hoje0().getTime() + k * DIA);
    if (DIAS[medico].includes(d.getDay()) && !usados[medico].has(ymd(d))) { usados[medico].add(ymd(d)); return d; }
  }
  throw new Error("sem dia livre");
}
function proximoDia(medico, aPartirDe = 1) {
  for (let k = aPartirDe; k < 30; k++) {
    const d = new Date(hoje0().getTime() + k * DIA);
    if (DIAS[medico].includes(d.getDay())) return d;
  }
}
function cpf() {
  const d = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = n => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(9)); d.push(dv(10));
  const s = d.join("");
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}
const sufixo = () => Date.now().toString(36) + Math.floor(Math.random() * 1e4);

// ---------------------------------------------------------------- dados auxiliares (registrados no caso)
async function novaFicha(nome = "Paciente Teste " + sufixo()) {
  const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome, cpf: cpf(), dataNascimento: "1990-05-10", telefone: "(83) 99999-0000" } });
  if (r.status !== 201) throw new Error("ficha auxiliar: " + r.status);
  return r.body;
}
async function novaContaPaciente(ficha) {
  const email = `pac.${sufixo()}@email.dev`;
  const r = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: ficha.nome, email, senha: SENHAS.paciente, perfil: "PACIENTE", pacienteId: ficha._id } });
  if (r.status !== 201) throw new Error("conta auxiliar: " + r.status);
  const salvo = caso; caso = null;
  const l = await chamar("POST", "/auth/login", { corpo: { email, senha: SENHAS.paciente } });
  caso = salvo;
  return { token: l.body.token, perfil: `PACIENTE (${email})`, email, id: l.body.usuario._id };
}
const agendar = (quem, corpo) => chamar("POST", "/consultas", { ...quem, corpo });

// ---------------------------------------------------------------- casos
const casos = [];
const C = (id, requisito, titulo, tecnica, esperado, fn, extra = {}) => casos.push({ id, requisito, titulo, tecnica, esperado, fn, ...extra });

C("CT-001", "RF01, RN02, RNF02", "Login válido com e-mail em maiúsculas e conferência do token (8h)", "Partição de equivalência",
  "HTTP 200, token com validade de 8 horas (28.800 s) e campo senhaHash ausente na resposta.", async t => {
    const r = await chamar("POST", "/auth/login", { corpo: { email: "ADMIN@MEDAGENDA.DEV", senha: SENHAS.admin } });
    const p = r.status === 200 ? JSON.parse(Buffer.from(r.body.token.split(".")[1], "base64url").toString()) : {};
    const validade = p.exp - p.iat;
    t.ok(r.status === 200, `status ${r.status}`);
    t.ok(validade === 28800, `exp - iat = ${validade} s`);
    t.ok(r.body.usuario && !("senhaHash" in r.body.usuario), "usuario sem senhaHash");
    t.obtido = `Retornou ${r.status}; token com exp - iat = ${validade} s; objeto usuario ${"senhaHash" in (r.body.usuario || {}) ? "COM" : "sem"} o campo senhaHash.`;
  });

C("CT-002", "RF01, RNF01, RNF07", "Login com senha incorreta recusado com mensagem em português", "Partição de equivalência",
  "HTTP 401 com mensagem clara em português (\"E-mail ou senha inválidos\").", async t => {
    const r = await chamar("POST", "/auth/login", { corpo: { email: EMAIL.admin, senha: "SenhaErrada@1" } });
    t.ok(r.status === 401 && r.body.erro === "E-mail ou senha inválidos", `${r.status} ${r.body.erro}`);
    t.obtido = `Retornou ${r.status} com a mensagem "${r.body.erro}".`;
  });

C("CT-003", "RF01, RN04", "Conta desativada não entra no sistema", "Partição de equivalência",
  "Acesso recusado com HTTP 401, sem gerar token.", async t => {
    const u = await chamar("GET", "/usuarios?perfil=SECRETARIA", T.admin);
    const pedro = u.body.find(x => x.email === EMAIL.pedro);
    const r = await chamar("POST", "/auth/login", { corpo: { email: EMAIL.pedro, senha: SENHAS.secretaria } });
    t.ok(pedro && pedro.ativo === false, `cadastro de pedro.santos com ativo=${pedro && pedro.ativo}`);
    t.ok(r.status === 401 && !r.body.token, `login retornou ${r.status}${r.body.token ? " com token" : ""}`);
    t.obtido = `A conta pedro.santos está com ativo=${pedro && pedro.ativo}, mas o login retornou ${r.status}${r.body.token ? " e gerou token" : ""}.`;
  });

C("CT-004", "RF02, RN01, Permissões", "Admin cria conta válida e sistema impede criar segundo admin", "Tabela de decisão",
  "Secretária criada (HTTP 201) e segundo admin recusado (HTTP 400).", async t => {
    const a = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Secretaria Teste CT004", email: `sec.${sufixo()}@medagenda.dev`, senha: "Senha@2026", perfil: "SECRETARIA" } });
    const b = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Outro Admin CT004", email: `adm.${sufixo()}@medagenda.dev`, senha: "Senha@2026", perfil: "ADMIN" } });
    t.ok(a.status === 201, `secretária: ${a.status}`); t.ok(b.status === 400, `admin: ${b.status}`);
    t.obtido = `A conta de secretária foi criada com ${a.status}. A tentativa de criar outro ADMIN retornou ${b.status}${b.body.detalhes ? ` (${b.body.detalhes.join("; ")})` : ""}.`;
  });

C("CT-005", "RF02, RN01, Permissões", "Secretária tentando criar conta de paciente pela API", "Tabela de decisão",
  "Recusado com HTTP 403; nenhuma conta criada.", async t => {
    const f = await chamar("GET", "/pacientes?busca=Miguel", T.sec);
    const miguel = f.body[0];
    const r = await chamar("POST", "/usuarios", { ...T.sec, corpo: { nome: miguel.nome, email: `miguel.${sufixo()}@email.dev`, senha: "Paciente@2026", perfil: "PACIENTE", pacienteId: miguel._id } });
    t.ok(r.status === 403, `status ${r.status}`);
    t.obtido = `A secretária enviou POST /api/usuarios (perfil PACIENTE, ficha de ${miguel.nome}) e recebeu ${r.status}${r.body._id ? `; conta criada com id ${r.body._id}` : ""}.`;
  });

C("CT-006", "RF02, RN01, RNF01", "Segunda conta vinculada à mesma ficha de paciente é recusada", "Partição de equivalência",
  "Recusado com HTTP 409 informando que a ficha já tem conta.", async t => {
    const f = await chamar("GET", "/pacientes?busca=Ana Beatriz", T.sec);
    const r = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Ana Segunda Conta", email: `ana2.${sufixo()}@email.dev`, senha: "Paciente@2026", perfil: "PACIENTE", pacienteId: f.body[0]._id } });
    t.ok(r.status === 409, `status ${r.status}`);
    t.obtido = `Retornou ${r.status} com a mensagem "${r.body.erro}".`;
  });

C("CT-007", "RF02, RN02, RNF01", "E-mail já cadastrado com outra capitalização é recusado", "Partição de equivalência",
  "Recusado com HTTP 409 (\"E-mail já cadastrado\").", async t => {
    const r = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Joana Repetida", email: "Joana.Lima@MedAgenda.DEV", senha: "Senha@2026", perfil: "SECRETARIA" } });
    t.ok(r.status === 409, `status ${r.status}`);
    t.obtido = `Retornou ${r.status} com a mensagem "${r.body.erro}".`;
  });

C("CT-008", "RF02, RN03", "Tamanho mínimo da senha na criação de conta (7 e 8 caracteres)", "Análise de valor limite",
  "Senha de 7 caracteres recusada (HTTP 400); senha de 8 aceita (HTTP 201).", async t => {
    const a = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Senha Sete", email: `s7.${sufixo()}@medagenda.dev`, senha: "Abc1234", perfil: "SECRETARIA" } });
    const b = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Senha Oito", email: `s8.${sufixo()}@medagenda.dev`, senha: "Abc12345", perfil: "SECRETARIA" } });
    t.ok(a.status === 400, `7 caracteres: ${a.status}`); t.ok(b.status === 201, `8 caracteres: ${b.status}`);
    t.obtido = `Senha "Abc1234" (7) retornou ${a.status}; senha "Abc12345" (8) retornou ${b.status}.`;
  });

C("CT-009", "RF02, RN03", "Senha sem letra maiúscula é recusada", "Partição de equivalência",
  "Recusado com HTTP 400 indicando os critérios da senha.", async t => {
    const r = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Sem Maiuscula", email: `sm.${sufixo()}@medagenda.dev`, senha: "abcdef12", perfil: "SECRETARIA" } });
    t.ok(r.status === 400, `status ${r.status}`);
    t.obtido = `Retornou ${r.status}: ${(r.body.detalhes || []).join("; ")}.`;
  });

C("CT-010", "RF14, RN03", "Troca de senha em Meu perfil valida senha atual e força da nova senha", "Partição de equivalência",
  "Ambas recusadas com HTTP 400.", async t => {
    const email = `perfil.${sufixo()}@medagenda.dev`;
    await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Usuario Troca Senha", email, senha: "Senha@2026", perfil: "SECRETARIA" } });
    const l = await chamar("POST", "/auth/login", { corpo: { email, senha: "Senha@2026" } });
    const u = { token: l.body.token, perfil: `SECRETARIA (${email})` };
    const a = await chamar("PUT", "/perfil/senha", { ...u, corpo: { senhaAtual: "Errada@2026", novaSenha: "Nova@2026" } });
    const b = await chamar("PUT", "/perfil/senha", { ...u, corpo: { senhaAtual: "Senha@2026", novaSenha: "123" } });
    t.ok(a.status === 400, `senha atual errada: ${a.status}`); t.ok(b.status === 400, `nova senha "123": ${b.status}`);
    t.obtido = `Senha atual errada retornou ${a.status}; com a senha atual certa e nova senha "123", retornou ${b.status}.`;
  });

C("CT-011", "RF02, RN04", "Admin não desativa a própria conta, mas altera outras contas", "Partição de equivalência",
  "Desativar própria conta recusado (HTTP 422); alteração em outra conta aceita (HTTP 200).", async t => {
    const a = await chamar("PATCH", `/usuarios/${ids.admin}/ativo`, { ...T.admin, corpo: { ativo: false } });
    const u = await chamar("GET", "/usuarios?perfil=SECRETARIA", T.admin);
    const pedro = u.body.find(x => x.email === EMAIL.pedro);
    const b = await chamar("PATCH", `/usuarios/${pedro._id}/ativo`, { ...T.admin, corpo: { ativo: true } });
    const c = await chamar("PATCH", `/usuarios/${pedro._id}/ativo`, { ...T.admin, corpo: { ativo: false } });
    t.ok(a.status === 422, `própria conta: ${a.status}`); t.ok(b.status === 200 && c.status === 200, `outra conta: ${b.status}/${c.status}`);
    t.obtido = `Desativar a própria conta retornou ${a.status}. Ativar e desativar de novo a conta do Pedro retornaram ${b.status} e ${c.status} (estado original restaurado).`;
  });

C("CT-012", "RF02, RN03", "Redefinição de senha pelo admin exige senha forte", "Partição de equivalência",
  "Senha fraca recusada (HTTP 400); senha forte aceita (HTTP 204).", async t => {
    const u = await chamar("GET", "/usuarios?perfil=SECRETARIA", T.admin);
    const pedro = u.body.find(x => x.email === EMAIL.pedro);
    const a = await chamar("POST", `/usuarios/${pedro._id}/senha`, { ...T.admin, corpo: { novaSenha: "fraca" } });
    const b = await chamar("POST", `/usuarios/${pedro._id}/senha`, { ...T.admin, corpo: { novaSenha: SENHAS.secretaria } });
    t.ok(a.status === 400, `fraca: ${a.status}`); t.ok(b.status === 204, `forte: ${b.status}`);
    t.obtido = `Senha "fraca" retornou ${a.status}; "Secretaria@2026" retornou ${b.status}.`;
  });

C("CT-013", "RF14, Permissões", "Médico tentando alterar o próprio valor de consulta pelo perfil", "Tabela de decisão",
  "Valor da consulta mantido em R$ 200,00 (alteração recusada com HTTP 403).", async t => {
    const antes = await chamar("GET", "/perfil", T.helena);
    const r = await chamar("PUT", "/perfil", { ...T.helena, corpo: { valorConsulta: 999 } });
    const depois = await chamar("GET", "/perfil", T.helena);
    t.ok(depois.body.valorConsulta === antes.body.valorConsulta, `valor ${antes.body.valorConsulta} -> ${depois.body.valorConsulta}`);
    await chamar("PUT", "/perfil", { ...T.helena, corpo: { valorConsulta: antes.body.valorConsulta } });
    t.obtido = `PUT /api/perfil com valorConsulta 999 retornou ${r.status}; o valor da Dra. Helena passou de ${antes.body.valorConsulta} para ${depois.body.valorConsulta} (valor original restaurado em seguida).`;
  });

C("CT-014", "RF03, RN05", "Nome do paciente nos valores limite (2, 3, 120 e 121 caracteres)", "Análise de valor limite",
  "2 e 121 caracteres recusados (HTTP 400); 3 e 120 aceitos (HTTP 201).", async t => {
    const res = {};
    for (const n of [2, 3, 120, 121]) {
      const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "A".repeat(n), cpf: cpf(), dataNascimento: "1990-01-01" } });
      res[n] = r.status;
    }
    t.ok(res[2] === 400 && res[121] === 400, `2->${res[2]}, 121->${res[121]}`); t.ok(res[3] === 201 && res[120] === 201, `3->${res[3]}, 120->${res[120]}`);
    t.obtido = `Nome com 2 caracteres: ${res[2]}; 3: ${res[3]}; 120: ${res[120]}; 121: ${res[121]}.`;
  });

C("CT-015", "RF03, RN05", "Cadastro de paciente com CPF de dígitos verificadores errados", "Partição de equivalência",
  "Recusado com HTTP 400; ficha não criada.", async t => {
    const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Cpf Invalido CT015", cpf: "123.456.789-00", dataNascimento: "1990-01-01" } });
    t.ok(r.status === 400, `status ${r.status}`);
    t.obtido = `POST /api/pacientes com CPF 123.456.789-00 retornou ${r.status}${r.body._id ? ` e criou a ficha ${r.body._id}` : ""}.`;
  });

C("CT-016", "RF03, RN05, RNF01", "Cadastro de paciente com CPF já existente", "Partição de equivalência",
  "Recusado com HTTP 409 (conflito).", async t => {
    const f = await chamar("GET", "/pacientes?busca=Ana Beatriz", T.sec);
    const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Cpf Repetido CT016", cpf: f.body[0].cpf, dataNascimento: "1990-01-01" } });
    t.ok(r.status === 409, `status ${r.status}`);
    t.obtido = `Com o CPF de ${f.body[0].nome} (${f.body[0].cpf}) a API retornou ${r.status}${r.status === 201 ? " e gravou uma segunda ficha" : ""}.`;
  });

C("CT-017", "RF03, RN05", "Cadastro de paciente com data de nascimento futura", "Análise de valor limite",
  "Recusado com HTTP 400.", async t => {
    const d = new Date(hoje0().getTime() + 2 * DIA);
    const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Nascimento Futuro", cpf: cpf(), dataNascimento: ymd(d) } });
    t.ok(r.status === 400, `status ${r.status}`);
    t.obtido = `Ficha com nascimento em ${dataBR(em(d, "12:00"))} (2 dias à frente) retornou ${r.status}.`;
  });

C("CT-018", "RF03, RN05", "Telefone inválido e convênio padrão Particular na ficha", "Partição de equivalência",
  "Telefone inválido retorna HTTP 400; ficha sem convênio retorna HTTP 201 com convenio \"Particular\".", async t => {
    const a = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Telefone Invalido", cpf: cpf(), dataNascimento: "1990-01-01", telefone: "abc-123" } });
    const b = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Sem Convenio", cpf: cpf(), dataNascimento: "1990-01-01" } });
    t.ok(a.status === 400, `telefone: ${a.status}`); t.ok(b.status === 201 && b.body.convenio === "Particular", `convênio: ${b.status} ${b.body.convenio}`);
    t.obtido = `Telefone "abc-123" retornou ${a.status}. Ficha sem convênio retornou ${b.status} com convenio "${b.body.convenio}".`;
  });

C("CT-019", "RF03, Permissões", "Busca de pacientes por nome e CPF e bloqueio para perfis sem acesso", "Tabela de decisão",
  "Secretária recebe HTTP 200 com resultados na busca por nome e por CPF; paciente e médico sem vínculo recebem HTTP 403.", async t => {
    const nome = await chamar("GET", "/pacientes?busca=Ana", T.sec);
    const ana = nome.body.find(p => p.nome === "Ana Beatriz Souza");
    const cpfM = await chamar("GET", `/pacientes?busca=${encodeURIComponent(ana.cpf)}`, T.sec);
    const cpfD = await chamar("GET", `/pacientes?busca=${ana.cpf.replace(/\D/g, "")}`, T.sec);
    const carlos = (await chamar("GET", "/pacientes?busca=Carlos", T.sec)).body[0];
    const patricia = (await chamar("GET", "/pacientes?busca=Patr", T.sec)).body[0];
    const p1 = await chamar("GET", "/pacientes", T.ana);
    const p2 = await chamar("GET", `/pacientes/${carlos._id}`, T.ana);
    const m = await chamar("GET", `/pacientes/${patricia._id}`, T.marina);
    t.ok(nome.status === 200 && nome.body.length > 0, `nome: ${nome.body.length}`);
    t.ok(cpfM.body.length > 0 && cpfD.body.length > 0, `CPF com máscara: ${cpfM.body.length}; só dígitos: ${cpfD.body.length}`);
    t.ok(p1.status === 403 && p2.status === 403 && m.status === 403, `bloqueios ${p1.status}/${p2.status}/${m.status}`);
    t.obtido = `Busca por nome "Ana": ${nome.body.length} ficha(s). Busca pelo CPF de Ana com máscara: ${cpfM.body.length} resultado(s); só dígitos: ${cpfD.body.length}. Paciente listando fichas: ${p1.status}; abrindo a ficha de Carlos: ${p2.status}; Dra. Marina (sem consulta com Patrícia) abrindo a ficha dela: ${m.status}.`;
  });

C("CT-020", "RF04, RN06", "Validação dos dados do médico e listagem de médicos ativos", "Partição de equivalência",
  "Cadastro inválido retorna HTTP 400 com os 4 erros; listagem retorna HTTP 200 com os médicos ativos.", async t => {
    const r = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Dr. Invalido", email: `med.${sufixo()}@medagenda.dev`, senha: "Medico@2026", perfil: "MEDICO", crm: "12345", especialidade: "Clínica Geral", valorConsulta: 0, duracaoConsulta: 25, agenda: [] } });
    const l = await chamar("GET", "/medicos", T.ana);
    t.ok(r.status === 400 && (r.body.detalhes || []).length === 4, `cadastro: ${r.status}, ${(r.body.detalhes || []).length} erros`);
    t.ok(l.status === 200 && l.body.length === 3, `listagem: ${l.status}, ${l.body.length} médicos`);
    t.obtido = `Cadastro inválido retornou ${r.status} com ${(r.body.detalhes || []).length} erros (${(r.body.detalhes || []).join("; ")}). GET /api/medicos retornou ${l.status} com ${l.body.length} médicos ativos.`;
  });

C("CT-021", "RF05, RN07", "Agendamento em dia em que o médico não atende", "Partição de equivalência",
  "Recusado com HTTP 422 (\"Horário fora da agenda do médico\").", async t => {
    const f = await novaFicha();
    let seg = new Date(hoje0().getTime() + 7 * DIA); while (seg.getDay() !== 1) seg = new Date(seg.getTime() + DIA);
    const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medRicardo, inicio: iso(em(seg, "09:00")) });
    t.ok(r.status === 422, `status ${r.status}`);
    t.obtido = `Dr. Ricardo (atende terça e quinta) em ${dataBR(seg)} (segunda) às 09:00: ${r.status} "${r.body.erro}".`;
  });

C("CT-022", "RF05, RN07", "Consulta que termina depois do fim do bloco da agenda", "Análise de valor limite",
  "Recusado com HTTP 422 por ultrapassar o fim do bloco (12:00).", async t => {
    const f = await novaFicha(); const d = diaLivre("helena");
    const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(d, "11:45")) });
    t.ok(r.status === 422, `status ${r.status}`);
    t.obtido = `Encaixe com a Dra. Helena (30 min) em ${dataBR(d)} às 11:45, terminando às 12:15: ${r.status}${r.status === 201 ? " (consulta gravada)" : ""}.`;
  });

C("CT-023", "RF05, RN07", "Agendamento em data passada pela recepção", "Análise de valor limite",
  "Recusado com HTTP 422.", async t => {
    const f = await novaFicha();
    let d = new Date(hoje0().getTime() - 5 * DIA); while (!DIAS.helena.includes(d.getDay())) d = new Date(d.getTime() - DIA);
    const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(d, "10:10")) });
    t.ok(r.status === 422, `status ${r.status}`);
    t.obtido = `A recepção agendou para ${dataBR(d)} às 10:10 (no passado) e recebeu ${r.status}.`;
  });

C("CT-024", "RF05, RN07, RNF01", "Sobreposição total e sobreposição parcial na agenda do médico", "Partição de equivalência",
  "Consulta base criada (201); sobreposição total e parcial recusadas com HTTP 409.", async t => {
    const d = diaLivre("helena");
    const [a, b, c] = [await novaFicha(), await novaFicha(), await novaFicha()];
    const r1 = await agendar(T.sec, { pacienteId: a._id, medicoId: ids.medHelena, inicio: iso(em(d, "15:00")) });
    const r2 = await agendar(T.sec, { pacienteId: b._id, medicoId: ids.medHelena, inicio: iso(em(d, "15:00")) });
    const r3 = await agendar(T.sec, { pacienteId: c._id, medicoId: ids.medHelena, inicio: iso(em(d, "15:15")) });
    t.ok(r1.status === 201, `base ${r1.status}`); t.ok(r2.status === 409, `total ${r2.status}`); t.ok(r3.status === 409, `parcial ${r3.status}`);
    t.obtido = `Em ${dataBR(d)}: consulta base 15:00–15:30 retornou ${r1.status}; outra às 15:00 retornou ${r2.status}; encaixe às 15:15 retornou ${r3.status}.`;
  });

C("CT-025", "RF04, RF05, RN07", "Horário cancelado volta a ficar livre", "Transição de estados",
  "Horário reaparece disponível e novo agendamento retorna HTTP 201.", async t => {
    const d = diaLivre("helena"); const [a, b] = [await novaFicha(), await novaFicha()];
    const r1 = await agendar(T.sec, { pacienteId: a._id, medicoId: ids.medHelena, inicio: iso(em(d, "16:00")) });
    const h1 = await chamar("GET", `/medicos/${ids.medHelena}/horarios?data=${ymd(d)}`, T.sec);
    const r2 = await chamar("PATCH", `/consultas/${r1.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-025" } });
    const h2 = await chamar("GET", `/medicos/${ids.medHelena}/horarios?data=${ymd(d)}`, T.sec);
    const alvo = iso(em(d, "16:00"));
    const r3 = await agendar(T.sec, { pacienteId: b._id, medicoId: ids.medHelena, inicio: alvo });
    t.ok(!h1.body.horarios.includes(alvo) && h2.body.horarios.includes(alvo), "16:00 sai e volta à lista");
    t.ok(r2.status === 200 && r3.status === 201, `cancelar ${r2.status}, novo ${r3.status}`);
    t.obtido = `Agendou ${dataBR(d)} 16:00 (${r1.status}); o horário saiu da lista de livres. Após cancelar (${r2.status}), 16:00 voltou à lista e o novo agendamento retornou ${r3.status}.`;
  });

// RN08: limite de 2 horas. Só é executável quando agora + 2 h cai dentro da agenda de algum médico.
function janelaAgenda(alvo) {
  const meds = [["helena", ids.medHelena, [["08:00", "12:00"], ["14:00", "18:00"]], 30], ["ricardo", ids.medRicardo, [["08:00", "17:00"]], 40], ["marina", ids.medMarina, [["13:00", "18:00"]], 20]];
  for (const [nome, id, blocos, dur] of meds) {
    if (!DIAS[nome].includes(alvo.getDay())) continue;
    const min = alvo.getHours() * 60 + alvo.getMinutes();
    for (const [i, f] of blocos) {
      const [ih, im] = i.split(":").map(Number), [fh, fm] = f.split(":").map(Number);
      if (min >= ih * 60 + im && min + dur <= fh * 60 + fm) return { nome, id };
    }
  }
  return null;
}
C("CT-026", "RF06, RN08", "Antecedência mínima de 2 horas no portal do paciente", "Análise de valor limite",
  "Com 1h59 de antecedência, recusado (HTTP 422); com 2h01, aceito (HTTP 201).", async t => {
    const a1 = new Date(Date.now() + 119 * MIN), a2 = new Date(Date.now() + 121 * MIN);
    a1.setSeconds(0, 0); a2.setSeconds(0, 0);
    const j1 = janelaAgenda(a1), j2 = janelaAgenda(a2);
    if (!j1 || !j2) {
      t.naoExecutado = `Às ${horaBR(Date.now())}, agora + 2 h (${dhBR(a2)}) fica fora da agenda de todos os médicos (a última agenda termina às 18:00). O limite de 2 h só pode ser testado em horário comercial; o caso não foi reexecutado nesta rodada.`;
      return;
    }
    const conta = await novaContaPaciente(await novaFicha());
    const r1 = await agendar(conta, { medicoId: j1.id, inicio: iso(a1) });
    const r2 = await agendar(conta, { medicoId: j2.id, inicio: iso(a2) });
    t.ok(r1.status === 422, `1h59: ${r1.status}`); t.ok(r2.status === 201, `2h01: ${r2.status}`);
    t.obtido = `Pelo portal, com 1h59 de antecedência (${dhBR(a1)}): ${r1.status}; com 2h01 (${dhBR(a2)}): ${r2.status}.`;
  });

C("CT-027", "RF05, RN08", "Recepção faz encaixe com menos de 2 horas de antecedência", "Tabela de decisão",
  "Aceito com HTTP 201.", async t => {
    const a = new Date(Date.now() + 45 * MIN); a.setSeconds(0, 0);
    const j = janelaAgenda(a);
    if (!j) { t.naoExecutado = `Às ${horaBR(Date.now())}, agora + 45 min (${dhBR(a)}) fica fora da agenda de todos os médicos; o caso depende de horário comercial e não foi reexecutado nesta rodada.`; return; }
    const f = await novaFicha();
    const r = await agendar(T.sec, { pacienteId: f._id, medicoId: j.id, inicio: iso(a) });
    t.ok(r.status === 201, `status ${r.status}`);
    t.obtido = `A recepção agendou encaixe com 45 min de antecedência (${dhBR(a)}) e recebeu ${r.status}.`;
  });

C("CT-028", "RF05, RF06, RN09", "Limite de 3 consultas futuras ativas (agendadas ou confirmadas)", "Análise de valor limite",
  "As 3 primeiras aceitas (HTTP 201); a 4ª recusada com HTTP 422.", async t => {
    const f = await novaFicha(); const st = [];
    const cs = [];
    for (let i = 0; i < 3; i++) { const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "09:00")) }); st.push(r.status); cs.push(r.body); }
    const conf = await chamar("PATCH", `/consultas/${cs[0]._id}/confirmar`, T.sec);
    const q = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "09:00")) });
    t.ok(st.every(s => s === 201), `3 primeiras: ${st.join(", ")}`); t.ok(q.status === 422, `4ª: ${q.status}`);
    t.obtido = `As 3 primeiras retornaram ${st.join(", ")}. Após confirmar a primeira (${conf.status}), a 4ª consulta futura retornou ${q.status}.`;
  });

C("CT-029", "RF05, RN10", "Retorno gratuito dentro de 30 dias após consulta realizada com o mesmo médico", "Tabela de decisão",
  "Aceito com HTTP 201 e valor R$ 0,00.", async t => {
    const r0 = await chamar("GET", `/consultas?medicoId=${ids.medHelena}&status=REALIZADA&ordem=desc`, T.sec);
    const base = r0.body.find(c => new Date(c.inicio) < new Date() && new Date(c.inicio) > new Date(Date.now() - 20 * DIA) && c.paciente.nome !== "Ana Beatriz Souza");
    const d = proximoDia("helena", 1);
    const h = await chamar("GET", `/medicos/${ids.medHelena}/horarios?data=${ymd(d)}`, T.sec);
    const r = await agendar(T.sec, { pacienteId: base.paciente._id, medicoId: ids.medHelena, inicio: h.body.horarios[0], tipo: "RETORNO" });
    const dias = ((new Date(h.body.horarios[0]) - new Date(base.inicio)) / DIA).toFixed(1).replace(".", ",");
    t.ok(r.status === 201 && r.body.valor === 0, `${r.status}, valor ${r.body.valor}`);
    t.obtido = `Retorno de ${base.paciente.nome} com a Dra. Helena em ${dhBR(h.body.horarios[0])}, ${dias} dias após a consulta realizada em ${dhBR(base.inicio)}: ${r.status}, valor R$ ${Number(r.body.valor).toFixed(2).replace(".", ",")}.`;
  });

C("CT-030", "RF05, RN10", "Retorno após mais de 30 dias da consulta anterior", "Tabela de decisão",
  "Recusado com HTTP 422.", async t => {
    const carlos = (await chamar("GET", "/pacientes?busca=Carlos", T.sec)).body[0];
    let d = new Date(hoje0().getTime() + 45 * DIA); while (!DIAS.helena.includes(d.getDay())) d = new Date(d.getTime() + DIA);
    usados.helena.add(ymd(d));
    const r = await agendar(T.sec, { pacienteId: carlos._id, medicoId: ids.medHelena, inicio: iso(em(d, "10:00")), tipo: "RETORNO" });
    t.ok(r.status === 422, `status ${r.status}`);
    t.obtido = `RETORNO de Carlos Lima com a Dra. Helena em ${dataBR(d)} (cerca de 45 dias à frente): ${r.status} "${r.body.erro}".`;
  });

C("CT-031", "RF05, RN10", "Retorno quando a consulta anterior nos 30 dias foi cancelada", "Tabela de decisão",
  "Recusado com HTTP 422 por não haver consulta realizada.", async t => {
    const f = await novaFicha(); const d1 = diaLivre("helena");
    let d2 = new Date(d1.getTime() + 3 * DIA); while (!DIAS.helena.includes(d2.getDay())) d2 = new Date(d2.getTime() + DIA);
    usados.helena.add(ymd(d2));
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(d1, "09:30")) });
    const c = await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-031" } });
    const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(d2, "09:30")), tipo: "RETORNO" });
    t.ok(r.status === 422, `retorno ${r.status}`);
    t.obtido = `Consulta em ${dataBR(d1)} criada (${a.status}) e cancelada (${c.status}). RETORNO em ${dataBR(d2)}: ${r.status}${r.status === 201 ? `, valor R$ ${Number(r.body.valor).toFixed(2).replace(".", ",")}` : ""}.`;
  });

C("CT-032", "RF05, RN10", "Retorno sem histórico com o médico e cobrança de primeira consulta", "Tabela de decisão",
  "Retorno recusado (HTTP 422); primeira consulta aceita (HTTP 201) com valor R$ 350,00.", async t => {
    const f = await novaFicha(); const d = diaLivre("ricardo");
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medRicardo, inicio: iso(em(d, "08:40")), tipo: "RETORNO" });
    const b = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medRicardo, inicio: iso(em(d, "08:40")) });
    t.ok(a.status === 422, `retorno ${a.status}`); t.ok(b.status === 201 && b.body.valor === 350, `primeira ${b.status} valor ${b.body.valor}`);
    t.obtido = `RETORNO sem histórico com o Dr. Ricardo: ${a.status}. PRIMEIRA consulta em ${dataBR(d)} 08:40: ${b.status}, valor R$ ${Number(b.body.valor).toFixed(2).replace(".", ",")}.`;
  });

async function consultaEmAtendimento(medico = "helena", dia) {
  const f = await novaFicha();
  const d = dia || diaLivre(medico);
  const tok = medico === "helena" ? T.helena : T.ricardo;
  const mid = medico === "helena" ? ids.medHelena : ids.medRicardo;
  const a = await agendar(T.sec, { pacienteId: f._id, medicoId: mid, inicio: iso(em(d, medico === "helena" ? "10:00" : "09:20")) });
  await chamar("PATCH", `/consultas/${a.body._id}/confirmar`, T.sec);
  const i = await chamar("PATCH", `/consultas/${a.body._id}/iniciar`, tok);
  return { id: a.body._id, ficha: f, dia: d, iniciar: i.status };
}

C("CT-033", "RF07, RF08, RN11", "Transições válidas: Agendada -> Confirmada -> Em atendimento", "Transição de estados",
  "Status passa para CONFIRMADA (200) e depois para EM_ATENDIMENTO (200).", async t => {
    const f = await novaFicha(); const d = proximoDia("helena", 1);
    const h = await chamar("GET", `/medicos/${ids.medHelena}/horarios?data=${ymd(d)}`, T.sec);
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: h.body.horarios[1] });
    const c = await chamar("PATCH", `/consultas/${a.body._id}/confirmar`, T.sec);
    const i = await chamar("PATCH", `/consultas/${a.body._id}/iniciar`, T.helena);
    t.ok(c.status === 200 && c.body.status === "CONFIRMADA", `confirmar ${c.status} ${c.body.status}`);
    t.ok(i.status === 200 && i.body.status === "EM_ATENDIMENTO", `iniciar ${i.status} ${i.body.status}`);
    t.obtido = `Consulta de ${dhBR(h.body.horarios[1])}: a recepção confirmou (${c.status}, ${c.body.status}) e a Dra. Helena iniciou (${i.status}, ${i.body.status}). Observação: a rodada foi às ${horaBR(Date.now())}, fora do horário de atendimento, então o início foi feito antes do dia da consulta (situação que o CT-034 trata como defeito).`;
  });

C("CT-034", "RF08, RN11", "Iniciar atendimento em dia diferente do dia da consulta", "Transição de estados",
  "Recusado com HTTP 422.", async t => {
    const f = await novaFicha(); const d = new Date(hoje0().getTime() + 5 * DIA);
    let dd = d; while (!DIAS.helena.includes(dd.getDay())) dd = new Date(dd.getTime() + DIA);
    const h = await chamar("GET", `/medicos/${ids.medHelena}/horarios?data=${ymd(dd)}`, T.sec);
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: h.body.horarios[2] });
    await chamar("PATCH", `/consultas/${a.body._id}/confirmar`, T.sec);
    const i = await chamar("PATCH", `/consultas/${a.body._id}/iniciar`, T.helena);
    t.ok(i.status === 422, `iniciar ${i.status}`);
    t.obtido = `A Dra. Helena iniciou hoje (${dataBR(Date.now())}) a consulta marcada para ${dhBR(h.body.horarios[2])}: ${i.status}${i.body.status ? `, status ${i.body.status}` : ""}.`;
  });

C("CT-035", "RF08, RN11", "Finalizar atendimento exige prontuário com diagnóstico", "Transição de estados",
  "Sem diagnóstico retorna HTTP 422; com diagnóstico retorna HTTP 200 (REALIZADA).", async t => {
    const c = await consultaEmAtendimento();
    const a = await chamar("PATCH", `/consultas/${c.id}/finalizar`, T.helena);
    const p = await chamar("PUT", `/consultas/${c.id}/prontuario`, { ...T.helena, corpo: { queixa: "Dor de cabeça", anamnese: "Há 2 dias", diagnostico: "Cefaleia tensional", conduta: "Repouso", prescricao: [{ medicamento: "Paracetamol 750 mg", posologia: "1 comprimido de 8/8 h" }], atestadoDias: 1 } });
    const b = await chamar("PATCH", `/consultas/${c.id}/finalizar`, T.helena);
    ids.realizadaCT035 = c.id;
    t.ok(a.status === 422, `sem diagnóstico ${a.status}`); t.ok(p.status === 200 && b.status === 200 && b.body.status === "REALIZADA", `com diagnóstico ${b.status} ${b.body.status}`);
    t.obtido = `Finalizar sem prontuário: ${a.status} "${a.body.erro}". Prontuário com diagnóstico salvo (${p.status}); finalizar: ${b.status}, status ${b.body.status}.`;
  });

C("CT-036", "RF07, RN11", "Estados finais (Realizada, Cancelada, Faltou) não podem mudar", "Transição de estados",
  "As três chamadas recusadas com HTTP 422.", async t => {
    const id = ids.realizadaCT035;
    const a = await chamar("PATCH", `/consultas/${id}/falta`, T.sec);
    const f = await novaFicha();
    const x = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "14:30")) });
    await chamar("PATCH", `/consultas/${x.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-036" } });
    const c = await chamar("PATCH", `/consultas/${x.body._id}/confirmar`, T.sec);
    const b = await chamar("PATCH", `/consultas/${id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-036" } });
    t.ok(a.status === 422, `falta em realizada ${a.status}`); t.ok(c.status === 422, `confirmar cancelada ${c.status}`); t.ok(b.status === 422, `cancelar realizada ${b.status}`);
    t.obtido = `Registrar falta na consulta REALIZADA: ${a.status}. Confirmar consulta CANCELADA: ${c.status}. Cancelar a consulta REALIZADA: ${b.status}${b.body.status ? ` (status passou para ${b.body.status})` : ""}.`;
  });

C("CT-037", "RF07, RN11", "Registro de falta só é permitido após o horário marcado", "Transição de estados",
  "Antes do horário retorna HTTP 422; após o horário retorna HTTP 200 (FALTOU).", async t => {
    const r0 = await chamar("GET", `/consultas?status=CONFIRMADA`, T.sec);
    const futura = r0.body.find(c => new Date(c.inicio) > new Date());
    const a = await chamar("PATCH", `/consultas/${futura._id}/falta`, T.sec);
    // consulta vencida: a do seed de hoje que ficou EM_ATENDIMENTO não serve (status); usa-se uma consulta ativa de horário já passado
    const vencidas = (await chamar("GET", `/consultas?data=${ymd(hoje0())}`, T.sec)).body.filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) < new Date());
    let alvo = vencidas[0], origem = "consulta do seed com horário já passado";
    if (!alvo) {
      const f = await novaFicha();
      const r = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(hoje0(), "08:10")) });
      alvo = r.body; origem = "encaixe de hoje às 08:10, registrado pela recepção depois do horário";
    }
    const b = await chamar("PATCH", `/consultas/${alvo._id}/falta`, T.sec);
    t.ok(a.status === 422, `antes ${a.status}`); t.ok(b.status === 200 && b.body.status === "FALTOU", `depois ${b.status} ${b.body.status}`);
    t.obtido = `Falta na consulta futura de ${dhBR(futura.inicio)}: ${a.status}. Falta na consulta vencida (${origem}, ${dhBR(alvo.inicio)}): ${b.status}, status ${b.body.status}.`;
  });

C("CT-038", "RF07, RN12", "Cancelamento pelo paciente perto do limite de 24 horas", "Análise de valor limite",
  "Com menos de 24 h de antecedência, recusado (HTTP 422); com mais de 24 h, aceito (HTTP 200).", async t => {
    const ficha = await novaFicha(); const conta = await novaContaPaciente(ficha);
    const amanha = proximoDia("helena", 1);
    let alvo = new Date(Date.now() + 23 * HORA + 59 * MIN); alvo.setSeconds(0, 0);
    const limite = em(alvo, "18:00");
    const perto = alvo.getDay() === amanha.getDay() && alvo > limite ? limite : alvo;
    const r18 = new Date(Date.now() + 18 * HORA); r18.setSeconds(0, 0);
    const longe = em(proximoDia("helena", 2), "08:30");
    const ags = [];
    for (const [ini, med] of [[r18, janelaAgenda(r18)], [perto, { id: ids.medHelena }], [longe, { id: ids.medHelena }]]) {
      ags.push(med ? await agendar(T.sec, { pacienteId: ficha._id, medicoId: med.id, inicio: iso(ini) }) : null);
    }
    const ant = d => `${((d - Date.now()) / HORA).toFixed(1).replace(".", ",")} h`;
    const res = [];
    for (const [k, a] of ags.entries()) res.push(a && a.status === 201 ? await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...conta, corpo: { motivo: "Não poderei ir" } }) : null);
    const [c18, cPerto, cLonge] = res;
    if (c18) t.ok(c18.status === 422, `~18 h: ${c18.status}`);
    t.ok(cPerto.status === 422, `~${ant(perto)}: ${cPerto.status}`); t.ok(cLonge.status === 200, `${ant(longe)}: ${cLonge.status}`);
    t.obtido = `${c18 ? `Paciente cancelou com ${ant(r18)} de antecedência: ${c18.status}. ` : ""}Com ${ant(perto)} (o mais perto de 24 h que a agenda permite no horário da rodada): ${cPerto.status}. Com ${ant(longe)}: ${cLonge.status}.`;
    t.nota = "Os valores exatos 23h59/24h01 dependem do horário em que o caso roda: a rodada usou o horário de agenda mais próximo de 24 h disponível.";
  });

C("CT-039", "RF07, RN12", "Recepção cancela consulta com menos de 24h informando o motivo", "Tabela de decisão",
  "Aceito com HTTP 200, status CANCELADA e motivo gravado.", async t => {
    const f = await novaFicha(); const d = proximoDia("helena", 1);
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(d, "08:20")) });
    const c = await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Paciente pediu por telefone" } });
    const ant = ((em(d, "08:20") - Date.now()) / HORA).toFixed(1).replace(".", ",");
    t.ok(c.status === 200 && c.body.status === "CANCELADA" && c.body.motivoCancelamento === "Paciente pediu por telefone", `${c.status} ${c.body.status}`);
    t.obtido = `A recepção cancelou a consulta de ${dhBR(em(d, "08:20"))}, a ${ant} h do horário: ${c.status}, status ${c.body.status}, motivo "${c.body.motivoCancelamento}".`;
  });

C("CT-040", "RF08, RN13", "Dias de atestado nos valores limite (-1, 0, 1, 14, 15 e 16)", "Análise de valor limite",
  "-1 e 16 recusados (HTTP 400); 0, 1, 14 e 15 aceitos (HTTP 200).", async t => {
    const c = await consultaEmAtendimento();
    const r = {};
    for (const n of [-1, 0, 1, 14, 15, 16]) r[n] = (await chamar("PUT", `/consultas/${c.id}/prontuario`, { ...T.helena, corpo: { diagnostico: "Teste", atestadoDias: n } })).status;
    t.ok(r[-1] === 400 && r[16] === 400, `-1->${r[-1]}, 16->${r[16]}`); t.ok([0, 1, 14, 15].every(n => r[n] === 200), "0,1,14,15 aceitos");
    t.obtido = `atestadoDias -1: ${r[-1]}; 0: ${r[0]}; 1: ${r[1]}; 14: ${r[14]}; 15: ${r[15]}; 16: ${r[16]}.`;
  });

C("CT-041", "RF08, RN13, Permissões", "Outro médico tentando editar o prontuário da consulta", "Tabela de decisão",
  "Recusado com HTTP 403.", async t => {
    const c = await consultaEmAtendimento("ricardo");
    const r = await chamar("PUT", `/consultas/${c.id}/prontuario`, { ...T.helena, corpo: { diagnostico: "Registrado por outra médica", atestadoDias: 0 } });
    t.ok(r.status === 403, `status ${r.status}`);
    t.obtido = `Consulta do Dr. Ricardo em atendimento; a Dra. Helena enviou PUT /prontuario e recebeu ${r.status}${r.status === 200 ? ` (prontuário gravado com diagnóstico "${r.body.prontuario && r.body.prontuario.diagnostico}")` : ""}.`;
  });

async function realizadasAna() {
  const l = await chamar("GET", "/consultas?status=REALIZADA", T.ana);
  const det = [];
  for (const c of l.body) det.push((await chamar("GET", `/consultas/${c._id}`, T.ana)).body);
  return det;
}
const salvarPdf = (nome, r) => { if (r.bytes) writeFileSync(join(PASTA_PDF, nome), r.bytes); return `testes/casos/evidencias/pdfs/${nome}`; };
function textoPdf(arquivo) {
  try { return execFileSync(PYTHON, ["-c", "import sys,pypdf;print('\\n'.join(p.extract_text() or '' for p in pypdf.PdfReader(sys.argv[1]).pages))", arquivo], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } }); }
  catch (e) { return ""; }
}

C("CT-042", "RF09, RN14, RN19", "Emissão dos PDFs de comprovante, receita e atestado", "Partição de equivalência",
  "HTTP 200 com Content-Type application/pdf e arquivos PDF válidos.", async t => {
    const det = await realizadasAna();
    const c = det.find(x => x.prontuario && x.prontuario.prescricao.length && x.prontuario.atestadoDias > 0);
    ids.consultaAnaDocs = c._id;
    const out = [];
    for (const tipo of ["comprovante", "receita", "atestado"]) {
      const r = await chamar("GET", `/consultas/${c._id}/${tipo}.pdf`, T.ana);
      out.push([tipo, r.status, r.tipo, r.bytes ? r.bytes.length : 0, r.bytes && r.bytes.subarray(0, 5).toString() === "%PDF-", salvarPdf(`CT-042-${tipo}.pdf`, r)]);
    }
    t.ok(out.every(o => o[1] === 200 && o[2].includes("application/pdf") && o[4]), out.map(o => `${o[0]} ${o[1]}`).join(", "));
    t.obtido = `Consulta realizada de ${dhBR(c.inicio)}: ` + out.map(o => `${o[0]} ${o[1]}, ${o[2]}, ${o[3].toLocaleString("pt-BR")} B, início %PDF-`).join("; ") + ".";
    t.arquivos = out.map(o => o[5]);
  });

C("CT-043", "RF09, RN14", "Bloqueio de receita e atestado fora das regras da RN14", "Partição de equivalência",
  "Consulta agendada retorna HTTP 422; consulta realizada sem prescrição e sem atestado retorna HTTP 404.", async t => {
    const ag = (await chamar("GET", "/consultas?status=AGENDADA", T.ana)).body[0];
    const a1 = await chamar("GET", `/consultas/${ag._id}/receita.pdf`, T.ana);
    const a2 = await chamar("GET", `/consultas/${ag._id}/atestado.pdf`, T.ana);
    const lista = (await chamar("GET", "/consultas?status=REALIZADA&ordem=desc", T.admin)).body.slice(0, 60);
    let sem = null;
    for (const c of lista) { const d = (await chamar("GET", `/consultas/${c._id}`, T.admin)).body; if (d.prontuario && !d.prontuario.prescricao.length && !d.prontuario.atestadoDias) { sem = d; break; } }
    const b1 = await chamar("GET", `/consultas/${sem._id}/receita.pdf`, T.admin);
    const b2 = await chamar("GET", `/consultas/${sem._id}/atestado.pdf`, T.admin);
    t.ok(a1.status === 422 && a2.status === 422, `agendada ${a1.status}/${a2.status}`); t.ok(b1.status === 404 && b2.status === 404, `realizada sem dados ${b1.status}/${b2.status}`);
    t.obtido = `Consulta AGENDADA: receita ${a1.status}, atestado ${a2.status}. Consulta REALIZADA sem prescrição e com 0 dias de atestado: receita ${b1.status}, atestado ${b2.status}.`;
  });

C("CT-044", "Permissões, RNF02", "Secretária não pode ver o prontuário no detalhe da consulta", "Tabela de decisão",
  "O campo prontuario não é retornado para a secretária.", async t => {
    const r = await chamar("GET", `/consultas/${ids.consultaAnaDocs}`, T.sec);
    t.ok(r.status === 200 && !r.body.prontuario, `prontuario ${r.body.prontuario ? "presente" : "ausente"}`);
    t.obtido = `GET /api/consultas/:id como secretária retornou ${r.status}${r.body.prontuario ? ` com o prontuário completo (diagnóstico "${r.body.prontuario.diagnostico}", ${r.body.prontuario.prescricao.length} item(ns) de prescrição)` : " sem prontuário"}.`;
  });

C("CT-045", "Permissões, RNF02", "Paciente não pode consultar agenda de outro paciente via query string", "Tabela de decisão",
  "Recusado com HTTP 403.", async t => {
    const carlos = (await chamar("GET", "/pacientes?busca=Carlos", T.sec)).body[0];
    const r = await chamar("GET", `/consultas?pacienteId=${carlos._id}`, T.ana);
    const deCarlos = Array.isArray(r.body) ? r.body.filter(c => c.paciente && c.paciente._id === carlos._id).length : 0;
    t.ok(r.status === 403, `status ${r.status}, ${deCarlos} consultas de Carlos`);
    t.obtido = `A paciente Ana enviou ?pacienteId com o id de Carlos Lima e recebeu ${r.status} com ${deCarlos} consultas dele.`;
  });

C("CT-046", "Permissões", "Secretária baixando PDFs e médico tentando agendar/confirmar/cancelar", "Tabela de decisão",
  "Todas as tentativas recusadas com HTTP 403.", async t => {
    const id = ids.consultaAnaDocs;
    const a = await chamar("GET", `/consultas/${id}/receita.pdf`, T.sec);
    const b = await chamar("GET", `/consultas/${id}/comprovante.pdf`, T.sec);
    const fut = (await chamar("GET", "/consultas?status=AGENDADA", T.helena)).body[0];
    const f = await novaFicha();
    const c = await agendar(T.helena, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "10:30")) });
    const d = await chamar("PATCH", `/consultas/${fut._id}/confirmar`, T.helena);
    const e = await chamar("PATCH", `/consultas/${fut._id}/cancelar`, { ...T.helena, corpo: { motivo: "x" } });
    const st = [a, b, c, d, e].map(x => x.status);
    t.ok(st.every(s => s === 403), st.join("/"));
    t.obtido = `Secretária: receita.pdf ${a.status}, comprovante.pdf ${b.status}. Dra. Helena: agendar ${c.status}, confirmar ${d.status}, cancelar ${e.status}.`;
  });

C("CT-047", "Permissões, RF15", "Permissões dos relatórios financeiro e de consultas por perfil", "Tabela de decisão",
  "Financeiro retorna 403 para secretária, médica e paciente; relatório de consultas retorna 403 para paciente e, para a médica, traz só as consultas dela.", async t => {
    const per = `inicio=${ymd(new Date(Date.now() - 60 * DIA))}&fim=${ymd(hoje0())}`;
    const f = [T.sec, T.helena, T.ana].map(q => q);
    const fs = []; for (const q of f) fs.push((await chamar("GET", `/relatorios/financeiro?${per}`, q)).status);
    const p = await chamar("GET", `/relatorios/consultas?${per}`, T.ana);
    const m = await chamar("GET", `/relatorios/consultas?${per}&medicoId=${ids.medRicardo}`, T.helena);
    const soHelena = m.body.consultas.every(c => c.medico && c.medico.nome === "Dra. Helena Costa");
    t.ok(fs.every(s => s === 403), `financeiro ${fs.join("/")}`); t.ok(p.status === 403, `consultas paciente ${p.status}`); t.ok(m.status === 200 && soHelena, `médica: ${m.body.total} consultas, só dela=${soHelena}`);
    t.obtido = `Financeiro: secretária ${fs[0]}, médica ${fs[1]}, paciente ${fs[2]}. Relatório de consultas: paciente ${p.status}; Dra. Helena passando o medicoId do Dr. Ricardo recebeu ${m.status} com ${m.body.total} consultas, ${soHelena ? "todas dela" : "incluindo de outro médico"}.`;
  });

C("CT-048", "RNF01, RNF02, RNF07", "Códigos HTTP padrão e mensagens sem exposição interna", "Partição de equivalência",
  "401 sem token ou com token inválido, 404 para ID malformado e 400 para JSON inválido, sem detalhes internos.", async t => {
    const a = await chamar("GET", "/medicos");
    const b = await chamar("GET", "/medicos", { token: "token-invalido", perfil: "token inválido" });
    const c = await chamar("GET", "/consultas/nao-e-um-objectid", T.admin);
    const d = await chamar("POST", "/auth/login", { cru: '{"email": "admin@medagenda.dev", "senha": ' });
    const vaza = [a, b, c, d].some(x => /stack|at .*\.js|Error:/i.test(JSON.stringify(x.body)));
    t.ok(a.status === 401 && b.status === 401 && c.status === 404 && d.status === 400 && !vaza, `${a.status}/${b.status}/${c.status}/${d.status}`);
    t.obtido = `Sem token: ${a.status} "${a.body.erro}". Token inválido: ${b.status} "${b.body.erro}". ID malformado: ${c.status} "${c.body.erro}". JSON quebrado: ${d.status} "${d.body.erro}". ${vaza ? "Houve" : "Nenhuma"} exposição de stack trace.`;
  });

C("CT-049", "RF10", "Painel inicial de cada perfil", "Partição de equivalência",
  "HTTP 200 para cada perfil, com os blocos do dia: admin (usuários, pacientes, consultas de hoje, receita do mês, agenda de hoje, a confirmar), secretária (agenda de hoje, a confirmar), médico (agenda de hoje, em atendimento, próximas) e paciente (próximas, histórico).", async t => {
    const esperado = { ADMIN: ["usuarios", "pacientes", "consultasHoje", "receitaMes", "agendaHoje", "aConfirmar"], SECRETARIA: ["agendaHoje", "aConfirmar"], MEDICO: ["agendaHoje", "emAtendimento", "proximas"], PACIENTE: ["proximas", "historico"] };
    const res = [];
    for (const q of [T.admin, T.sec, T.helena, T.ana]) {
      const r = await chamar("GET", "/dashboard", q);
      const faltam = esperado[r.body.perfil].filter(k => !(k in r.body));
      res.push([r.body.perfil, r.status, faltam]);
    }
    t.ok(res.every(([, s, f]) => s === 200 && !f.length), res.map(r => `${r[0]} ${r[1]}`).join(", "));
    t.obtido = res.map(([p, s, f]) => `${p}: ${s}, ${f.length ? `faltam ${f.join(", ")}` : "todos os blocos presentes"}`).join("; ") + ".";
  });

C("CT-050", "RF11, RN15", "Geração de notificação e marcação individual como lida", "Transição de estados",
  "Contagem sobe +1 após agendar e cai -1 após marcar como lida.", async t => {
    const ficha = await novaFicha(); const conta = await novaContaPaciente(ficha);
    const c0 = (await chamar("GET", "/notificacoes/contagem", conta)).body.naoLidas;
    await agendar(T.sec, { pacienteId: ficha._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "11:00")) });
    const c1 = (await chamar("GET", "/notificacoes/contagem", conta)).body.naoLidas;
    const n = (await chamar("GET", "/notificacoes", conta)).body[0];
    const m = await chamar("PATCH", `/notificacoes/${n._id}/lida`, conta);
    const c2 = (await chamar("GET", "/notificacoes/contagem", conta)).body.naoLidas;
    t.ok(c1 === c0 + 1 && c2 === c1 - 1 && m.status === 200, `${c0} -> ${c1} -> ${c2}`);
    t.obtido = `Não lidas: ${c0} antes; ${c1} depois de agendar ("${n.titulo}"); ${c2} depois de marcar como lida (${m.status}).`;
  });

C("CT-051", "RF11, RN15", "Marcar todas como lidas com mais de 10 notificações pendentes", "Análise de valor limite",
  "Todas as notificações marcadas como lidas e contador zerado imediatamente.", async t => {
    const c0 = (await chamar("GET", "/notificacoes/contagem", T.ana)).body.naoLidas;
    const r = await chamar("PATCH", "/notificacoes/lidas", T.ana);
    const c1 = (await chamar("GET", "/notificacoes/contagem", T.ana)).body.naoLidas;
    t.ok(c1 === 0, `restaram ${c1}`);
    t.obtido = `Com ${c0} notificações não lidas, "marcar todas" retornou ${r.status} com ${r.body.marcadas} marcadas; restaram ${c1} não lidas.`;
  });

C("CT-052", "RF12, RN15", "Lembrete automático de 24h não deve rodar para consulta cancelada", "Tabela de decisão",
  "Nenhum lembrete gerado para a consulta cancelada.", async t => {
    const ficha = await novaFicha(); const conta = await novaContaPaciente(ficha);
    const ini = em(proximoDia("helena", 1), "08:50");
    const a = await agendar(T.sec, { pacienteId: ficha._id, medicoId: ids.medHelena, inicio: iso(ini) });
    const c = await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-052" } });
    const saida = docker(["exec", "-T", "api", "node", "-e",
      "const m=require('mongoose');const {MONGO_URL}=require('./src/config');const {enviarLembretes}=require('./src/services/notificacoes');m.connect(MONGO_URL).then(enviarLembretes).then(n=>{console.log(n);return m.disconnect()})"]).trim();
    caso.chamadas.push({ hora: horaBR(Date.now()), metodo: "docker exec", rota: "enviarLembretes()", perfil: "rotina da API", status: "ok", resposta: `${saida} lembrete(s) gerado(s)` });
    const ns = (await chamar("GET", "/notificacoes", conta)).body;
    const lemb = ns.filter(n => n.tipo === "LEMBRETE" && n.consulta === a.body._id);
    t.ok(lemb.length === 0, `${lemb.length} lembrete(s) da consulta cancelada`);
    t.obtido = `Consulta de ${dhBR(ini)} criada (${a.status}) e cancelada (${c.status}). Ao rodar enviarLembretes(), o paciente recebeu ${lemb.length} lembrete(s) dessa consulta cancelada${lemb[0] ? `: "${lemb[0].mensagem}"` : ""}.`;
  });

C("CT-053", "RF13, RN18", "Assistente virtual reconhece sinais de urgência em qualquer grafia", "Partição de equivalência",
  "As cinco mensagens recebem a orientação de ligar para o SAMU (192).", async t => {
    const msgs = ["estou com dor no peito", "DOR NO PEITO", "FALTA DE AR", "tive convulsao", "DESMAIO"];
    const res = [];
    for (const m of msgs) { const r = await chamar("POST", "/chat", { ...T.ana, corpo: { mensagem: m } }); res.push([m, r.body.texto.includes("192")]); }
    t.ok(res.every(r => r[1]), res.map(r => `${r[0]}: ${r[1] ? "SAMU" : "sem SAMU"}`).join("; "));
    t.obtido = res.map(([m, ok]) => `"${m}": ${ok ? "orientou SAMU (192)" : "não orientou SAMU"}`).join("; ") + ".";
  });

C("CT-054", "RF13, RN18", "Assistente não indica remédio e informa a próxima consulta mais cedo", "Partição de equivalência",
  "Recusa indicar medicamento e informa a consulta ativa com a data mais próxima.", async t => {
    const a = await chamar("POST", "/chat", { ...T.ana, corpo: { mensagem: "qual remédio tomo para dor de cabeça?" } });
    const b = await chamar("POST", "/chat", { ...T.ana, corpo: { mensagem: "quando é minha próxima consulta?" } });
    const ativas = (await chamar("GET", "/consultas", T.ana)).body.filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > new Date());
    const maisCedo = ativas.sort((x, y) => new Date(x.inicio) - new Date(y.inicio))[0];
    const esperadoTxt = dhBR(maisCedo.inicio).replace(",", "");
    const recusou = a.body.texto.includes("Não posso");
    const certo = b.body.texto.replace(",", "").includes(esperadoTxt);
    t.ok(recusou, "recusou medicamento"); t.ok(certo, `informou "${b.body.texto}"`);
    t.obtido = `Sobre remédio: "${a.body.texto.slice(0, 90)}…". Sobre a próxima consulta: "${b.body.texto}". A consulta ativa mais próxima da Ana é ${dhBR(maisCedo.inicio)}.`;
  });

C("CT-055", "RF15, RN16", "Relatório de consultas inclui o dia final e calcula taxa de faltas", "Análise de valor limite",
  "Dia final incluído na contagem e taxa de faltas igual a faltas ÷ (realizadas + faltas).", async t => {
    const h = ymd(hoje0());
    const doDia = (await chamar("GET", `/consultas?data=${h}`, T.admin)).body.length;
    const r1 = await chamar("GET", `/relatorios/consultas?inicio=${h}&fim=${h}`, T.admin);
    const r2 = await chamar("GET", `/relatorios/consultas?inicio=${ymd(new Date(Date.now() - 60 * DIA))}&fim=${h}`, T.admin);
    const s = r2.body.porStatus, formula = s.FALTOU / (s.REALIZADA + s.FALTOU);
    const pct = v => (v * 100).toFixed(2).replace(".", ",") + "%";
    t.ok(r1.body.total === doDia, `hoje: relatório ${r1.body.total} x ${doDia} consultas`); t.ok(Math.abs(r2.body.taxaFaltas - formula) < 1e-9, `taxa ${pct(r2.body.taxaFaltas)} x ${pct(formula)}`);
    t.obtido = `Relatório de ${dataBR(hoje0())} a ${dataBR(hoje0())}: ${r1.body.total} consultas, mas a agenda do dia tem ${doDia}. Últimos 60 dias: taxaFaltas ${pct(r2.body.taxaFaltas)} (${s.FALTOU}/${r2.body.total}), quando a RN16 dá ${pct(formula)} (${s.FALTOU}/${s.REALIZADA + s.FALTOU}).`;
  });

C("CT-056", "RF15, RN17, RN19", "Relatório financeiro soma só realizadas, limita 1 ano e PDF em Brasília", "Análise de valor limite",
  "Soma apenas consultas realizadas, recusa período maior que 1 ano (400) e exibe horários no fuso de Brasília.", async t => {
    const ini = new Date(Date.now() - 60 * DIA); ini.setHours(0, 0, 0, 0);
    const per = `inicio=${ymd(ini)}&fim=${ymd(hoje0())}`;
    const f = await chamar("GET", `/relatorios/financeiro?${per}`, T.admin);
    const real = (await chamar("GET", "/consultas?status=REALIZADA", T.admin)).body.filter(c => new Date(c.inicio) >= ini && new Date(c.inicio) < hoje0());
    const soma = real.reduce((a, c) => a + c.valor, 0);
    const ano = await chamar("GET", `/relatorios/financeiro?inicio=${ymd(new Date(Date.now() - 367 * DIA))}&fim=${ymd(hoje0())}`, T.admin);
    const pdfF = await chamar("GET", `/relatorios/financeiro.pdf?${per}`, T.admin);
    const pdfC = await chamar("GET", `/relatorios/consultas.pdf?${per}`, T.admin);
    const arq = salvarPdf("CT-056-relatorio-consultas.pdf", pdfC); salvarPdf("CT-056-relatorio-financeiro.pdf", pdfF);
    const txt = textoPdf(join(PASTA_PDF, "CT-056-relatorio-consultas.pdf"));
    const ex = (await chamar("GET", `/relatorios/consultas?${per}`, T.admin)).body.consultas[0];
    const d = new Date(ex.inicio);
    const br = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const utc = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
    const noPdf = txt.includes(br) ? "Brasília" : txt.includes(utc) ? "UTC (3 horas a mais)" : "não identificado";
    const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    t.ok(f.body.atendimentos === real.length && f.body.receita === soma, `${f.body.atendimentos} x ${real.length}`); t.ok(ano.status === 400, `1 ano ${ano.status}`); t.ok(noPdf === "Brasília", `PDF em ${noPdf}`);
    t.obtido = `Últimos 60 dias: o relatório somou ${f.body.atendimentos} atendimentos e ${brl(f.body.receita)}, mas havia ${real.length} consultas realizadas (${brl(soma)}). Período de 367 dias: ${ano.status}. PDF financeiro ${pdfF.status}; no PDF de consultas, a consulta de ${dhBR(ex.inicio)} aparece como ${noPdf === "UTC (3 horas a mais)" ? `"${utc}"` : `"${br}"`} (${noPdf}).`;
    t.arquivos = [arq, "testes/casos/evidencias/pdfs/CT-056-relatorio-financeiro.pdf"];
  });

C("CT-057", "RNF06", "Requisições simultâneas (duplo clique) não duplicam consulta", "Partição de equivalência",
  "Apenas uma consulta criada (201) e a segunda recusada por conflito (409).", async t => {
    const f = await novaFicha(); const d = diaLivre("helena"); const ini = iso(em(d, "14:30"));
    const [a, b] = await Promise.all([agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: ini }), agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: ini })]);
    const n = (await chamar("GET", `/consultas?medicoId=${ids.medHelena}&data=${ymd(d)}`, T.sec)).body.filter(c => c.inicio === ini && c.status !== "CANCELADA").length;
    t.ok([a.status, b.status].sort().join() === "201,409" && n === 1, `${a.status}/${b.status}, ${n} gravada(s)`);
    t.obtido = `Duas requisições simultâneas para ${dataBR(d)} às 14:30: ${a.status} e ${b.status}; ${n} consulta(s) gravada(s) nesse horário.`;
  });

C("CT-060", "RF04, RNF03", "Desempenho com 50 usuários simultâneos nas rotas do RNF03", "Teste de carga (JMeter)",
  "p95 abaixo de 800 ms e taxa de erros abaixo de 1% nas duas rotas.", async t => {
    t.naoExecutado = "Executado pelo JMeter (capítulo 3); os números vêm de testes/jmeter/resultados/carga.jtl.";
  });

// ---------------------------------------------------------------- casos novos de cobertura (CT-101 em diante)
C("CT-101", "RF02", "Admin edita os dados de uma conta", "Partição de equivalência",
  "HTTP 200 e os novos nome e telefone gravados na conta.", async t => {
    const email = `edit.${sufixo()}@medagenda.dev`;
    const c = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Conta Para Editar", email, senha: "Senha@2026", perfil: "SECRETARIA" } });
    const r = await chamar("PUT", `/usuarios/${c.body._id}`, { ...T.admin, corpo: { nome: "Conta Editada", telefone: "(83) 98888-7777" } });
    const l = (await chamar("GET", "/usuarios?perfil=SECRETARIA", T.admin)).body.find(u => u._id === c.body._id);
    t.ok(r.status === 200 && l.nome === "Conta Editada" && l.telefone === "(83) 98888-7777", `${r.status} ${l.nome}`);
    t.obtido = `PUT /api/usuarios/:id retornou ${r.status}; a conta ficou com nome "${l.nome}" e telefone "${l.telefone}".`;
  });

C("CT-102", "RF03, RN05", "Recepção edita a ficha do paciente e a edição valida o CPF", "Partição de equivalência",
  "Edição válida retorna HTTP 200 com os dados gravados; CPF inválido na edição retorna HTTP 400.", async t => {
    const f = await novaFicha("Ficha Para Editar");
    const a = await chamar("PUT", `/pacientes/${f._id}`, { ...T.sec, corpo: { telefone: "(83) 97777-6666", alergias: "Látex" } });
    const b = await chamar("PUT", `/pacientes/${f._id}`, { ...T.sec, corpo: { cpf: "111" } });
    t.ok(a.status === 200 && a.body.alergias === "Látex", `edição ${a.status}`); t.ok(b.status === 400, `CPF ${b.status}`);
    t.obtido = `Edição de telefone e alergias: ${a.status} (alergias "${a.body.alergias}"). Edição com CPF "111": ${b.status}.`;
  });

C("CT-103", "RF07", "Cancelamento pela recepção sem informar o motivo", "Partição de equivalência",
  "Recusado com HTTP 400, pedindo o motivo (RF07: cancelar informando o motivo).", async t => {
    const f = await novaFicha();
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medHelena, inicio: iso(em(diaLivre("helena"), "09:00")) });
    const c = await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...T.sec, corpo: {} });
    t.ok(c.status === 400, `status ${c.status}`);
    t.obtido = `PATCH /cancelar sem motivo retornou ${c.status}${c.body.status ? `, status ${c.body.status}, motivo gravado "${c.body.motivoCancelamento}"` : ""}.`;
  }, { defeitoNovo: { sev: "Média", pri: "Média", causa: "routes/consultas.js: o cancelamento aceita motivo vazio (motivoCancelamento recebe \"\")." } });

C("CT-104", "RF08, RN13, RN14", "Receita traz a lista de medicamentos com posologia e os dados do médico", "Partição de equivalência",
  "PDF da receita com cabeçalho da clínica, nome e CPF do paciente, cada medicamento com a posologia, nome e CRM do médico.", async t => {
    const c = await consultaEmAtendimento();
    await chamar("PUT", `/consultas/${c.id}/prontuario`, { ...T.helena, corpo: { diagnostico: "Faringite", prescricao: [{ medicamento: "Ibuprofeno 400 mg", posologia: "1 comprimido de 8/8 h por 3 dias" }, { medicamento: "Soro fisiológico 0,9%", posologia: "Gargarejo 3 vezes ao dia" }], atestadoDias: 2 } });
    await chamar("PATCH", `/consultas/${c.id}/finalizar`, T.helena);
    const conta = await novaContaPaciente(c.ficha);
    const r = await chamar("GET", `/consultas/${c.id}/receita.pdf`, conta);
    const arq = salvarPdf("CT-104-receita.pdf", r);
    const txt = textoPdf(join(PASTA_PDF, "CT-104-receita.pdf")).replace(/\s+/g, " ");
    const itens = { "cabeçalho Clínica MedAgenda": txt.includes("Clínica MedAgenda"), [`paciente ${c.ficha.nome}`]: txt.includes(c.ficha.nome), "CPF": txt.includes(c.ficha.cpf), "Ibuprofeno + posologia": txt.includes("Ibuprofeno 400 mg") && txt.includes("1 comprimido de 8/8 h por 3 dias"), "Soro + posologia": txt.includes("Gargarejo 3 vezes ao dia"), "Dra. Helena Costa": txt.includes("Dra. Helena Costa"), "CRM/PB 10234": txt.includes("CRM/PB 10234") };
    t.ok(r.status === 200 && Object.values(itens).every(Boolean), Object.entries(itens).filter(([, v]) => !v).map(([k]) => "falta " + k).join("; ") || "todos presentes");
    t.obtido = `receita.pdf ${r.status}; conferido no texto do PDF: ${Object.entries(itens).map(([k, v]) => `${k} ${v ? "presente" : "AUSENTE"}`).join("; ")}.`;
    t.arquivos = [arq]; ids.consultaCT064 = c.id; tokens.contaCT064 = conta;
  });

C("CT-105", "RN14, RN19", "Atestado e comprovante: conteúdo, data dd/mm/aaaa hh:mm e valor em reais", "Partição de equivalência",
  "Atestado com cabeçalho, paciente, dias de afastamento, nome e CRM do médico; comprovante com data no formato dd/mm/aaaa hh:mm e valor no formato R$ 200,00.", async t => {
    const conta = tokens.contaCT064, id = ids.consultaCT064;
    const a = await chamar("GET", `/consultas/${id}/atestado.pdf`, conta); const arqA = salvarPdf("CT-105-atestado.pdf", a);
    const c = await chamar("GET", `/consultas/${id}/comprovante.pdf`, conta); const arqC = salvarPdf("CT-105-comprovante.pdf", c);
    const ta = textoPdf(join(PASTA_PDF, "CT-105-atestado.pdf")).replace(/\s+/g, " ");
    const tc = textoPdf(join(PASTA_PDF, "CT-105-comprovante.pdf")).replace(/\s+/g, " ");
    const data = (tc.match(/Data da consulta: ([^ ]+ [^ ]+)/) || [])[1] || "";
    const valor = (tc.match(/Valor: (R\$\s?[\d.,]+)/) || [])[1] || "";
    const okA = ta.includes("Clínica MedAgenda") && ta.includes("2 dia(s)") && ta.includes("CRM/PB 10234") && ta.includes("Dra. Helena Costa");
    const okData = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(data);
    const okValor = /^R\$\s?200,00$/.test(valor);
    t.ok(okA, "conteúdo do atestado"); t.ok(okData, `data "${data}"`); t.ok(okValor, `valor "${valor}"`);
    t.obtido = `atestado.pdf ${a.status}: ${okA ? "cabeçalho, paciente, 2 dia(s), nome e CRM presentes" : "conteúdo incompleto"}. comprovante.pdf ${c.status}: data impressa "${data}" (${okData ? "no formato" : "fora do formato"} dd/mm/aaaa hh:mm); valor "${valor}".`;
    t.arquivos = [arqA, arqC];
  }, { defeitoNovo: { sev: "Baixa", pri: "Baixa", causa: "services/notificacoes.js: fmt usa toLocaleString com dateStyle/timeStyle, que imprime \"dd/mm/aaaa, hh:mm\" (com vírgula), usado nos PDFs e nas notificações." } });

C("CT-106", "RF11, RN15", "Notificações dos eventos confirmada, cancelada e realizada, e aviso ao médico", "Tabela de decisão",
  "Paciente recebe aviso de agendada, confirmada, cancelada e realizada; médico recebe aviso de agendada e cancelada na sua agenda.", async t => {
    const ficha = await novaFicha(); const conta = await novaContaPaciente(ficha);
    const medAntes = (await chamar("GET", "/notificacoes", T.ricardo)).body.length;
    const d = diaLivre("ricardo");
    const a = await agendar(T.sec, { pacienteId: ficha._id, medicoId: ids.medRicardo, inicio: iso(em(d, "10:00")) });
    await chamar("PATCH", `/consultas/${a.body._id}/confirmar`, T.sec);
    await chamar("PATCH", `/consultas/${a.body._id}/cancelar`, { ...T.sec, corpo: { motivo: "Teste CT-106" } });
    const b = await agendar(T.sec, { pacienteId: ficha._id, medicoId: ids.medRicardo, inicio: iso(em(d, "11:20")) });
    await chamar("PATCH", `/consultas/${b.body._id}/confirmar`, T.sec);
    await chamar("PATCH", `/consultas/${b.body._id}/iniciar`, T.ricardo);
    await chamar("PUT", `/consultas/${b.body._id}/prontuario`, { ...T.ricardo, corpo: { diagnostico: "Sem alterações" } });
    await chamar("PATCH", `/consultas/${b.body._id}/finalizar`, T.ricardo);
    const tit = (await chamar("GET", "/notificacoes", conta)).body.map(n => n.titulo);
    const med = (await chamar("GET", "/notificacoes", T.ricardo)).body.slice(0, (await chamar("GET", "/notificacoes", T.ricardo)).body.length - medAntes).map(n => n.titulo);
    const pac = ["Consulta agendada", "Consulta confirmada", "Consulta cancelada", "Atendimento concluído"].map(x => [x, tit.includes(x)]);
    const doMed = ["Nova consulta na agenda", "Consulta cancelada"].map(x => [x, med.includes(x)]);
    t.ok(pac.every(x => x[1]) && doMed.every(x => x[1]), "eventos");
    t.obtido = `Paciente recebeu: ${tit.join(", ")}. Dr. Ricardo recebeu: ${med.join(", ")}.`;
  });

C("CT-107", "RF02, RN03", "Senha sem letra minúscula e senha sem número são recusadas", "Partição de equivalência",
  "As duas recusadas com HTTP 400.", async t => {
    const a = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Sem Minuscula", email: `smi.${sufixo()}@medagenda.dev`, senha: "ABCDEF12", perfil: "SECRETARIA" } });
    const b = await chamar("POST", "/usuarios", { ...T.admin, corpo: { nome: "Sem Numero", email: `snu.${sufixo()}@medagenda.dev`, senha: "Abcdefgh", perfil: "SECRETARIA" } });
    t.ok(a.status === 400 && b.status === 400, `${a.status}/${b.status}`);
    t.obtido = `Senha "ABCDEF12" (sem minúscula): ${a.status}. Senha "Abcdefgh" (sem número): ${b.status}.`;
  });

C("CT-108", "RF03, RN05", "Data de nascimento igual a hoje é aceita (borda da regra)", "Análise de valor limite",
  "Aceito com HTTP 201.", async t => {
    const r = await chamar("POST", "/pacientes", { ...T.sec, corpo: { nome: "Recem Nascido", cpf: cpf(), dataNascimento: ymd(hoje0()) } });
    t.ok(r.status === 201, `status ${r.status}`);
    t.obtido = `Ficha com nascimento em ${dataBR(em(hoje0(), "12:00"))} (hoje): ${r.status}.`;
  });

C("CT-109", "RF13, RN18", "Assistente: \"sangramento\" e assuntos administrativos (médicos, documentos, convênios)", "Partição de equivalência",
  "\"estou com sangramento\" orienta SAMU (192); perguntas sobre médicos, documentos e convênios recebem resposta administrativa, sem diagnóstico.", async t => {
    const m = [["estou com sangramento", "192"], ["quais médicos atendem?", "Nossos médicos"], ["como pego meu atestado?", "PDF"], ["vocês aceitam convênio?", "convênios"]];
    const res = [];
    for (const [msg, chave] of m) { const r = await chamar("POST", "/chat", { ...T.ana, corpo: { mensagem: msg } }); res.push([msg, r.body.texto.includes(chave), r.body.texto]); }
    t.ok(res.every(r => r[1]), res.filter(r => !r[1]).map(r => r[0]).join("; ") || "ok");
    t.obtido = res.map(([m, ok, txt]) => `"${m}": ${ok ? "ok" : "inesperado"} ("${txt.slice(0, 70)}…")`).join("; ") + ".";
  });

C("CT-110", "RNF01, RNF02", "Sessão expirada retorna 401 e o token dura 8 horas", "Análise de valor limite",
  "Token vencido recusado com HTTP 401 (\"Sessão expirada\").", async t => {
    const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
    const agora = Math.floor(Date.now() / 1000);
    const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: ids.admin, perfil: "ADMIN", nome: "Administrador do Sistema", iat: agora - 8 * 3600 - 60, exp: agora - 60 })}`;
    const tok = `${corpo}.${createHmac("sha256", "troque-este-segredo").update(corpo).digest("base64url")}`;
    const r = await chamar("GET", "/medicos", { token: tok, perfil: "ADMIN com token emitido há 8h01" });
    t.ok(r.status === 401, `status ${r.status}`);
    t.obtido = `Token do admin emitido há 8h01 (vencido há 1 min): ${r.status} "${r.body.erro}".`;
    t.nota = "O token vencido foi assinado com o segredo de teste definido no docker-compose.yml (JWT_SECRET), sem alterar a aplicação.";
  });

C("CT-111", "RNF02", "Senhas guardadas apenas como hash no banco", "Partição de equivalência",
  "Campo senhaHash com hash bcrypt em todas as contas, sem campo de senha em texto puro.", async t => {
    const out = execFileSync("docker", ["compose", "-p", PROJETO, "exec", "-T", "mongo", "mongosh", "medagenda", "--quiet", "--eval",
      "const u=db.usuarios.find({}, {senhaHash:1, senha:1}).toArray(); print(JSON.stringify({total:u.length, bcrypt:u.filter(x=>/^\\$2[aby]\\$10\\$/.test(x.senhaHash)).length, textoPuro:u.filter(x=>x.senha!==undefined).length}))"], { cwd: COMPOSE, encoding: "utf8" }).trim();
    caso.chamadas.push({ hora: horaBR(Date.now()), metodo: "mongosh", rota: "db.usuarios.find({}, {senhaHash, senha})", perfil: "banco (somente leitura)", status: "ok", resposta: out });
    const r = JSON.parse(out.split("\n").pop());
    t.ok(r.bcrypt === r.total && r.textoPuro === 0, out);
    t.obtido = `Das ${r.total} contas no banco, ${r.bcrypt} têm senhaHash no formato bcrypt ($2…$10$) e ${r.textoPuro} têm campo de senha em texto puro.`;
  });

C("CT-112", "RF08, RN11, Permissões", "Outro médico não pode iniciar o atendimento", "Tabela de decisão",
  "Recusado com HTTP 403.", async t => {
    const f = await novaFicha();
    const a = await agendar(T.sec, { pacienteId: f._id, medicoId: ids.medRicardo, inicio: iso(em(diaLivre("ricardo"), "14:00")) });
    await chamar("PATCH", `/consultas/${a.body._id}/confirmar`, T.sec);
    const r = await chamar("PATCH", `/consultas/${a.body._id}/iniciar`, T.helena);
    t.ok(r.status === 403, `status ${r.status}`);
    t.obtido = `Consulta confirmada do Dr. Ricardo; a Dra. Helena tentou iniciar e recebeu ${r.status} "${r.body.erro}".`;
  });

C("CT-113", "RF15, RN17, RN19", "PDF do relatório financeiro apresenta os mesmos números da tela", "Partição de equivalência",
  "Receita total, atendimentos e ticket médio do PDF iguais aos da tela, com valores no formato R$ 0.000,00.", async t => {
    const per = `inicio=${ymd(new Date(Date.now() - 30 * DIA))}&fim=${ymd(hoje0())}`;
    const j = (await chamar("GET", `/relatorios/financeiro?${per}`, T.admin)).body;
    const p = await chamar("GET", `/relatorios/financeiro.pdf?${per}`, T.admin);
    const arq = salvarPdf("CT-113-financeiro.pdf", p);
    const txt = textoPdf(join(PASTA_PDF, "CT-113-financeiro.pdf")).replace(/\s+/g, " ");
    const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
    const itens = { receita: txt.includes(brl(j.receita)), atendimentos: txt.includes(`Atendimentos: ${j.atendimentos}`), ticket: txt.includes(brl(j.ticketMedio)) };
    t.ok(Object.values(itens).every(Boolean), JSON.stringify(itens));
    t.obtido = `Tela: receita ${brl(j.receita)}, ${j.atendimentos} atendimentos, ticket ${brl(j.ticketMedio)}. No PDF: receita ${itens.receita ? "igual" : "diferente"}, atendimentos ${itens.atendimentos ? "igual" : "diferente"}, ticket ${itens.ticket ? "igual" : "diferente"}.`;
    t.arquivos = [arq];
  });

C("CT-114", "RF15, RN16", "Relatório de consultas: taxa de cancelamento e totais por médico", "Partição de equivalência",
  "Taxa de cancelamento = canceladas ÷ total; a soma dos totais por médico é igual ao total do período.", async t => {
    const r = (await chamar("GET", `/relatorios/consultas?inicio=${ymd(new Date(Date.now() - 60 * DIA))}&fim=${ymd(hoje0())}`, T.admin)).body;
    const soma = r.porMedico.reduce((a, m) => a + m.total, 0);
    const taxa = r.porStatus.CANCELADA / r.total;
    t.ok(Math.abs(r.taxaCancelamento - taxa) < 1e-9 && soma === r.total, `${r.taxaCancelamento} ${taxa} ${soma}/${r.total}`);
    t.obtido = `Total ${r.total}; canceladas ${r.porStatus.CANCELADA}; taxa de cancelamento ${(r.taxaCancelamento * 100).toFixed(2).replace(".", ",")}% (fórmula: ${(taxa * 100).toFixed(2).replace(".", ",")}%); soma por médico ${soma} (${r.porMedico.map(m => `${m.medico} ${m.total}`).join(", ")}).`;
  });

C("CT-115", "RF14", "Usuário altera o próprio nome e telefone em Meu perfil", "Partição de equivalência",
  "HTTP 200 e os novos dados gravados; telefone fora do formato retorna HTTP 400.", async t => {
    const ficha = await novaFicha(); const conta = await novaContaPaciente(ficha);
    const a = await chamar("PUT", "/perfil", { ...conta, corpo: { nome: "Nome Alterado Pelo Paciente", telefone: "(83) 96666-5555" } });
    const b = await chamar("PUT", "/perfil", { ...conta, corpo: { telefone: "12345" } });
    const g = await chamar("GET", "/perfil", conta);
    t.ok(a.status === 200 && g.body.nome === "Nome Alterado Pelo Paciente" && g.body.telefone === "(83) 96666-5555", `alteração ${a.status}`); t.ok(b.status === 400, `telefone inválido ${b.status}`);
    t.obtido = `Alteração de nome e telefone: ${a.status} (gravado "${g.body.nome}", "${g.body.telefone}"). Telefone "12345": ${b.status}.`;
  });

// ---------------------------------------------------------------- execução
async function main() {
  const inicio = new Date();
  const sistema = { saude: null, seed: null };
  sistema.seed = seed();
  sistema.saude = (await chamar("GET", "/saude")).status;
  for (const k of ["admin", "helena", "ricardo", "marina", "joana", "ana"]) await login(k);
  const meds = (await chamar("GET", "/medicos", { token: tokens.admin })).body;
  ids.medHelena = meds.find(m => m.nome.includes("Helena"))._id; ids.medRicardo = meds.find(m => m.nome.includes("Ricardo"))._id; ids.medMarina = meds.find(m => m.nome.includes("Marina"))._id;

  const saida = [];
  for (const c of casos) {
    if (SO_CASOS.length && !SO_CASOS.includes(c.id)) continue;
    caso = { id: c.id, requisito: c.requisito, titulo: c.titulo, tecnica: c.tecnica, esperado: c.esperado, inicio: horaBR(Date.now()), chamadas: [], verificacoes: [] };
    const t = { ok: (cond, d) => caso.verificacoes.push({ ok: Boolean(cond), detalhe: d }) };
    try { await c.fn(t); }
    catch (e) { caso.erro = e.message; }
    caso.fim = horaBR(Date.now());
    if (t.naoExecutado) { caso.situacao = "Não executado nesta rodada"; caso.obtido = t.naoExecutado; }
    else if (caso.erro) { caso.situacao = "Erro de execução"; caso.obtido = caso.erro; }
    else { caso.situacao = caso.verificacoes.every(v => v.ok) ? "Passou" : "Falhou"; caso.obtido = t.obtido; }
    if (t.nota) caso.nota = t.nota;
    if (t.arquivos) caso.arquivos = t.arquivos;
    if (c.defeitoNovo && caso.situacao === "Falhou") caso.defeitoNovo = c.defeitoNovo;
    saida.push(caso);
    console.log(`${caso.id} ${caso.situacao.padEnd(26)} ${caso.titulo}`);
  }
  caso = null;
  const resumo = saida.reduce((a, c) => (a[c.situacao] = (a[c.situacao] || 0) + 1, a), {});
  const relatorio = {
    projeto: "MedAgenda · Testes de Software 2026.2",
    rodada: { inicio: horaBR(inicio), fim: horaBR(Date.now()), executor: process.env.EXECUTOR || "Felipe Renan (execução automatizada via script)", maquina: process.env.MAQUINA || "", api: API, seed: sistema.seed, saude: sistema.saude, node: process.version },
    resumo, casos: saida,
  };
  writeFileSync(join(AQUI, arg("--saida") || "evidencias_casos_teste.json"), JSON.stringify(relatorio, null, 2));
  console.log("\nResumo:", resumo);
}
main().catch(e => { console.error(e); process.exit(1); });
