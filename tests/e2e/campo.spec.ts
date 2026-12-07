import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expectHealthy, login, tag } from "./helpers";

// Ensaios em campo, de ponta a ponta, contra o Supabase LOCAL com o seed “Meraki Soja 2026–2027”.
// A leitura por foto roda no modo simulado (sem OPENAI_API_KEY no ambiente local): nada sai da máquina.
config({ path: ".env.local" });
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
test.skip(!/127\.0\.0\.1|localhost/.test(URL ?? ""), "somente Supabase local");
test.describe.configure({ mode: "serial" });

let EXP = "";
let R4 = "";
// PNG 1×1 válido (a leitura simulada não depende do conteúdo da imagem)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// arquivos reais em disco: upload por buffer falha no Chromium/Windows (NotReadableError ao ler o File)
function arquivo(nome: string, conteudo: string | Buffer) {
  const dir = path.join("test-results", "fixtures-campo");
  mkdirSync(dir, { recursive: true });
  const p = path.join(dir, nome);
  writeFileSync(p, conteudo);
  return p;
}

const admin = () => createClient(URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
let VISITA_TMP = { schedule: "", org: "" };

// A leitura por foto grava em uma visita TEMPORÁRIA (estádio R5), removida ao final: o seed do ensaio fica intacto.
test.beforeAll(async () => {
  const sb = admin();
  const { data: e } = await sb.from("experiments").select("id, organization_id").like("titulo", "Meraki Soja 2026%").single();
  EXP = e!.id;
  const { data: soja } = await sb.from("cultures").select("id").is("organization_id", null).eq("codigo", "soja").single();
  const { data: st } = await sb.from("stage_templates").select("id").eq("culture_id", soja!.id).eq("codigo", "R5").single();
  const { data: vis } = await sb.from("visit_schedules").insert({ organization_id: e!.organization_id, titulo: `E2E OCR ${tag()}`, data_hora: new Date().toISOString(), status: "realizada", is_demo: true }).select("id").single();
  await sb.from("visit_schedule_experiments").insert({ visit_id: vis!.id, experiment_id: EXP, organization_id: e!.organization_id });
  const { data: rec, error } = await sb
    .from("visit_records")
    .insert({ organization_id: e!.organization_id, visit_id: vis!.id, experiment_id: EXP, stage_template_id: st!.id, etapa_atual: "R5", dae_real: 80, is_demo: true })
    .select("id")
    .single();
  if (error) throw error;
  R4 = rec!.id;
  VISITA_TMP = { schedule: vis!.id, org: e!.organization_id };
});

test.afterAll(async () => {
  if (!R4) return;
  const sb = admin();
  await sb.from("files").delete().eq("visit_record_id", R4);
  await sb.from("visit_records").delete().eq("id", R4); // avaliações e decisão saem em cascata
  await sb.from("field_sheet_scans").delete().eq("experiment_id", EXP).is("visit_record_id", null);
  if (VISITA_TMP.schedule) await sb.from("visit_schedules").delete().eq("id", VISITA_TMP.schedule);
});

test("assistente em 3 passos cria o ensaio e importa parcelas por planilha", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, "coordenacao");
  await page.goto("/app/experimentos/novo-ensaio");
  await expectHealthy(page);
  const titulo = `E2E ensaio ${tag()}`;
  await page.getByLabel(/^Título do ensaio/).fill(titulo);
  await page.getByLabel(/^Cultura/).selectOption({ label: "Soja" });
  await page.getByLabel(/^Talhão/).fill("T-E2E");
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.getByLabel("Descrição do tratamento 1").fill("Testemunha");
  await page.getByLabel("Descrição do tratamento 2").fill("Fungicida X");
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.getByRole("button", { name: /Criar ensaio com \d+ parcelas/ }).click();
  await page.waitForURL(/\/campo(\?|$)/);
  await expectHealthy(page);
  await expect(page.getByText(/linha do tempo/i).first()).toBeVisible();

  // importação de parcelas: prévia com validação e gravação em lote
  await page.goto(page.url().replace(/\/campo.*$/, "/campo/parcelas"));
  const csv = "parcela,bloco,tratamento_codigo,tratamento_descricao,testemunha\n901,9,T9,Bioestimulante E2E,nao\n902,9,T1,Testemunha,sim\n";
  await page.locator('input[type="file"]').first().setInputFiles(arquivo("parcelas.csv", csv));
  await expect(page.getByText(/Prévia:/)).toBeVisible();
  await page.getByRole("button", { name: "Gravar parcelas e tratamentos" }).click();
  await expect(page.getByRole("status").or(page.getByRole("alert")).filter({ hasText: /parcela/i }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("cell", { name: "901" }).or(page.locator('input[value="901"]')).first()).toBeVisible();
});

test("foto do caderno (leitura simulada) → revisão com destaques → Confirmar e Salvar na Visita", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, "coordenacao");
  await page.goto(`/app/experimentos/${EXP}/campo/visita/${R4}/escanear`);
  await expectHealthy(page);
  await page.locator('input[type="file"][capture]').setInputFiles(arquivo("ficha.png", PNG));
  await expect(page.getByText(/simulad/i).first()).toBeVisible({ timeout: 60_000 });
  // destaques: baixa confiança, vazio e parcela desconhecida (linhas 3, 5 e 7 da leitura simulada)
  await expect(page.getByText(/\d+ linha\(s\) para conferir/)).toBeVisible();
  expect(await page.locator('table [aria-invalid="true"]').count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByLabel("Parcela da linha 7")).toHaveAttribute("aria-invalid", "true");
  // a linha de parcela desconhecida é ignorada após confirmação explícita
  page.once("dialog", (d) => d.accept());
  const confirmar = page.getByRole("button", { name: "Confirmar e Salvar na Visita" });
  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await page.waitForURL((u) => u.pathname.endsWith(`/visita/${R4}`) && u.searchParams.has("ok"), { timeout: 30_000 });
  await expectHealthy(page);
});

test("pódio filtra tudo por um clique e o filtro sai pelo chip", async ({ page }) => {
  await login(page, "coordenacao");
  await page.goto(`/app/experimentos/${EXP}/campo/resultados`);
  await expectHealthy(page);
  await expect(page.getByText(/pódio/i).first()).toBeVisible();
  await page.getByTitle("Clique para filtrar por este tratamento").first().click();
  await page.waitForURL(/tratamento=/);
  const chip = page.getByRole("link", { name: /^Remover filtro/ }).first();
  await expect(chip).toBeVisible();
  // exportação e PDF herdam o filtro
  await expect(page.getByRole("link", { name: /Relatório PDF/ })).toHaveAttribute("href", /tratamento=/);
  await chip.click();
  await page.waitForURL((u) => !u.search.includes("tratamento="));
});

test("link do cliente: escopo por tratamento, visitante sem login, ajuda contextual", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await login(page, "coordenacao");
  await page.goto(`/app/experimentos/${EXP}/campo/resultados`);
  await page.getByRole("link", { name: /Link do cliente/ }).click();
  await page.waitForURL(/\/app\/compartilhamentos\/novo\?ensaio=/);
  await expectHealthy(page);
  await expect(page.locator('select[name="ensaio_campo"]')).toHaveValue(EXP);
  await page.getByRole("checkbox", { name: /^T1 — / }).check();
  await page.getByRole("checkbox", { name: /^T5 — / }).check();
  await page.getByRole("button", { name: "Gerar link exclusivo" }).click();
  const box = page.getByLabel("Link de compartilhamento");
  await expect(box).toBeVisible();
  const url = await box.inputValue();
  expect(url).toMatch(/\/compartilhado#[A-Za-z0-9_-]{43}$/);

  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  await v.goto(url);
  await expect(v.getByRole("heading", { level: 2, name: /Meraki Soja 2026–2027/ })).toBeVisible({ timeout: 30_000 });
  await expect(v.getByText(/T5 — Programa completo/).first()).toBeVisible();
  await expect(v.getByText(/T3 — /)).toHaveCount(0); // fora do escopo: nem chega ao navegador
  await v.getByRole("button", { name: "Como ler este painel" }).click();
  await expect(v.getByText(/Filtro cruzado:/)).toBeVisible();
  // filtro cruzado local
  await v.getByTitle("Clique para filtrar por este tratamento").first().click();
  await expect(v.getByRole("button", { name: /^Remover filtro/ })).toBeVisible();
  await ctx.close();
});

test("Ctrl+K abre a busca rápida e encontra o ensaio", async ({ page }) => {
  await login(page, "coordenacao");
  await page.waitForLoadState("networkidle");
  const dlg = page.getByRole("dialog", { name: "Busca rápida e comandos" });
  // o atalho só existe depois da hidratação: repete até a paleta abrir
  await expect(async () => {
    if (!(await dlg.isVisible())) await page.keyboard.press("Control+k");
    await expect(dlg).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await dlg.getByRole("combobox").fill("Meraki Soja");
  await expect(dlg.getByRole("option", { name: /Meraki Soja 2026–2027/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/app\/experimentos\/[0-9a-f-]{36}/);
});
