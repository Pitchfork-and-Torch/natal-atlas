/* Natal aspectarian: engraved triangle, not a planet-tile grid. */

import { HARD } from "./wheel.js?v=1.3.0";

const ORDER = [
  "sun", "moon", "mercury", "venus", "mars",
  "jupiter", "saturn", "uranus", "neptune", "pluto",
  "northNode", "chiron", "asc", "mc",
];

const MARKS = [
  ["conjunction", "0"],
  ["sextile", "6"],
  ["square", "4"],
  ["trine", "3"],
  ["opposition", "8"],
  ["quincunx", "q"],
];
const MARK_BY_TYPE = new Map(MARKS);

function headCell(el, role, body, id) {
  const name = body?.name || id;
  return el("span", {
    class: "aspectarian-cell is-head",
    role,
    title: name,
    "aria-label": name,
    text: body ? (body.isAngle ? (body.short || body.name) : (body.glyph || "")) : "",
  });
}

export function aspectarianTable(model, onPick, el) {
  const present = ORDER.filter((id) => model.byId.has(id));
  const lookup = new Map();
  for (const a of model.aspects) {
    lookup.set(`${a.a}|${a.b}`, a);
    lookup.set(`${a.b}|${a.a}`, a);
  }
  const table = el("div", { class: "aspectarian", role: "table", "aria-label": "Natal aspects" });
  const head = el("div", { class: "aspectarian-row is-head", role: "row" },
    el("span", { class: "aspectarian-cell is-corner", role: "columnheader" },
      el("span", { class: "sr-only", text: "Body" })),
    ...present.map((id) => headCell(el, "columnheader", model.byId.get(id), id)),
  );
  table.append(head);
  present.forEach((rowId, ri) => {
    const rowBody = model.byId.get(rowId);
    if (!rowBody) return;
    const row = el("div", { class: "aspectarian-row", role: "row" }, headCell(el, "rowheader", rowBody, rowId));
    present.forEach((colId, ci) => {
      if (ci <= ri) {
        row.append(el("span", { class: "aspectarian-cell is-blank", role: "cell" }));
        return;
      }
      const a = lookup.get(`${rowId}|${colId}`);
      if (!a) {
        row.append(el("span", { class: "aspectarian-cell is-empty", role: "cell" },
          el("span", { "aria-hidden": "true", text: "\u00B7" })));
        return;
      }
      const hard = HARD.has(a.type);
      const label = `${rowBody.name} ${a.type} ${model.byId.get(colId)?.name || colId}, orb ${a.orb} degrees`;
      row.append(el("span", { class: "aspectarian-cell", role: "cell" },
        el("button", {
          type: "button",
          class: "aspectarian-hit" + (hard ? " is-hard" : " is-soft"),
          title: label,
          onclick: () => onPick && onPick(rowId, colId, a),
        },
          el("span", { "aria-hidden": "true", text: MARK_BY_TYPE.get(a.type) || "q" }),
          el("span", { class: "sr-only", text: label }),
        ),
      ));
    });
    table.append(row);
  });
  return el("div", { class: "aspectarian-scroll", role: "group", "aria-label": "Natal aspects grid" }, table);
}

export function aspectarianLegend(el) {
  return el("ul", { class: "aspectarian-legend mono", "aria-label": "Aspect marks" },
    MARKS.map(([type, mark]) =>
      el("li", { class: HARD.has(type) ? "is-hard" : "is-soft" },
        el("b", { text: mark }),
        ` ${type}`,
      ),
    ),
  );
}
