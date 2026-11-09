---
type: "query"
date: "2026-08-27T14:16:24.063706+00:00"
question: "Al presionar Done del Fix Error Wizard actualiza Station Operations y Top Stations with Errors"
contributor: "graphify"
outcome: "useful"
source_nodes: ["TraceAuditView.tsx", "FixErrorWizardModal", "StationsTableProps"]
---

# Q: Al presionar Done del Fix Error Wizard actualiza Station Operations y Top Stations with Errors

## Answer

Expanded from original query via vocab: [close, dashboard, error, errors, mapping, operation, operations, refresh, stations]. Ambas tablas leen el mismo estado stations cargado por loadStations. Done solo ejecutaba onClose. Se añadió onDone para cerrar y ejecutar loadStations; Cancel y X conservan onClose sin refresco.

## Outcome

- Signal: useful

## Source Nodes

- TraceAuditView.tsx
- FixErrorWizardModal
- StationsTableProps