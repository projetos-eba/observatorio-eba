import type { Knowledge } from "./knowledge-contract";

export function KnowledgeDetail({ knowledge }: { knowledge: Knowledge }) {
  const { nodes, edges } = knowledge.mindMap;
  const labels = new Map(nodes.map(({ id, label }) => [id, label]));
  const sections = [
    ["Passo a passo", knowledge.steps],
    ["Exemplos", knowledge.examples],
    ["Aplicações práticas", knowledge.practicalApplications],
    ["Insights", knowledge.insights],
  ] as const;

  return (
    <>
      <section className="hub-panel bc-detail-block">
        <h2>Explicação didática</h2>
        {knowledge.didacticExplanation.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        {knowledge.tags.length > 0 && <p>Tags · {knowledge.tags.join(", ")}</p>}
      </section>
      {nodes.length > 0 && (
        <section className="hub-panel bc-detail-block">
          <h2>Mapa mental</h2>
          <h3>Nós</h3>
          <ul>{nodes.map(({ id, label }) => <li key={id}>{label}</li>)}</ul>
          {edges.length > 0 && (
            <>
              <h3>Conexões</h3>
              <ul>{edges.map(({ from, to, label }, index) => (
                <li key={index}>{labels.get(from)} → {labels.get(to)}{label && " · " + label}</li>
              ))}</ul>
            </>
          )}
        </section>
      )}
      {sections.map(([title, entries], index) => {
        if (!entries.length) return null;
        const List = index === 0 ? "ol" : "ul";
        return (
          <section className="hub-panel bc-detail-block" key={title}>
            <h2>{title}</h2>
            <List>{entries.map((entry, position) => <li key={position}>{entry}</li>)}</List>
          </section>
        );
      })}
    </>
  );
}
