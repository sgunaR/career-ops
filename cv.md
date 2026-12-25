# Guna Sekhar

**Full Stack + Applied AI  ·  SAP BTP & CPI Consultant**

## Contact

- Email: hi@sguna.dev
- Phone: 6309665267
- LinkedIn: https://www.linkedin.com/in/sgunaar/
- Portfolio: https://sguna.dev
- GitHub: https://github.com/sgunaR
- Location: Hyderabad, Telangana, India

## Summary

Software engineer with ~2.5 years of experience shipping full-stack and backend systems with Applied AI, and delivering enterprise SAP BTP / CPI work in the same career. On the product side: Node.js, React/Next.js, FastAPI, MCP/agent tooling, and end-to-end deployment (Docker, Kubernetes, AWS). On the SAP side: Integration Suite iFlows, Cloud Foundry & Kyma administration, and Joule / Generative AI Hub. Bridges both with MCP/FastAPI services that connect AI tools to SAP Integration Suite and S/4HANA — reliability and security first.

## Core Competencies

### Full-Stack + Applied AI & Deployment
- AI-driven multi-agent code review platform (security, quality, architecture) across enterprise repos
- Python / SQLAlchemy backends; Azure SQL & SQLite; interactive HTML/JS dashboards
- Azure DevOps CI/CD, Azure Blob Storage, SharePoint (Microsoft Graph), Key Vault, Entra ID
- MCP / FastMCP, CrewAI / LangGraph; Docker, Kubernetes, Terraform, CI/CD, Azure, AWS

### SAP BTP & CPI
- SAP BTP Integration Suite / CPI — iFlows across SAP and non-SAP systems
- SAP BTP administration: Cloud Foundry (subaccounts, spaces, entitlements) and Kyma workloads
- Destinations, Cloud Connector, IAS/IPS, API Management; Joule and Generative AI Hub
- PI/PO → Integration Suite migration assessments; 250+ Postman/SOAP UI test scenarios

## Skills

### Full-Stack & Applied AI
Python, JavaScript, TypeScript, FastAPI, Node.js, NestJS, React, Next.js, SQLAlchemy, LLMs, RAG, AI Agents, LLM Evaluation, OpenAI API, LangGraph, CrewAI, MCP, FastMCP, REST, GraphQL, WebSockets, gRPC, OAuth 2.0, Event-Driven Architecture, PostgreSQL, MSSQL, Azure SQL, SQLite, NoSQL (MongoDB, Redis, DynamoDB), AWS SQS/SNS, Azure DevOps, Azure Blob Storage, SharePoint, Microsoft Graph API, Azure Key Vault, Entra ID, Snyk, PowerShell, HTML/JS dashboards

### SAP BTP & CPI
SAP BTP (Cloud Foundry & Kyma administration), SAP BTP Integration Suite, SAP CPI, iFlows, Groovy, SAP API Management, SAP Cloud Connector, Destinations, IAS/IPS, XSUAA, PI/PO Migration Assessment, SOAP, OData, IDoc, SFTP, JMS, AS2, SAP HANA, SAP ECC, SAP S/4HANA (On-Premise/RISE/Public Cloud), SAP Concur, SAP SuccessFactors, SAP Joule, SAP Generative AI Hub, SAP Event Mesh, SAP Graph, SAP Integration Advisor, MTA, Figaf

### Cloud
Docker, Docker Compose, Kubernetes, Terraform, CI/CD, Azure, AWS (EC2, VPC, CloudFormation, SSM), Nginx, Caddy, DNS

### Testing
Unit, Integration and Performance Testing, Jest, React Testing Library, Pytest, Playwright, Postman, SOAP UI

### Ways of Working
Agile, Technical Documentation (HLD/LLD)

### Soft Skills
Leadership, Cross-functional Collaboration, Problem Solving, Communication

## Experience

### Proclink — Hyderabad, India
**Software Developer**
May 2024 - Present

**Full-Stack, Applied AI & Deployment — Autonomous Code Review Agent**
- Built and maintained a parallel multi-agent analysis engine (9 autonomous subagents) that reviews security, quality, and architecture across 10+ enterprise repositories, cutting full-repository analysis time from 15–20 minutes to 3–5 minutes.
- Implemented OWASP Top 10/CWE-mapped security scanning with Snyk, and fixed a critical bug that silently discarded all findings from multi-project dependency scans.
- Authored and maintained reusable Azure DevOps pipeline templates (YAML) for 10+ internal applications, with report history kept in Azure Blob Storage and published to SharePoint via Microsoft Graph API.
- Migrated pipeline secrets management to Azure Key Vault with Entra ID token-based authentication, using environment-aware (DEV/TEST/PROD) secret retrieval across all application pipelines.
- Built dialect-agnostic database access with SQLAlchemy (SQLite for local dev, Azure SQL for production) and a filesystem fallback, and fixed a production defect that caused intermittent login failures.
- Developed interactive HTML dashboards (organization → project → repository) covering 1,000+ tracked issues, with content-based fingerprinting to separate new, persisting, and resolved findings.

**SAP BTP Administration, Integration Suite & CPI**
- Designed and delivered iFlows on SAP BTP Integration Suite connecting Coupa, Salesforce, ServiceNow, Blue Planner, and Blue Yonder via SFTP, SOAP, IDoc, OData, JMS, and AS2, with Groovy transformations, retries, exception handling, and logging to enterprise observability tools; applied clean-core principles to keep integrations upgrade-safe.
- Administered SAP BTP across Cloud Foundry and Kyma environments (subaccounts, spaces, entitlements, workloads).
- Configured BTP security and identity: Destinations, SAP Cloud Connector, IAS/IPS, role collections, and trust configuration.
- Strengthened security with OAuth 2.0, mTLS, PGP encryption, and SAP API Management policies. Result: 100% of partner API calls encrypted and authenticated; compliance audit approved without findings.
- Implemented event-driven architecture (SAP Event Mesh, Solace, JMS, AEM) and supported EDI mappings (850/855/856/810) using SAP Integration Advisor.
- Configured and enabled Joule, and built AI-enabled iFlows that integrate SAP data with AI services, using SAP's Generative AI Hub.
- Led testing with Postman and SOAP UI across 250+ scenarios (unit, integration, performance); supported cutover and hypercare, delivering 99.2% uptime during go-live with zero data loss.
- Performed SAP PI/PO to Integration Suite migration assessments using SAP's native approach and Figaf; produced high-level and low-level designs, and mentored team members in a distributed agile setup.

### eSource Solutions — The Woodlands, TX (Remote)
**SAP AI Engineer (Freelance)**
April 2026 - June 2026

- Built an AI-aware integration layer bridging MCP-based tools and SAP S/4HANA, using SAP BTP as the backbone.
- Engineered multiple MCP endpoints on SAP BTP Cloud Foundry, then consolidated them into a single FastMCP backend using dynamic tool registration, cutting cloud spend by ~70%. Result: new AI tools added in hours, not days; zero-downtime deployments.
- Built a FastAPI-based MCP server translating natural-language requests from AI tools (Claude Desktop) into structured calls to SAP Integration Suite iFlows. Result: 90%+ accuracy on 50+ test requests; AI agents could query enterprise data without custom coding.
- Applied agentic AI patterns to SAP BTP workflows: tool calling (agents select which iFlow to invoke), orchestration, memory and state handling across multi-step workflows, and safe action boundaries (validation gates before touching SAP).
- Designed RAG-style retrieval: queried SAP HANA CDS views and OData APIs, materialized results for LLM context, and returned grounded responses with fallback behavior when data is missing.
- Owned delivery end-to-end across MCP, FastAPI, SAP BTP, Cloud Connector, and S/4HANA, prioritizing reliability and security.

### FlowGen Labs — San Francisco Bay Area, USA (Remote)
**SAP AI Engineer (Freelance)**
August 2025 - February 2026

- Delivered intelligent enterprise automation for SAP transformation programs, evaluating Figaf and custom AI workflows to define migration strategy.
- Built the core AI engineering stack: Next.js frontend, XSUAA SSO, FastAPI backend services, CrewAI orchestration, and OpenAI as the LLM provider.
- Designed an SAP BTP Integration Suite MCP server with a Cloud Foundry proxy layer for secure on-premise connectivity.
- Built evaluation loops (offline test sets for prompt variants and retrieval quality, online monitoring of latency, cost, and user feedback) to catch AI behavior regressions early.
- Classified CDS views into RICEFW categories to support ECC modernization and migration planning, and applied HANA data modeling for AI retrieval: optimized for query flexibility and materialization, not just OLTP normalization.

## Projects

### IntelliopS4: Agentic AI Platform for SAP S/4HANA
**Full-Stack & DevOps Developer**
https://app.intelliops4.ai

Tech: TypeScript, NestJS, React, PostgreSQL, Redis, MCP, SAP Graph (OData v4), Docker, AWS (EC2, VPC, CloudFormation, SSM), Caddy, GoDaddy DNS

**Development**
- Co-developed a multi-tenant SaaS platform where users query live SAP warehouse, purchasing and finance data in plain English, with human approval for SAP writes.
- Integrated SAP Graph into the AI chat and analytics tools, with self-service onboarding that detects what each customer's SAP system exposes.
- Fixed cross-organization data leaks in SAP connections, caches and approval policies, and added organization-scoped admin access.
- Built AI chat answers for revenue, top customers and open receivables, handling SAP reads of up to 80,000 rows.

**DevOps & Cloud**
- Automated AWS provisioning with CloudFormation: VPC, public subnet, security group, Elastic IP and an EC2 instance that installs Docker and starts the application on first boot.
- Containerized the production stack with Docker Compose, including per-service memory limits, health checks, and PostgreSQL and Redis kept off the public internet.
- Cut the frontend image from 424 MB to 77 MB and its memory use from 173 MB to 8.4 MB by replacing the development server with an Nginx static build.
- Configured GoDaddy DNS to point the app's domain to EC2, with a Caddy reverse proxy providing automatic HTTPS through Let's Encrypt.
- Released a production update through AWS SSM without SSH, with a database backup, rollback files and about 13 seconds of API downtime.

### CPI AutoPilot: AI Copilot for SAP Integration Suite
https://chromewebstore.google.com/detail/cpi-autopilot/oiodnaiafdllbjpecamknbnlggckmfog

Tech: TypeScript, React, WXT, Python, FastAPI, PostgreSQL, Docker, Render, Vitest, Pytest, Playwright

- Co-developed an AI copilot for SAP Integration Suite, published on the Chrome Web Store with 90+ users, that explains, builds, changes and troubleshoots iFlows through chat.
- Browser extension in React and TypeScript with a FastAPI backend on PostgreSQL, containerized with Docker, with Google sign-in and automatic fallback between AI providers.
- Approval workflow for SAP changes, with a snapshot before each write, verification afterwards and read-only production tenants.
- Personal data and secrets masked in the browser before reaching the AI service.

## Education

### Malla Reddy Engineering College — Hyderabad, India
**Bachelor of Technology — Computer Science**

## Languages

- English (Professional Working)
