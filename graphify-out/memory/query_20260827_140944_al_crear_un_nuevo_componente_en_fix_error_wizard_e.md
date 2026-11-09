---
type: "query"
date: "2026-08-27T14:09:44.701486+00:00"
question: "Al crear un nuevo componente en Fix Error Wizard etapa 3, actualizar dropdowns COLPE y Assembly sin recargar ni perder avance"
contributor: "graphify"
outcome: "useful"
source_nodes: ["MappingWizardView()", "useMappingWizardViewModel.ts", "QuickCreateModal.tsx"]
---

# Q: Al crear un nuevo componente en Fix Error Wizard etapa 3, actualizar dropdowns COLPE y Assembly sin recargar ni perder avance

## Answer

Expanded from original query via vocab: [wizard, error, component, create, assembly, mapping, refresh, audit]. MappingWizardView usa mappingVm.assemblyList, separado del catálogo global. QuickCreateModal confirmaba alta y refrescaba appVm, pero no la lista del mapping wizard. Se cambió fetchAssemblies para recargar siempre y se invoca después de confirmar create assembly; editableRows y mappingStep permanecen intactos.

## Outcome

- Signal: useful

## Source Nodes

- MappingWizardView()
- useMappingWizardViewModel.ts
- QuickCreateModal.tsx