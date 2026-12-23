# Chapter catalogue

Every chapter is a file in `chapters/`. `doc.config.mjs` lists the ones in this document, in order. Files that start with a digit are numbered chapters, files that start with a letter are appendices, and both are numbered by their position in that list, so dropping a chapter renumbers the rest. Chapters refer to each other with `chap(k, "09-planning-scheduling")` from `_lib.mjs`, which returns "" when the target is not included.

## Profiles

| Profile | Chapters |
|---|---|
| Full SE document | 01–17, A, D (+ B with a source report, + C with a syllabus) |
| SRS | 01, 03, 04, 07 (interfaces), A, D |
| SDD | 01, 04 (models), 05, 06, 07, D |
| Test plan | 01, 11, 12, A, D |
| Project-management pack | 01, 02, 08, 09, 10, D |

When you drop chapters, also drop what only they feed: an SRS has no Gantt chart, a test plan no COCOMO. Keep `A-traceability` whenever requirements and tests are both present.

## The chapters

| File | Contents | Built from |
|---|---|---|
| `01-introduction` | Purpose and readers, system overview (modules, numbers), problem → solution, SMART objectives, scope in/out, constraints, actors, conventions | `PROJECT`, `ACTORS`, `MODULES`, counts |
| `02-process-model` | SDLC models compared, the chosen model and why, agile vs traditional, Scrum roles/events/artefacts, product vs sprint backlog, sprint plan | `PROJECT.process`, `STORIES`, `SPRINTS` |
| `03-requirements` | Requirements engineering process, elicitation, FR by module with MoSCoW, NFR by ISO/IEC 25010 with measures, user stories with acceptance criteria, quality attributes of requirements, validation | `FR`, `NFR`, `STORIES` |
| `04-analysis-models` | Context diagram, DFD levels 0/1, use-case diagrams with include/extend, activity and state diagrams, domain model | `ACTORS`, `MODULES`, `UC`, `TABLES` |
| `05-architecture-design` | Design principles, cohesion and coupling, architecture style, component and deployment views, stack, patterns, class diagram, UML types and relationships, sequence diagram, design reviews | `PROJECT.architecture`, `PROJECT.stack`, `TABLES`, `API`, `UC` |
| `06-data-design` | ER diagram, data dictionary, normalisation, keys, indexes and integrity | `TABLES` |
| `07-interface-design` | UI principles, screen inventory, navigation map, API endpoint catalogue, error conventions, accessibility and RTL | `SCREENS`, `API` |
| `08-estimation` | LOC, function points (ILF/EIF/EI/EO/EQ, GSC, VAF), object and use-case points, COCOMO basic/intermediate/reuse, cost, estimate vs staffing | `N.fp`, `N.cocomo`, `N.staffing` |
| `09-planning-scheduling` | WBS, AON network, AON vs AOA and dummies, CPM with floats and critical path, Gantt, PERT and finish probabilities, RACI | `ACTIVITIES`, `DEPS`, `OWNERS`, `N.cpm`, `N.pert` |
| `10-risk-control` | Risk process, register, heat map, responses, earned value, monitoring and control | `RISKS`, `N.ev` |
| `11-quality` | ISO/IEC 25010, QA vs QC, reviews and inspections, CMMI and ISO 9001, defect density, DRE, composite quality index | `N.quality`, `NFR` |
| `12-testing` | Objectives and principles, V&V, levels, V-model, black-box (EP, BVA, decision table, state transition), white-box on a real function (flow graph, V(G), basis paths, coverage), Halstead, test catalogue, environment, entry/exit criteria, defect life cycle | `TESTS`, `ASSUMPTIONS.codeSample`, `N.vg`, `N.halstead` |
| `13-deployment-devops` | Environments, CI/CD, deployment diagram, release and rollback, monitoring, reuse and SOA, DevOps | `PROJECT.environments`, `PROJECT.architecture` |
| `14-maintenance-scm` | Maintenance types with examples, Lehman's laws, re-engineering, SCM: baselines, version control, change control, branching, configuration items | model |
| `15-reliability-metrics` | MTTF/MTTR/MTBF, availability, R(t), reliability growth, process/product/project metrics | `N.reliability`, `N.availability`, `N.growth` |
| `16-security-ethics` | Threat model, authentication and access control, data protection, OWASP risks, professional ethics | `API.auth`, `ACTORS`, `PROJECT.features` |
| `17-conclusion` | Summary, objectives met, limitations, future work, lessons learned | `PROJECT`, counts |
| `A-traceability` | FR → UC → screens/API → stories → tests, coverage | everything, `N.trace` |
| `B-reconciliation` | Contradictions between the source report and the code, with the decision taken | `RECON` |
| `C-syllabus-coverage` | Each syllabus topic mapped to the sections that cover it | `SYLLABUS` in the file |
| `D-glossary-formulas` | Terms and every formula used | generic + `N` |

## Conditions

Driven by `PROJECT.features` and the model. Never leave an empty section; remove it or write why it does not apply in one sentence.

| Condition | Effect |
|---|---|
| `features.ai` | AI components in the architecture, AI risks (prompt injection, data leakage, cost, hallucination) in chapters 10 and 16, evaluation of AI output in chapter 12 |
| `features.payments` | Payment flow sequence and state machine (5, 4), payment security (16), reconciliation tests (12) |
| `features.mobile` | Mobile client in the architecture, store release and OTA updates (13), device matrix (12) |
| `features.multiTenant` | Tenant isolation in data design (6) and security (16), tenant tests (12) |
| `features.realtime` | Realtime channel in the architecture and sequence diagrams (5) |
| `features.personalData` | Data-protection section (16): what personal data, legal basis, retention, rights; NFR for privacy |
| `features.publicApi` | API versioning, rate limits and keys (7, 16) |
| A project report was given | Appendix B; cite printed page numbers of the report in `src` |
| A syllabus or handbook was given | Appendix C; an independent audit of every topic before final |
| No real defect or test data | Quality and reliability numbers are illustrative and say so |
| No real schedule | `ACTIVITIES` from the report or the git history; say which, and mark estimates |

## Showing the outline

Before writing, show the user a short list: chapter titles in order, one line each for dropped chapters and the reason, conditional sections that will appear, the palette, and the cover modules. Example:

> Full SE document, Arabic + English. 17 chapters + appendices A, B, D.
> Dropped: Appendix C (no syllabus given).
> Conditional: AI design and risks (the project uses an LLM chatbot), payment flow (Stripe).
> Palette: #1f3a68 / #8a2d1f from tailwind.config.js `primary` / `accent`.
