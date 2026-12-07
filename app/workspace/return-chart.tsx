import { useId } from "react";
import { dateLabel } from "../crm/model";
import type { Overview } from "./overview-model";

const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const width = 560;
const height = 112;
const plotBottom = height - 10;
const inset = 8;

export function ReturnChart({ days: series, today }: { days: Overview["returnsByDay"]; today: string }) {
  const gradient = useId();
  const past = series.filter(({ date }) => date <= today);
  const maximum = Math.max(1, ...past.map(({ count }) => count));
  const xAt = (index: number) => (index + .5) * width / days.length;
  const yAt = (count: number) => plotBottom - count * (plotBottom - inset) / maximum;
  const points = past.map(({ count }, index) => ({ x: xAt(index), y: yAt(count) }));
  const first = points[0];
  const last = points.at(-1);
  // Horizontal tangents keep the curve inside each pair of recorded values.
  const curve = points.slice(1).map(({ x, y }, index) => {
    const previous = points[index];
    const middle = (previous.x + x) / 2;
    return `C${middle},${previous.y} ${middle},${y} ${x},${y}`;
  }).join(" ");
  const line = first && `M${first.x},${first.y} ${curve}`;
  const area = line && last && `${line} L${last.x},${plotBottom} H${first.x} Z`;

  return <figure className="today-chart">
    <div className="today-chart-scale" aria-hidden="true"><span>{maximum}</span><span>0</span></div>
    <div className="today-chart-plot" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id={gradient} x2="0%" y2="100%">
            <stop className="today-chart-fill" offset="0%" />
            <stop className="today-chart-fill-mid" offset="53%" />
            <stop className="today-chart-fade" offset="100%" />
          </linearGradient>
        </defs>
        {days.map((day, index) => <line key={day} className="today-chart-grid" x1={xAt(index)} x2={xAt(index)} y1={inset} y2={plotBottom} />)}
        <line className="today-chart-grid" x1={0} x2={width} y1={plotBottom} y2={plotBottom} />
        {area && <path className="today-chart-area" d={area} fill={`url(#${gradient})`} />}
        {line && <path className="today-chart-line" d={line} vectorEffect="non-scaling-stroke" />}
      </svg>
      {points.map(({ x, y }, index) => <span className="today-chart-point" key={past[index].date}
        data-current={past[index].date === today || undefined}
        style={{ left: `${x / width * 100}%`, top: `${y / height * 100}%` }} />)}
    </div>
    <div className="today-chart-days" aria-hidden="true">{series.map(({ date }, index) => <span key={date} data-current={date === today || undefined}>{days[index]}</span>)}</div>
    <figcaption className="sr-only">Retornos do CRM por dia</figcaption>
  </figure>;
}

export function ReturnData({ days: series, today }: { days: Overview["returnsByDay"]; today: string }) {
  return <table className="today-chart-data">
    <caption>Retornos do CRM por dia</caption>
    <thead><tr><th scope="col">Data</th><th scope="col">Retornos</th></tr></thead>
    <tbody>{series.map(({ date, count }) => <tr key={date}>
      <th scope="row"><time dateTime={date}>{dateLabel(date)}</time></th>
      <td>{date > today ? "Dia futuro" : count}</td>
    </tr>)}</tbody>
  </table>;
}
