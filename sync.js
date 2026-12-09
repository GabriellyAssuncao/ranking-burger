#!/usr/bin/env node
// Busca o "🍔 Ranking Hambúrguer" no Notion e gera o data.js usado pelo index.html.
// Uso: node sync.js   (precisa de um arquivo .env com NOTION_TOKEN=...)

const fs = require("fs");
const path = require("path");

// ---------- Lê o .env (sem dependências) ----------
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const TOKEN = process.env.NOTION_TOKEN;
const DATABASE_ID = process.env.NOTION_DATABASE_ID || "42bad21e1f5c81c99f26ce27de33f014";

if (!TOKEN) {
  console.error("❌ NOTION_TOKEN não encontrado. Crie um arquivo .env (veja .env.example).");
  process.exit(1);
}

const plain = (richText = []) => richText.map(t => t.plain_text).join("").trim();

async function queryAll() {
  const rows = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/databases/${DATABASE_ID}/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ page_size: 100, ...(cursor && { start_cursor: cursor }) }),
    });
    const data = await res.json();
    if (!res.ok) {
      let hint = "";
      if (res.status === 401) hint = "\n   → O token está errado ou expirou.";
      if (res.status === 404) hint = "\n   → A tabela não foi conectada à integração (no Notion: ••• → Conexões → adicionar sua integração).";
      throw new Error(`Notion respondeu ${res.status}: ${data.message}${hint}`);
    }
    rows.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return rows;
}

(async () => {
  try {
    const pages = await queryAll();

    const burgers = pages
      .map(p => {
        const props = p.properties;
        return {
          name: plain(props["Nome"]?.title),
          score: props["Nota"]?.number,
          note: plain(props["Descrição"]?.rich_text) || undefined,
        };
      })
      .filter(b => {
        if (!b.name || typeof b.score !== "number") {
          if (b.name) console.warn(`⚠️  "${b.name}" está sem nota — ignorado.`);
          return false;
        }
        return true;
      })
      .sort((a, b) => b.score - a.score);

    const out =
      `// Gerado automaticamente por sync.js em ${new Date().toLocaleString("pt-BR")}. Não edite à mão.\n` +
      `window.BURGERS = ${JSON.stringify(burgers, null, 2)};\n`;

    fs.writeFileSync(path.join(__dirname, "data.js"), out);
    console.log(`✅ ${burgers.length} hamburguerias sincronizadas em data.js`);
  } catch (err) {
    console.error("❌ " + err.message);
    process.exit(1);
  }
})();
