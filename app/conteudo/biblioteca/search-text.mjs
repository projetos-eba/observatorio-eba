/** @param {Pick<import("./model").Summary, "id" | "kind" | "title" | "profile">} item
 * @param {import("./model").MaterialData} data */
export function materialSearchText(item, data) {
  const script = data.script;
  const parts = [
    item.id,
    item.kind,
    item.title,
    item.profile,
    data.note,
    ...data.related,
    ...data.segments.map((segment) => segment.text),
  ];
  if (script)
    parts.push(
      ...Object.values(script.fields),
      ...script.scenes.flatMap((scene) => Object.values(scene)),
      ...Object.values(script.experiment),
    );
  const knowledge = data.knowledge;
  if (knowledge)
    parts.push(
      knowledge.category,
      knowledge.didacticExplanation,
      ...knowledge.tags,
      ...knowledge.steps,
      ...knowledge.examples,
      ...knowledge.practicalApplications,
      ...knowledge.insights,
      ...knowledge.mindMap.nodes.map((node) => node.label),
      ...knowledge.mindMap.edges.map((edge) => edge.label),
    );
  return parts.join(" ").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
