import assert from "node:assert/strict";
import { build } from "esbuild";

const bundled = await build({
  entryPoints: ["worker/biblioteca/providers.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const { editorialAnswer } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundled.outputFiles[0].contents).toString("base64")
);
const evidence = {
  R1: { id: "F08", version: 1, text: "Quadro observado", second: 28 },
};
const output = {
  summary: "Demonstração em tela verde.",
  limits: "Somente o trecho selecionado.",
  observations: [{ text: "A imagem ao fundo serve de prova.", citation: "R1" }],
  proposals: [
    {
      title: "Área atendida",
      angle: "Comparar duas páginas",
      audience: "Negócios locais",
      hook: "Onde sua empresa atende?",
      format: "Reel",
      demonstration: "Comparar duas telas.",
      cta: "Revisar a página",
      metric: "Respostas qualificadas",
      reason: "O formato permite indicar o ponto de dúvida.",
      citations: ["R1"],
    },
  ],
};
for (const provider of ["openai", "claude"]) {
  const fake = async (url, init) => {
    assert.equal(
      new URL(url).hostname,
      provider === "openai" ? "api.openai.com" : "api.anthropic.com",
    );
    const body = JSON.parse(init.body);
    assert.ok(body.model);
    assert.ok(JSON.stringify(body).includes("Quadro R1"));
    assert.ok(
      JSON.stringify(body).includes("input_image") ||
        JSON.stringify(body).includes("image/jpeg"),
    );
    const text = JSON.stringify(output);
    return Response.json({
      usage: { input_tokens: 1200, output_tokens: 180 },
      ...(provider === "openai"
        ? { output: [{ content: [{ type: "output_text", text }] }] }
        : { content: [{ type: "text", text }] }),
    });
  };
  const args = [
    { provider, operation: "combinar", question: "Como mostrar a prova?" },
    "simulada",
    evidence,
    [{ id: "R1", image: "fixture" }],
    [],
  ];
  const result = await editorialAnswer(...args, fake);
  assert.equal(result.output.proposals[0].citations[0], "R1");
  assert.ok(result.charged > 0);
  output.observations[0].citation = "inexistente";
  await assert.rejects(
    () => editorialAnswer(...args, fake),
    /citação desconhecida/,
  );
  output.observations[0].citation = "R1";
}
console.log(
  "OpenAI e Claude · contratos, imagem, citações, custo e rejeição de fonte inválida OK (simulação).",
);
