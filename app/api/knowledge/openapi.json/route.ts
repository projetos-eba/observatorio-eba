import { knowledgeApi, limits } from "../../../conteudo/biblioteca/knowledge-contract";

export const dynamic = "force-dynamic";

const string = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
const array = (items: object, maxItems: number) => ({ type: "array", items, maxItems });
const id = { ...string(120), pattern: "^[A-Za-z0-9_.-]+$" };
const nodeId = { ...id, maxLength: limits.nodeId };
const details = array(string(limits.entry), limits.entries);
const page = (maximum: number, fallback: number) => ({ type: "integer", minimum: 1, maximum, default: fallback });

const required = ["title", "category", "originalSource", "quickSummary", "didacticExplanation"];
const material = {
  type: "object",
  additionalProperties: false,
  required,
  properties: {
    title: string(limits.title),
    category: string(limits.category),
    originalSource: { ...string(limits.source), format: "uri", description: "URL HTTPS sem credenciais." },
    quickSummary: string(limits.summary),
    didacticExplanation: string(limits.explanation),
    mindMap: {
      type: "object", additionalProperties: false, required: ["nodes", "edges"],
      properties: {
        nodes: array({ type: "object", additionalProperties: false, required: ["id", "label"],
          properties: { id: nodeId, label: string(limits.nodeLabel) } }, limits.nodes),
        edges: array({ type: "object", additionalProperties: false, required: ["from", "to"],
          properties: { from: nodeId, to: nodeId, label: string(limits.edgeLabel) } }, limits.edges),
      },
      description: "IDs de nós únicos. Cada conexão referencia dois nós existentes no mapa. O padrão é um mapa vazio.",
    },
    steps: details,
    examples: details,
    practicalApplications: details,
    insights: details,
    tags: array(string(limits.tag), limits.tags),
    relatedMaterials: { ...array(id, limits.related), description: "IDs retornados pela busca da Biblioteca da EBA Growth." },
  },
};

const content = (schema: object) => ({ "application/json": { schema } });
const response = (description: string, schema: object) => ({ description, content: content(schema) });
const error = { $ref: "#/components/schemas/Error" };
const errors = {
  400: response("Solicitação inválida.", error),
  401: { ...response("Chave Bearer ausente, inválida ou revogada.", error),
    headers: { "WWW-Authenticate": { schema: { type: "string" }, description: "Desafio de autenticação Bearer." } } },
  503: response("Biblioteca temporariamente indisponível.", error),
};
const parameter = (name: string, description: string, schema: object) => ({ name, in: "query", description, schema });

export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "HUB EBA — Biblioteca Criativa",
      version: "1.0.0",
      description: "Importação e busca na Biblioteca Criativa da EBA Growth. Gere a chave em Integrações → Muse AI. Os materiais importados entram como pendentes de revisão.",
    },
    servers: [{ url: origin }],
    security: [{ MuseBearer: [] }],
    paths: {
      [knowledgeApi + "/import"]: {
        post: {
          operationId: "importKnowledgeMaterial",
          summary: "Cadastrar material pendente de revisão",
          description: "O título e a fonte normalizados identificam repetições. O corpo JSON tem limite de 128 KiB. As listas opcionais começam vazias quando omitidas.",
          requestBody: { required: true, content: content({ $ref: "#/components/schemas/MaterialInput" }) },
          responses: {
            201: response("Material importado.", {
              type: "object", required: ["id", "version", "status"],
              properties: { id, version: { type: "integer", enum: [1] }, status: { type: "string", enum: ["pending_review"] } },
            }),
            ...errors,
            409: response("Material duplicado. O ID identifica o item existente.", error),
            413: response("Corpo acima de 128 KiB.", error),
            415: response("Envie Content-Type: application/json.", error),
          },
        },
      },
      [knowledgeApi + "/search"]: {
        get: {
          operationId: "searchKnowledgeMaterials",
          summary: "Buscar materiais da Biblioteca Criativa",
          description: "Retorna resumos e o estado da versão atual, incluindo materiais que aguardam revisão.",
          parameters: [
            parameter("q", "Termo de busca. A busca ignora caixa e acentos.", { type: "string", maxLength: limits.query }),
            parameter("category", "Categoria do material importado ou tipo do material preexistente.", string(limits.category)),
            parameter("id", "Identificador exato do material.", id),
            parameter("page", "Página de resultados.", page(limits.page, 1)),
            parameter("limit", "Materiais por página.", page(limits.pageSize, limits.defaultPageSize)),
          ],
          responses: {
            200: response("Página de resultados.", {
              type: "object", required: ["items", "page", "next"],
              properties: {
                items: array({ $ref: "#/components/schemas/MaterialSummary" }, limits.pageSize),
                page: { type: "integer", minimum: 1 }, next: { type: "boolean" },
              },
            }),
            ...errors,
          },
        },
      },
    },
    components: {
      securitySchemes: { MuseBearer: { type: "http", scheme: "bearer", description: "Chave gerada pelo administrador do HUB para o Muse AI." } },
      schemas: {
        MaterialInput: material,
        MaterialSummary: {
          type: "object", required: ["id", "title", "version", "category", "quickSummary", "status"],
          properties: { id, title: { type: "string" }, version: { type: "integer", minimum: 1 }, category: { type: "string" },
            quickSummary: { type: "string", maxLength: limits.summary },
            status: { type: "string", enum: ["available", "pending_review", "approved"] } },
        },
        Error: { type: "object", required: ["error"], properties: {
          error: { type: "string" }, id, issues: { type: "array", items: {
            type: "object", required: ["field", "code"], properties: { field: { type: "string" }, code: { type: "string" } },
          } },
        } },
      },
    },
  }, { headers: { "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
}
