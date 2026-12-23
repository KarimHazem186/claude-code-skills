# Diagrams (`diag.mjs`)

Napkin style: rounded boxes in soft fills with a darker stroke, icons, short labels, generous spacing. All diagrams are inline SVG with HTML text inside, so Arabic shapes correctly and everything stays sharp in the PDF.

```js
import { makeDiag } from "../diag.mjs";
const D = makeDiag(k);
D.fig("c5-deploy", D.graph({ … }), { caption: { ar: "…", en: "…" }, size: "full" | "wide" | "half", note: { ar, en } });
```

`D.fig(name, inner, …)` numbers the figure and adds it to the list of figures. `name` is unique in the whole document: prefix it with the chapter (`c5-…`, `apA-…`). Reference it in text with `k.ref.figure("c5-deploy")`.

## Builders

| Builder | For |
|---|---|
| `D.graph({ w, h, nodes, edges, frames, labels, mirror })` | Anything positioned: context and DFD, use cases, component, deployment, ER, class, network (AON), state, flow graphs |
| `D.flow(items, { perRow, loop, loopLabel, boxH })` | Processes and pipelines (snakes onto rows; mirrors in Arabic) |
| `D.cards(items, { cols })` | Modules, principles, options |
| `D.mind({ center, branches })` | Concept maps, risk categories |
| `D.layers(items)` | Layered architecture, stack |
| `D.gantt(tasks, { from, to })` | Schedule (critical tasks in `accent2`) |
| `D.heat(risks)` | Probability × impact matrix |
| `D.seq({ parts, msgs })` | Sequence diagrams |
| `D.line({ series, … })` | Burndown, reliability growth, S-curves |
| `D.formula(html, where)` | A formula in a box with its "where" line |
| `D.tiles([{ value, label }])` | Key results |

Node shapes: `box` (default), `card`, `ellipse`, `circle`, `diamond`, `cyl` (database), `store` (DFD store with tag), `actor`, `entity` / `class` (with `rows`, `ops`), `start`, `end`, `bar`, `plain`. Edge heads: `a` (arrow), `tri` (inheritance), `dia` / `odia` (composition / aggregation), `open` (dependency), "" (none); `dash`, `route: "hv" | "vh"`, `via`, `fs`/`ts` (exit/entry side), `curve`, `label`.

Colours: `brand`, `brand2` (follow `accent` / `accent2`), `ink`, `olive`, `sand`, `rose`, `sky`, `mint`, `lav`, `grey`, `teal`, `orange`. Icons: user users store shield gear db cloud server chat cube cart heart search card truck chart doc check warn clock money code test rocket git layers target bulb lock link globe ai calendar flag loop eye wrench bug mobile key mail tag.

## Generate from the model

Chapters build diagrams by looping over registries: positions are computed (a grid by module, rows by level), never typed for one project. When a registry is too big for one figure:

- split by module (one use-case diagram per module), or
- show the first n and say "the full list is in Table x", or
- switch to a table.

Keep text ≥ 9 px at print size; a box holds two short lines at most. Long names go in a table under the figure.

## Direction

- **Technical diagrams keep English identifiers and are not mirrored**: UML (class, sequence, component, deployment), ER, flow graphs, networks, code. `mirror: false` (default).
- **Process and concept diagrams mirror in Arabic**: `D.flow`, `D.mind`, and `D.graph` with `mirror: true` for problem → solution and similar left-to-right stories.
- Edge labels in Arabic get `direction="rtl"` automatically. Line charts are always left-to-right (axes and ticks).

## Checking

Look at every figure in both languages at full page size (`node sheet.mjs out/x.pdf --pages n check/p`). Overflowing text in a box, crossing edges that hide labels, an arrow pointing the wrong way after mirroring, and a figure that pushes half a page blank are the usual defects.
