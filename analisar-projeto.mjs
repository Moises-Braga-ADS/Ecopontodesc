import fs from "node:fs";
import path from "node:path";

const PASTAS_IGNORADAS = new Set(["node_modules", ".git", "dist", ".vscode"]);
const EXTENSOES_TEXTO = new Set([
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs",
    ".html", ".css", ".scss", ".json", ".md", ".py", ".txt", ".svg"
]);

const resumoPorExtensao = {};
const arquivosDetalhados = [];

function escanear(diretorio) {
    const itens = fs.readdirSync(diretorio, { withFileTypes: true });

    for (const item of itens) {
        if (PASTAS_IGNORADAS.has(item.name)) continue;

        const caminhoCompleto = path.join(diretorio, item.name);
        const caminhoRelativo = path.relative(".", caminhoCompleto);

        if (item.isDirectory()) {
            escanear(caminhoCompleto);
        } else if (item.isFile()) {
            const ext = path.extname(item.name).toLowerCase() || "(sem extensão)";
            let linhas = 0;

            if (EXTENSOES_TEXTO.has(ext)) {
                const conteudo = fs.readFileSync(caminhoCompleto, "utf8");
                linhas = conteudo === "" ? 0 : conteudo.split(/\r?\n/).length;
            }

            arquivosDetalhados.push({
                Arquivo: caminhoRelativo,
                Extensao: ext,
                Linhas: linhas,
            });

            if (!resumoPorExtensao[ext]) {
                resumoPorExtensao[ext] = { Arquivos: 0, TotalLinhas: 0 };
            }
            resumoPorExtensao[ext].Arquivos += 1;
            resumoPorExtensao[ext].TotalLinhas += linhas;
        }
    }
}

escanear(".");

console.log("\n📂 LISTA DE ARQUIVOS DO PROJETO:");
console.table(arquivosDetalhados);

console.log("\n📊 RESUMO POR EXTENSÃO:");
console.table(resumoPorExtensao);