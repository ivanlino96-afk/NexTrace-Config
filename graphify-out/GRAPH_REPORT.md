# Graph Report - .  (2026-08-05)

## Corpus Check
- 157 files · ~229,453 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1168 nodes · 2322 edges · 92 communities (70 shown, 22 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 83 edges (avg confidence: 0.76)
- Token cost: 36,700 input · 9,550 output

## Community Hubs (Navigation)
- Backend SQL Repositories
- Frontend Domain Entities & Excel
- Frontend App & Execution Pipeline
- Database Manager
- Frontend Build Tooling
- API Service Core
- Record Pull & Agent Jobs
- Hierarchy Repository Interface
- Workflow Projects Service
- Backend REST Endpoints
- DB Config Repository
- DI Container
- Backend DB Config
- Trace Input Wizard
- Domain Entities Core
- Bolt Example TypeScript Config
- Trace Audit Router
- Project Docs & Requirements
- Hierarchy CRUD Operations
- Trace Audit View
- Backend Schemas & Assistant
- Hierarchy Domain Entities
- Agent Job Endpoints
- E2E Test Auth Config
- Dashboard E2E Test Suite
- Frontend Dev Dependencies
- Frontend TypeScript Config
- Frontend Runtime Dependencies
- Bolt Example Node Config
- Assembly & Group Endpoints
- Backend Request Schemas
- Database Config Endpoints
- Remote Database API
- Dashboard UI Screenshots
- EPS Assembly Diagram
- Hierarchy Table UI Design
- Machines Chart Component
- Workflow CRUD Endpoints
- Frontend NPM Scripts
- Financial Dashboard KPIs
- Voice Commands Config
- SP Record Pull Modal
- Playwright Test Failures
- Cell UseCase Backend
- TypeScript Build Errors
- Dashboard Monitor Tests
- Numeric Cards Test
- Test Failure Screenshots
- Frontend Package Metadata
- Activity Panel Component
- IntroLoginView Test Blocks
- Featured Cell Component
- Top Problems Component
- Cell Dropdown E2E Test
- Machine Monitor E2E Test
- View All Click E2E Test
- Overlay Filter Reset Test
- Intro Dots View
- Bolt Example App Entry
- Bolt Header Component
- Bolt Page Header Component
- Search & Filters Component
- Sidebar Navigation
- Bolt Example TSConfig Root
- Dotenv Package
- HTML Entry Points
- Motion Animation Library
- React Package
- User Creation Feature
- Docker Config
- Cell Filter E2E Test
- Cell Filter Screenshot
- Frontend README
- Station Search Screenshot
- Machine Graph Screenshot
- Cell Dropdown Screenshot

## God Nodes (most connected - your core abstractions)
1. `ApiService` - 80 edges
2. `LineOperation` - 38 edges
3. `DatabaseManager` - 34 edges
4. `LineGroup` - 34 edges
5. `DbConfig` - 33 edges
6. `handle_exception()` - 31 edges
7. `LineCell` - 31 edges
8. `AssemblyDef` - 31 edges
9. `ToastType` - 28 edges
10. `IHierarchyRepository` - 24 edges

## Surprising Connections (you probably didn't know these)
- `Resource/Bolt Example/index.html — Bolt Example Entry Point` --semantically_similar_to--> `frontend/index.html — App HTML Entry Point`  [INFERRED] [semantically similar]
  Resource/Bolt Example/index.html → frontend/index.html
- `Playwright Error: widget Total de Máquinas` --references--> `Dashboard Table Modal — Implementation Plan`  [INFERRED]
  frontend/test-results/dashboard-Dashboard-Monito-0f6e0--de-Máquinas-con-la-gráfica-chromium/error-context.md → docs/superpowers/plans/2026-08-04-dashboard-table-modal.md
- `Playwright Error: widget Total de Máquinas (retry1)` --references--> `Dashboard Table Modal — Implementation Plan`  [INFERRED]
  frontend/test-results/dashboard-Dashboard-Monito-0f6e0--de-Máquinas-con-la-gráfica-chromium-retry1/error-context.md → docs/superpowers/plans/2026-08-04-dashboard-table-modal.md
- `Playwright Error: KPI cards valores numéricos` --references--> `Dashboard Table Modal — Implementation Plan`  [INFERRED]
  frontend/test-results/dashboard-Dashboard-Monito-1f3b1-cards-con-valores-numéricos-chromium/error-context.md → docs/superpowers/plans/2026-08-04-dashboard-table-modal.md
- `Playwright Error: KPI cards valores numéricos (retry1)` --references--> `Dashboard Table Modal — Implementation Plan`  [INFERRED]
  frontend/test-results/dashboard-Dashboard-Monito-1f3b1-cards-con-valores-numéricos-chromium-retry1/error-context.md → docs/superpowers/plans/2026-08-04-dashboard-table-modal.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Clean Architecture enforced across CLAUDE.md, REQUIREMENTS_SPECIFICATION.md, and codebase layering** — claude_instructions, requirements_specification_srs, claude_cleanarchitecture [INFERRED 0.85]
- **View All Table Modal: design spec, implementation plan, and StationsTable sub-component** — docs_superpowers_specs_2026_08_04_dashboard_table_modal_design_designspec, docs_superpowers_plans_2026_08_04_dashboard_table_modal_implementationplan, docs_superpowers_plans_2026_08_04_dashboard_table_modal_stationstable [EXTRACTED 1.00]
- **Backend Data Strategy: SQL Server integration, Simulation Mode, and Audit Engine form the data layer** — requirements_specification_sqlserverintegration, requirements_specification_simulationmode, requirements_specification_auditmodule [INFERRED 0.85]
- **View All Modal E2E Test Coverage — four distinct test scenarios exercise the Structure Nodes modal via View All button** — frontend_test_results_dashboard_dashboard_monito_cd360__al_hacer_click_en_view_all_chromium_error_context, frontend_test_results_dashboard_dashboard_monito_81dee_estra_el_dropdown_de_celdas_chromium_error_context, frontend_test_results_dashboard_dashboard_monito_4ae43_bot_n_x_resetea_los_filtros_chromium_error_context, frontend_test_results_dashboard_dashboard_monito_c3353_overlay_resetea_los_filtros_chromium_error_context, view_all_button, structure_nodes_modal [EXTRACTED 1.00]
- **Dashboard E2E Tests Blocked by Auth Gate — all tests fail because app renders IntroLoginView instead of Dashboard** — dashboard_spec_ts, intro_login_view_gate, playwright_timeout_error, frontend_test_results_dashboard_dashboard_monito_cd360__al_hacer_click_en_view_all_chromium_error_context, frontend_test_results_dashboard_dashboard_monitor_search_input_filtra_estaciones_chromium_error_context, frontend_test_results_dashboard_dashboard_monitor_muestra_el_panel_top_problemas_chromium_error_context [INFERRED 0.95]
- **React Namespace TS2503 Build Errors — two components fail TypeScript compilation due to missing React namespace** — floatingactionbutton_tsx, projectdetailmodal_tsx, react_namespace_ts2503_error, frontend_tsc_output [EXTRACTED 1.00]

## Communities (92 total, 22 thin omitted)

### Community 0 - "Backend SQL Repositories"
Cohesion: 0.06
Nodes (29): ABC, AssemblyRepositoryImpl, CellRepositoryImpl, GroupRepositoryImpl, OperationRepositoryImpl, AssemblyDef, LineCell, LineGroup (+21 more)

### Community 1 - "Frontend Domain Entities & Excel"
Cohesion: 0.06
Nodes (49): xlsx, SchemaValidationResult, validateCsvSchema(), validateExcelSchema(), NHCPlant, COLORS, ConfettiOverlay(), Particle (+41 more)

### Community 2 - "Frontend App & Execution Pipeline"
Cohesion: 0.06
Nodes (38): App(), ExecutionDetail, ParseStep, RunParseRecord, RunParseResult, CodePreview(), CodePreviewProps, CustomDropdown() (+30 more)

### Community 3 - "Database Manager"
Cohesion: 0.06
Nodes (16): Any, DatabaseManager, get_db_session(), Session, Inserts one or more StationIDs into the centralized StationBlacklist table., Bulk-inserts mapping rows into TA_LINE_OPERATION_MAP in the target NexTrace…, Discovers all accessible databases on the server using given config parameters., Fetches the last record for a given StationID from the target database. Auto-… (+8 more)

### Community 4 - "Frontend Build Tooling"
Cohesion: 0.04
Nodes (48): eslint, @eslint/js, eslint-plugin-react-hooks, eslint-plugin-react-refresh, globals, postcss, dependencies, lucide-react (+40 more)

### Community 5 - "API Service Core"
Cohesion: 0.11
Nodes (6): ApiService, useMappingWizardViewModel(), AuditView(), Dashboard(), DbConnectionSettings(), TraceAuditView()

### Community 6 - "Record Pull & Agent Jobs"
Cohesion: 0.09
Nodes (31): PlantUser, RecordPullGroup, RecordPullSource, SqlAgentJob, buildSqlPreview(), CreateAgentJobModal(), Form, FREQ_SUBDAY_MAP (+23 more)

### Community 7 - "Hierarchy Repository Interface"
Cohesion: 0.06
Nodes (10): IHierarchyRepository, CreateAssemblyUseCase, CreateCellUseCase, CreateGroupUseCase, CreateOperationUseCase, DeleteOperationUseCase, GetAssembliesUseCase, GetCellsUseCase (+2 more)

### Community 8 - "Workflow Projects Service"
Cohesion: 0.09
Nodes (23): WorkflowEdge, WorkflowNode, WorkflowProject, useWorkflowViewModel(), UseWorkflowViewModelProps, AssemblyPickerModalProps, Canvas(), CanvasProps (+15 more)

### Community 9 - "Backend REST Endpoints"
Cohesion: 0.15
Nodes (30): audit_compare(), create_record_pull_model(), create_record_pull_source(), create_record_pull_station(), delete_mapping_group(), get_assemblies(), get_cells(), get_dashboard_metrics() (+22 more)

### Community 10 - "DB Config Repository"
Cohesion: 0.12
Nodes (9): DbConfigRepositoryImpl, DashboardMetrics, DbConfig, IDbConfigRepository, DiscoverDatabasesUseCase, GetDbConfigUseCase, GetMetricsUseCase, SaveDbConfigUseCase (+1 more)

### Community 11 - "DI Container"
Cohesion: 0.13
Nodes (23): createAssemblyUseCase, createCellUseCase, createGroupUseCase, createOperationUseCase, dbConfigRepo, deleteOperationUseCase, discoverDatabasesUseCase, getAssembliesUseCase (+15 more)

### Community 12 - "Backend DB Config"
Cohesion: 0.12
Nodes (19): DbConfigRepositoryImpl, DbConfig, IDbConfigRepository, get, read_root(), startup_event(), get_config_usecase(), create_user() (+11 more)

### Community 13 - "Trace Input Wizard"
Cohesion: 0.12
Nodes (15): ComponentInfoRow, FileStorageRow, LotInfoRow, ToolLifeRow, TraceInputWizardState, INITIAL_STATE, newComponentRow(), newFileStorageRow() (+7 more)

### Community 14 - "Domain Entities Core"
Cohesion: 0.14
Nodes (21): AssistantResponse, AuditComparisonResult, BufferMoveInfo, GenealogyInfo, RecordPullModel, RecordPullStation, SpDebugResult, SpResultSet (+13 more)

### Community 15 - "Bolt Example TypeScript Config"
Cohesion: 0.08
Nodes (23): ES2020, src, compilerOptions, allowImportingTsExtensions, baseUrl, isolatedModules, jsx, lib (+15 more)

### Community 16 - "Trace Audit Router"
Cohesion: 0.27
Nodes (22): analyze_mapping(), AnalyzeMappingRequest, _fetch_all_rs(), get_active_errors(), get_buffer_by_station(), get_buffer_totals(), get_data_raw(), get_error_codes() (+14 more)

### Community 17 - "Project Docs & Requirements"
Cohesion: 0.10
Nodes (23): backend/requirements.txt — Python Dependencies, Clean Architecture — Presentation→UseCases→Domain→Data Layered Pattern, CLAUDE.md — Project Instructions, Dashboard Table Modal — Implementation Plan, StationsTable — Extracted Sub-Component with showActions flag, Dashboard Table Modal — Design Spec, ViewAll Modal — 95vw×90vh full-screen table modal with cell filter, search, and closeModal reset, Playwright Error: widget Total de Máquinas (+15 more)

### Community 19 - "Trace Audit View"
Cohesion: 0.09
Nodes (18): TraceDataRow, AnalysisState, autoDetectFtq(), autoDetectNumeric(), buildFixDataSql(), buildInsertSql(), buildResetSql(), calcNameInTable() (+10 more)

### Community 20 - "Backend Schemas & Assistant"
Cohesion: 0.17
Nodes (21): assistant_query(), Ejecuta _TA_PARSE_RESULTS_NHC con los parámetros indicados. En modo debug…, _run_assistant_sql(), run_parse_results(), AssemblyCreate, AssemblyResponse, AssistantQueryRequest, AssistantQueryResponse (+13 more)

### Community 21 - "Hierarchy Domain Entities"
Cohesion: 0.23
Nodes (16): AssemblyDef, LineCell, LineGroup, LineOperation, WizardState, Phase, Props, UseWizardViewModelProps (+8 more)

### Community 22 - "Agent Job Endpoints"
Cohesion: 0.13
Nodes (21): add_stations_to_blacklist(), AgentJobCreate, AgentJobToggle, BlacklistRequest, create_agent_job(), create_record_pull_group(), get_remote_databases(), get_remote_name_columns() (+13 more)

### Community 23 - "E2E Test Auth Config"
Cohesion: 0.12
Nodes (13): Test Failure Pattern: Missing Auth/Navigation Before Dashboard Tests, Playwright E2E Test: Dashboard View All Modal, AUTH_PASS, AUTH_USER, SESSION_KEY, INTRO_DOTS, Props, PARTICLES (+5 more)

### Community 24 - "Dashboard E2E Test Suite"
Cohesion: 0.19
Nodes (19): dashboard.spec.ts — Playwright E2E test suite for Dashboard Monitor, Error Context: cerrar modal botón X resetea filtros (chromium), Error Context: cerrar modal botón X resetea filtros (chromium retry1), Error Context: modal muestra dropdown de celdas (chromium), Error Context: modal muestra dropdown de celdas (chromium retry1), Error Context: overlay resetea filtros (chromium), Error Context: overlay resetea filtros (chromium retry1), Error Context: abre modal click en View All (chromium) (+11 more)

### Community 25 - "Frontend Dev Dependencies"
Cohesion: 0.11
Nodes (19): esbuild, devDependencies, autoprefixer, esbuild, @playwright/test, tailwindcss, tsx, @types/dom-speech-recognition (+11 more)

### Community 26 - "Frontend TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+10 more)

### Community 27 - "Frontend Runtime Dependencies"
Cohesion: 0.11
Nodes (18): express, dependencies, express, @google/genai, lucide-react, react-dom, @tailwindcss/vite, vite (+10 more)

### Community 28 - "Bolt Example Node Config"
Cohesion: 0.11
Nodes (17): ES2023, vite.config.ts, compilerOptions, allowImportingTsExtensions, isolatedModules, lib, module, moduleDetection (+9 more)

### Community 29 - "Assembly & Group Endpoints"
Cohesion: 0.16
Nodes (10): create_assembly(), create_group(), create_operation(), get_assemblies_usecase(), AssembliesUseCase, GroupsUseCase, OperationsUseCase, AssemblyDef (+2 more)

### Community 30 - "Backend Request Schemas"
Cohesion: 0.20
Nodes (5): CellCreate, GroupCreate, OperationCreate, TestHierarchySchemas, field_validator

### Community 31 - "Database Config Endpoints"
Cohesion: 0.22
Nodes (8): discover_databases(), save_db_config(), test_db_config(), Config, DbConfigSchema, DbConfigUseCase, DbConfig, IDbConfigRepository

### Community 32 - "Remote Database API"
Cohesion: 0.20
Nodes (5): buildInsertQuery(), buildNameDataString(), DRIVERS, LinkSourceWizardModal(), Props

### Community 33 - "Dashboard UI Screenshots"
Cohesion: 0.24
Nodes (12): Cell Filter Chip Bar — All Cells, Column Assembly Manual A-E, Power L1/L2, Shaft Assembly, Shifter Assembly, Rolling Assembly, Welding, Actuators Assembly, App Header — NexTrace NHC logo, nav tabs (Monitor/Report/Workflow/DB Settings), active DB (NexTrace_CD6), user avatar, KPI Cards Section — Total Cells (L2:12), OP Groups (L3:136), Active Stations (L4:150), L2 Hierarchy Level — Production Cells (12 total), L3 Hierarchy Level — Operation Groups / Clusters (136 total), L4 Hierarchy Level — Active Stations / Registered Machines (150 total), Monitor View — main application tab showing station hierarchy, NexTrace Hierarchy Configurator — Monitor Dashboard UI (+4 more)

### Community 34 - "EPS Assembly Diagram"
Cohesion: 0.31
Nodes (11): Husillo de bolas + correa / Ball Screw + Belt (03), Fuelles / Bellows (07), Unidad de control / ECU (06), Motor eléctrico / Electric Assist Motor (05), Electric Power Steering (EPS) System Assembly, Carcasa / Housing (02), Soportes de anclaje / Mounting Brackets (08), Piñón / Pinion (04) (+3 more)

### Community 35 - "Hierarchy Table UI Design"
Cohesion: 0.25
Nodes (11): Assembly Column, Hierarchy Table View UI Screenshot, Mapped Status Column, OP160A: Shifter With Column Assembly — SD802434X01, OP 1045, LJCKT, Mapped, ONLINE, OP162A: TELE & RAKE — SD804173X02, OP 1050, LJCKT, ONLINE, OP165A: Final Assembly ARP Packout — SD802435X01, OP 1055, LJCKT, Mapped, ONLINE, OP165A: Packout Cell A — SD802435X02, OP 1060, AHRN, ONLINE, OP (Operation Number) Column (+3 more)

### Community 36 - "Machines Chart Component"
Cohesion: 0.20
Nodes (10): buildPath(), coords, dataPoints, dayLabels, MachinesChart(), PAD, Range, ranges (+2 more)

### Community 37 - "Workflow CRUD Endpoints"
Cohesion: 0.24
Nodes (10): create_workflow_project(), delete_operation(), delete_workflow_project(), _load_workflows(), delete, _save_workflows(), update_workflow_project(), WorkflowProjectCreate (+2 more)

### Community 38 - "Frontend NPM Scripts"
Cohesion: 0.22
Nodes (9): scripts, build, clean, dev, lint, preview, test:e2e, test:e2e:report (+1 more)

### Community 39 - "Financial Dashboard KPIs"
Cohesion: 0.50
Nodes (8): KPI Card — Avg. Monthly Growing: 3.21%, KPI Card — Increase in Client Numbers: 2.20%, Date Range Filter — 12 September 2024 to 12 Oktober 2024, Profit Trend Line Chart — Sep–Oct 2024 upward trend, KPI Card — Return Client Growth: 62.1%, KPI Card — Increase in Success Cases: 97.5%, Total Profit KPI — $102,524.20 (+20%), Financial Dashboard UI — Total Profit Analytics

### Community 40 - "Voice Commands Config"
Cohesion: 0.29
Nodes (6): AppActions, AppView, detectLang(), ES_WORDS, VOICE_COMMANDS, VoiceIntent

### Community 41 - "SP Record Pull Modal"
Cohesion: 0.32
Nodes (7): FIELD_LABELS, fmtTime(), getRunningStatus(), Phase, Props, RUNNING_STATUSES, SpRecordPullTestModal()

### Community 42 - "Playwright Test Failures"
Cohesion: 0.38
Nodes (7): IntroLoginView — Landing/Login React View, Top Problemas Panel — Dashboard Monitor, Playwright test failure screenshot: dashboard cell filter test stuck on IntroLoginView, Playwright Test Failure Screenshot: Top Problemas Panel (retry1), Playwright test result directory: Dashboard Monitor search input filtra estaciones retry1, Playwright Test Failure Screenshot: Dashboard Monitor search input filtra estaciones (retry1), Playwright test: dashboard cell filter — filters table (failed)

### Community 43 - "Cell UseCase Backend"
Cohesion: 0.40
Nodes (3): create_cell(), CellsUseCase, LineCell

### Community 44 - "TypeScript Build Errors"
Cohesion: 0.47
Nodes (6): FloatingActionButton.tsx — React component with TS2503 React namespace error, TypeScript Compiler Output (tsc errors), ProjectDetailModal.tsx — React component with TS2503 React namespace error, TS2503 Cannot find namespace React — missing React import or incorrect tsconfig jsx settings, SettingsView.tsx — component with TS2322 key property not in SidebarNavItemProps, TraceInputAnalizer.tsx — component with TS2698 spread type error and TS2322 key error

### Community 45 - "Dashboard Monitor Tests"
Cohesion: 0.47
Nodes (6): Header dark mode toggle button, Playwright Test Failure: Dashboard cards con valores numéricos (Chromium), Playwright Test Failure Screenshot — Dashboard Monitor (Chromium), Dashboard KPI cards with numeric values — test target not reached, Playwright test: dashboard shows Monitor title (Chromium), IntroLoginView — landing page shown instead of dashboard

### Community 46 - "Numeric Cards Test"
Cohesion: 0.40
Nodes (6): Playwright Test Failure Screenshot: Dashboard numeric cards test (retry1), E2E test: Dashboard — cards con valores numéricos (chromium retry1), Dark mode toggle button — top-right header icon, Get Started CTA button — dark rounded-full pill, triggers app entry, IntroLoginView — NexTrace Hierarchy Configurator landing page, Nexteer Automotive logo — top-left header branding

### Community 47 - "Test Failure Screenshots"
Cohesion: 0.40
Nodes (5): Test failure pattern: app on wrong route at assertion time, E2E test assertion: Dashboard Monitor view shows title 'Monitor', Playwright Test Failure Screenshot — Dashboard filter X button reset (retry 1), Playwright Test Failure Screenshot — Dashboard Monitor title check (retry1), IntroLoginView — App landing/login page shown on unauthenticated state

### Community 48 - "Frontend Package Metadata"
Cohesion: 0.40
Nodes (4): name, private, type, version

### Community 49 - "Activity Panel Component"
Cohesion: 0.40
Nodes (3): progress, rows, team

### Community 50 - "IntroLoginView Test Blocks"
Cohesion: 0.67
Nodes (4): IntroLoginView — Landing Screen (visible in test failure), Playwright Test Failure Screenshot — Dashboard Top Problemas (Chromium), Playwright Test Case — Dashboard Monitor muestra el panel Top Problemas, Test Failure Root Cause — App on IntroLoginView Instead of Dashboard

### Community 53 - "Cell Dropdown E2E Test"
Cohesion: 1.00
Nodes (3): Playwright test — Dashboard muestra el dropdown de celdas, IntroLoginView — Intro/Login landing page component, Playwright Test Failure Screenshot — Dashboard cell dropdown test (retry1)

### Community 54 - "Machine Monitor E2E Test"
Cohesion: 1.00
Nodes (3): E2E Test: Dashboard Monitor de Máquinas con la gráfica, Playwright Test Failure Screenshot: Dashboard Machine Monitor (retry1), IntroLoginView — UI State (landing screen visible during dashboard test)

### Community 55 - "View All Click E2E Test"
Cohesion: 1.00
Nodes (3): IntroLoginView — Landing/Login View, Playwright Test Failure Screenshot: Dashboard View All Click, Test Failure: Dashboard View All — Auth State Missing

### Community 56 - "Overlay Filter Reset Test"
Cohesion: 1.00
Nodes (3): E2E Test: Dashboard overlay resetea los filtros, IntroLoginView — Landing/Login Page Component, Playwright Test Failure Screenshot — Dashboard Overlay Filter Reset (chromium retry1)

## Knowledge Gaps
- **250 isolated node(s):** `name`, `private`, `version`, `type`, `dev` (+245 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `dependencies` connect `Frontend Runtime Dependencies` to `Dotenv Package`, `Frontend Domain Entities & Excel`, `Motion Animation Library`, `React Package`, `Frontend Package Metadata`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Why does `xlsx` connect `Frontend Domain Entities & Excel` to `Frontend Runtime Dependencies`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `name`, `private`, `version` to the rest of the system?**
  _250 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Backend SQL Repositories` be split into smaller, more focused modules?**
  _Cohesion score 0.061088485746019994 - nodes in this community are weakly interconnected._
- **Should `Frontend Domain Entities & Excel` be split into smaller, more focused modules?**
  _Cohesion score 0.05706214689265537 - nodes in this community are weakly interconnected._
- **Should `Frontend App & Execution Pipeline` be split into smaller, more focused modules?**
  _Cohesion score 0.0593990216631726 - nodes in this community are weakly interconnected._
- **Should `Database Manager` be split into smaller, more focused modules?**
  _Cohesion score 0.06207482993197279 - nodes in this community are weakly interconnected._