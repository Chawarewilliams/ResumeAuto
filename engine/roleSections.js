/**
 * ResumeAuto Engine — 4 Multi-Track Role Sections Manager
 * Provides 4 dedicated outreach tracks with role-specific email templates,
 * targeted resumes, and distinct recipient queues:
 * 1. 📊 Data Analyst
 * 2. 🐍 Python Developer
 * 3. 💻 Full Stack Developer
 * 4. 🧠 AI Developer
 */

const fs = require("fs");
const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

const ROLE_SECTIONS_FILE = path.resolve("./role_sections.json");
let _sectionsCache = null;
let _sectionsMtimeMs = -1;
const _leadCountCache = new Map();

const DEFAULT_SECTIONS = {
  data_analyst: {
    id: "data_analyst",
    name: "Data Analyst",
    shortTitle: "Data Analyst",
    icon: "📊",
    color: "#38bdf8",
    badge: "SQL · Pandas · BI · ETL",
    tags: ["data", "analyst", "sql", "pandas", "numpy", "powerbi", "tableau", "bi", "analytics", "etl"],
    emailFile: "emails_data_analyst.txt",
    senderEmail: process.env.GMAIL_ADDRESS || "Milinchaware@gmail.com",
    senderName: "Milin Chaware | Data Analyst",
    resumeFile: "Milin_Chaware_Data_Resume.pdf",
    fallbackResume: "Milin_Chaware_Resume.pdf",
    subject: "Data Analyst Application — SQL · Pandas · BI Analytics | Milin Chaware (Immediate Joiner) {company}",
    plainText: `Hi {name},

I'm Milin Chaware, a Data & Business Analyst with 4+ years of experience transforming complex raw datasets into actionable insights, automated KPI dashboards, and high-efficiency ETL pipelines.

Key highlights of what I can deliver for {company}:
• Large-Scale Data Wrangling: Processed 2M+ records daily using Python (Pandas, NumPy) and optimized PostgreSQL/MySQL queries
• Advanced SQL Analytics: Complex queries, window functions, CTEs, automated data cleansing, and data validation frameworks
• Business Intelligence & Visualizations: Built automated reporting dashboards (PowerBI/Tableau/Metabase) driving operational decisions
• Pipeline Automation: Automated recurring manual reports into automated cron/API jobs, reducing turnaround time by 60%
• Cross-functional Impact: Bridging technical database models with business stakeholder KPIs to uncover growth bottlenecks

Technical Toolkit: SQL (PostgreSQL, MySQL) · Python (Pandas, NumPy) · Power BI · Tableau · Excel / Google Sheets · ETL Automation · Git

I am an immediate joiner with zero notice period. My targeted Data Analyst resume is attached for your review.

I would welcome a brief conversation regarding any current or upcoming analytical opportunities with {company}.

Best regards,
Milin Chaware
Phone: +91 7620369988
Email: milinchaware9@gmail.com
LinkedIn: https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/`,
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14.5px; line-height: 1.6; color: #1f2937; max-width: 650px;">
  <p style="margin: 0 0 16px 0;">Hi {name},</p>
  <p style="margin: 0 0 16px 0;">I'm <strong>Milin Chaware</strong> — a <strong>Data &amp; Business Analyst</strong> with <strong>4+ years of experience</strong> transforming high-volume raw datasets into clear insights, automated KPI dashboards, and optimized ETL pipelines. I would love to explore opportunities {company}.</p>
  
  <p style="margin: 0 0 8px 0; font-weight: 700; color: #0284c7;">Quick snapshot of what I bring to {company}:</p>
  <ul style="margin: 0 0 16px 0; padding-left: 20px;">
    <li style="margin-bottom: 6px;"><strong>High-Throughput Data Wrangling:</strong> Processed <strong>2M+ records/day</strong> using Python (Pandas, NumPy) and optimized SQL workflows.</li>
    <li style="margin-bottom: 6px;"><strong>Advanced SQL &amp; Modeling:</strong> Complex joins, window functions, CTEs, schema indexing, and database profiling (PostgreSQL / MySQL).</li>
    <li style="margin-bottom: 6px;"><strong>BI &amp; Executive Dashboards:</strong> Automated dashboards (Power BI / Tableau / Metabase) translating raw metrics into clear leadership decisions.</li>
    <li style="margin-bottom: 6px;"><strong>Reporting Automation:</strong> Converted repetitive weekly reporting into automated scheduled tasks, cutting manual overhead by <strong>60%</strong>.</li>
  </ul>
  
  <p style="margin: 0 0 16px 0;"><strong>Core Stack:</strong> SQL &bull; Python (Pandas, NumPy) &bull; Power BI &bull; Tableau &bull; ETL Pipelines &bull; Data Cleansing &bull; PostgreSQL &bull; AWS</p>
  <p style="margin: 0 0 16px 0;">I am an <strong>immediate joiner (zero notice period)</strong>. My tailored Data Analyst resume is attached for your review.</p>
  
  <p style="margin: 0; line-height: 1.6;">
    Best regards,<br>
    <strong>Milin Chaware</strong><br>
    Data Analyst<br>
    Phone: +91 7620369988<br>
    Email: <a href="mailto:milinchaware9@gmail.com" style="color: #0284c7; text-decoration: none;">milinchaware9@gmail.com</a><br>
    LinkedIn: <a href="https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/" style="color: #0284c7; text-decoration: none;">linkedin.com/in/milin-chaware-9a1b4b1a7</a>
  </p>
</div>`
  },

  python_developer: {
    id: "python_developer",
    name: "Python Developer",
    shortTitle: "Python Dev",
    icon: "🐍",
    color: "#34d399",
    badge: "FastAPI · Django · Microservices · PostgreSQL",
    tags: ["python", "django", "fastapi", "drf", "backend", "api", "microservices", "redis", "celery", "postgresql"],
    emailFile: "emails_python_developer.txt",
    senderEmail: process.env.GMAIL_ADDRESS || "Milinchaware@gmail.com",
    senderName: "Milin Chaware | Python Developer",
    resumeFile: "Milin_Chaware_Resume.pdf",
    fallbackResume: "Milin_Chaware_Resume.pdf",
    subject: "Python Backend Developer (4+ Yrs Exp) — {company} | Immediate Joiner",
    plainText: `Hi {name},

I'm Milin Chaware — a Senior Python Backend Developer with 4+ years of experience engineering high-performance REST APIs, event-driven architectures, and distributed backend systems.

Quick snapshot of what I bring to {company}:
• 15+ Production APIs built with Django DRF and FastAPI (handling 50K+ daily requests)
• Cut PostgreSQL query times by 40% through query profiling, composite indexing, and Redis caching layers
• Asynchronous Architecture: Scaled background job processing with Celery, Redis queues, and WebSocket streams
• Cloud Infrastructure: Containerized Docker deployments on AWS (EC2, S3) with 99.9% uptime
• Data Systems: Designed pipelines processing 2M+ records daily in energy-tech production environments

Core Stack: Python · FastAPI · Django DRF · PostgreSQL · MySQL · Redis · Celery · Docker · AWS · Microservices

I am an immediate joiner with zero notice period. My resume is attached for your review.

I would love to jump on a quick call if {company} is looking for a backend engineer.

Best regards,
Milin Chaware
Phone: +91 7620369988
Email: milinchaware9@gmail.com
LinkedIn: https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/`,
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14.5px; line-height: 1.6; color: #1f2937; max-width: 650px;">
  <p style="margin: 0 0 16px 0;">Hi {name},</p>
  <p style="margin: 0 0 16px 0;">I'm <strong>Milin Chaware</strong> — a <strong>Python Backend Developer</strong> with <strong>4+ years</strong> of hands-on experience architecting scalable REST APIs, distributed microservices, and database optimizations. I'd love to explore engineering opportunities {company}.</p>
  
  <p style="margin: 0 0 8px 0; font-weight: 700; color: #059669;">Quick snapshot of what I bring to {company}:</p>
  <ul style="margin: 0 0 16px 0; padding-left: 20px;">
    <li style="margin-bottom: 6px;"><strong>15+ Production APIs:</strong> Engineered with <strong>FastAPI &amp; Django DRF</strong> serving 50K+ daily requests.</li>
    <li style="margin-bottom: 6px;"><strong>40% Faster Database Queries:</strong> Profiling, composite indexes, and Redis caching for PostgreSQL &amp; MySQL.</li>
    <li style="margin-bottom: 6px;"><strong>Async Processing:</strong> High-reliability background task queues with <strong>Celery &amp; Redis</strong>.</li>
    <li style="margin-bottom: 6px;"><strong>DevOps &amp; Cloud:</strong> Production Docker containerization, AWS (EC2, S3) deployments with 99.9% uptime.</li>
  </ul>
  
  <p style="margin: 0 0 16px 0;"><strong>Core Stack:</strong> Python &bull; FastAPI &bull; Django &bull; PostgreSQL &bull; Redis &bull; Celery &bull; Docker &bull; AWS</p>
  <p style="margin: 0 0 16px 0;">I am an <strong>immediate joiner (zero notice period)</strong>. My resume is attached for your review.</p>
  
  <p style="margin: 0; line-height: 1.6;">
    Best regards,<br>
    <strong>Milin Chaware</strong><br>
    Senior Python Backend Developer<br>
    Phone: +91 7620369988<br>
    Email: <a href="mailto:milinchaware9@gmail.com" style="color: #059669; text-decoration: none;">milinchaware9@gmail.com</a><br>
    LinkedIn: <a href="https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/" style="color: #059669; text-decoration: none;">linkedin.com/in/milin-chaware-9a1b4b1a7</a>
  </p>
</div>`
  },

  fullstack_developer: {
    id: "fullstack_developer",
    name: "Full Stack Developer",
    shortTitle: "Full Stack",
    icon: "💻",
    color: "#818cf8",
    badge: "Python · React · JavaScript · End-to-End",
    tags: ["fullstack", "full stack", "react", "frontend", "javascript", "typescript", "ui", "tailwind", "python", "fastapi", "django"],
    emailFile: "emails_fullstack_developer.txt",
    senderEmail: process.env.GMAIL_ADDRESS || "Milinchaware@gmail.com",
    senderName: "Milin Chaware | Full Stack Developer",
    resumeFile: "Milin_Chaware_FullStack_Resume.pdf",
    fallbackResume: "Milin_Chaware_Resume.pdf",
    subject: "Full Stack Developer (Python + React) — {company} | Milin Chaware (Immediate Joiner)",
    plainText: `Hi {name},

I'm Milin Chaware — a Full Stack Developer with 4+ years of experience delivering complete web applications from modern reactive frontends to robust, scalable Python backend architectures.

What I can contribute to {company}:
• Full Product Ownership: Architecting seamless features across both UI (React, JavaScript, modern CSS/Tailwind) and backend APIs (FastAPI, Django DRF)
• Responsive User Interfaces: Built interactive client dashboards, responsive stateful components, and real-time WebSocket feeds
• Backend & Database Excellence: High-concurrency RESTful APIs, relational schema design (PostgreSQL/MySQL), and Redis caching
• DevOps Integration: Automated deployments using Docker containers and cloud infrastructure on AWS (EC2, S3)
• Performance Optimization: End-to-end latency reduction through client bundle optimization, API batching, and query indexing

Full Stack: Python · React · JavaScript/TypeScript · FastAPI · Django · HTML5/Tailwind · PostgreSQL · Redis · Docker · AWS

I am an immediate joiner (0 notice period). My Full Stack resume is attached for your review.

I would be thrilled to discuss how my end-to-end engineering skills can support {company}.

Best regards,
Milin Chaware
Phone: +91 7620369988
Email: milinchaware9@gmail.com
LinkedIn: https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/`,
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14.5px; line-height: 1.6; color: #1f2937; max-width: 650px;">
  <p style="margin: 0 0 16px 0;">Hi {name},</p>
  <p style="margin: 0 0 16px 0;">I'm <strong>Milin Chaware</strong> — a <strong>Full Stack Developer</strong> with <strong>4+ years of experience</strong> delivering end-to-end web products: modern, reactive frontends paired with resilient Python backend services. I'd love to connect regarding opportunities {company}.</p>
  
  <p style="margin: 0 0 8px 0; font-weight: 700; color: #4f46e5;">What I bring across the full stack to {company}:</p>
  <ul style="margin: 0 0 16px 0; padding-left: 20px;">
    <li style="margin-bottom: 6px;"><strong>End-to-End Feature Delivery:</strong> From pixel-perfect <strong>React &amp; JavaScript/TypeScript</strong> UIs to rock-solid <strong>FastAPI / Django</strong> APIs.</li>
    <li style="margin-bottom: 6px;"><strong>Real-Time Applications:</strong> State management, reusable component libraries, and live WebSocket client-server streaming.</li>
    <li style="margin-bottom: 6px;"><strong>High-Performance Data Layer:</strong> PostgreSQL, MySQL, Redis cache layers, with 40% query performance improvements.</li>
    <li style="margin-bottom: 6px;"><strong>Cloud &amp; DevOps:</strong> Containerized Docker staging/production, CI/CD pipelines, and AWS infrastructure management.</li>
  </ul>
  
  <p style="margin: 0 0 16px 0;"><strong>Tech Stack:</strong> Python &bull; React &bull; JavaScript/TypeScript &bull; FastAPI &bull; Django &bull; Tailwind CSS &bull; PostgreSQL &bull; Docker &bull; AWS</p>
  <p style="margin: 0 0 16px 0;">I am an <strong>immediate joiner (zero notice period)</strong>. My Full Stack resume is attached for reference.</p>
  
  <p style="margin: 0; line-height: 1.6;">
    Best regards,<br>
    <strong>Milin Chaware</strong><br>
    Full Stack Developer<br>
    Phone: +91 7620369988<br>
    Email: <a href="mailto:milinchaware9@gmail.com" style="color: #4f46e5; text-decoration: none;">milinchaware9@gmail.com</a><br>
    LinkedIn: <a href="https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/" style="color: #4f46e5; text-decoration: none;">linkedin.com/in/milin-chaware-9a1b4b1a7</a>
  </p>
</div>`
  },

  ai_developer: {
    id: "ai_developer",
    name: "AI Developer",
    shortTitle: "AI & GenAI",
    icon: "🧠",
    color: "#c084fc",
    badge: "LLMs · LangChain · RAG · Agents · Vector DBs",
    tags: ["ai", "ml", "machine learning", "genai", "generative ai", "llm", "langchain", "rag", "agents", "nlp", "vector", "chromadb"],
    emailFile: "emails_ai_developer.txt",
    senderEmail: process.env.GMAIL_ADDRESS || "Milinchaware@gmail.com",
    senderName: "Milin Chaware | AI Developer",
    resumeFile: "Milin_Chaware_AI_Resume.pdf",
    fallbackResume: "Milin_Chaware_Resume.pdf",
    subject: "AI Developer / GenAI Engineer — {company} | Milin Chaware (LLMs, RAG & Agents)",
    plainText: `Hi {name},

I'm Milin Chaware — an AI & Backend Developer with 4+ years of engineering experience, specializing in Generative AI applications, Retrieval-Augmented Generation (RAG) pipelines, and autonomous AI agents.

What I can build and scale for {company}:
• Production Generative AI Applications: Built scalable LLM integrations with OpenAI, Gemini, and open-source models using LangChain and LlamaIndex
• Advanced RAG Architectures: Hybrid search, semantic chunking, and metadata filtering with Vector Databases (ChromaDB, FAISS, Pinecone)
• Autonomous AI Agents: Multi-step agentic workflows with dynamic function-calling, schema validation, and self-healing memory
• High-Throughput Inference Backend: Engineered low-latency Python (FastAPI) microservices with Redis caching for token streams
• Prompt Engineering & Evaluation: Systematic evaluation pipelines, guardrails, and context-window optimizations

AI Stack: Python · LangChain · LlamaIndex · RAG · OpenAI / Gemini / Claude APIs · Vector DBs (Chroma/FAISS) · FastAPI · Docker · AWS

I am an immediate joiner with zero notice period. My targeted AI Developer resume is attached for your review.

I would love to discuss how I can contribute to AI initiatives at {company}.

Best regards,
Milin Chaware
Phone: +91 7620369988
Email: milinchaware9@gmail.com
LinkedIn: https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/`,
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14.5px; line-height: 1.6; color: #1f2937; max-width: 650px;">
  <p style="margin: 0 0 16px 0;">Hi {name},</p>
  <p style="margin: 0 0 16px 0;">I'm <strong>Milin Chaware</strong> — an <strong>AI &amp; Backend Developer</strong> with <strong>4+ years of experience</strong> building production Generative AI applications, Retrieval-Augmented Generation (RAG) systems, and autonomous agent workflows. I would love to explore AI opportunities {company}.</p>
  
  <p style="margin: 0 0 8px 0; font-weight: 700; color: #9333ea;">Snapshot of what I bring to {company}:</p>
  <ul style="margin: 0 0 16px 0; padding-left: 20px;">
    <li style="margin-bottom: 6px;"><strong>Production GenAI &amp; LLMs:</strong> Hands-on integration of OpenAI, Gemini, and open-weights models via <strong>LangChain &amp; LlamaIndex</strong>.</li>
    <li style="margin-bottom: 6px;"><strong>Enterprise RAG Systems:</strong> Semantic search, metadata re-ranking, and vector embeddings using <strong>ChromaDB, FAISS &amp; Pinecone</strong>.</li>
    <li style="margin-bottom: 6px;"><strong>Autonomous AI Agents:</strong> Tool-calling, structured JSON outputs, guardrails, and persistent multi-turn conversational memory.</li>
    <li style="margin-bottom: 6px;"><strong>High-Speed Python Backend:</strong> Scalable <strong>FastAPI microservices</strong> with streaming responses and Redis inference caching.</li>
  </ul>
  
  <p style="margin: 0 0 16px 0;"><strong>Core AI Stack:</strong> Python &bull; LLMs &bull; LangChain &bull; RAG &bull; Vector Databases &bull; Autonomous Agents &bull; FastAPI &bull; Docker &bull; AWS</p>
  <p style="margin: 0 0 16px 0;">I am an <strong>immediate joiner (zero notice period)</strong>. My targeted AI Developer resume is attached for your review.</p>
  
  <p style="margin: 0; line-height: 1.6;">
    Best regards,<br>
    <strong>Milin Chaware</strong><br>
    AI &amp; Backend Developer<br>
    Phone: +91 7620369988<br>
    Email: <a href="mailto:milinchaware9@gmail.com" style="color: #9333ea; text-decoration: none;">milinchaware9@gmail.com</a><br>
    LinkedIn: <a href="https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/" style="color: #9333ea; text-decoration: none;">linkedin.com/in/milin-chaware-9a1b4b1a7</a>
  </p>
</div>`
  }
};

/**
 * Load sections from disk, merged with defaults.
 */
function loadRoleSections() {
  let mtimeMs = -1;
  try {
    if (fs.existsSync(ROLE_SECTIONS_FILE)) {
      mtimeMs = fs.statSync(ROLE_SECTIONS_FILE).mtimeMs;
    }
  } catch (_) {}
  if (_sectionsCache && _sectionsMtimeMs === mtimeMs) {
    return { activeSectionId: _sectionsCache.activeSectionId, sections: { ..._sectionsCache.sections } };
  }

  const data = safeReadJsonSync(ROLE_SECTIONS_FILE, null);
  const activeSectionId = data?.activeSectionId || "python_developer";
  const sections = { ...DEFAULT_SECTIONS };

  if (data && data.sections) {
    for (const [key, val] of Object.entries(data.sections)) {
      if (sections[key]) {
        sections[key] = { ...sections[key], ...val };
      } else {
        sections[key] = val;
      }
    }
  }

  _sectionsMtimeMs = mtimeMs;
  _sectionsCache = { activeSectionId, sections: { ...sections } };
  return { activeSectionId, sections };
}

/**
 * Save sections atomically to disk.
 */
function saveRoleSections(data) {
  atomicWriteJsonSync(ROLE_SECTIONS_FILE, data);
  _sectionsCache = null;
  _sectionsMtimeMs = -1;
}

/**
 * Get active section object.
 */
function getActiveSection() {
  const { activeSectionId, sections } = loadRoleSections();
  return sections[activeSectionId] || sections.python_developer || Object.values(sections)[0];
}

/**
 * Set active section by id.
 */
function setActiveSection(sectionId) {
  const current = loadRoleSections();
  if (!current.sections[sectionId]) {
    throw new Error(`Section "${sectionId}" not found. Valid sections: ${Object.keys(current.sections).join(", ")}`);
  }
  current.activeSectionId = sectionId;
  saveRoleSections(current);
  return current.sections[sectionId];
}

/**
 * Update a specific section.
 */
function updateSection(id, updates) {
  const current = loadRoleSections();
  if (!current.sections[id]) {
    throw new Error(`Section "${id}" not found`);
  }
  current.sections[id] = { ...current.sections[id], ...updates };
  saveRoleSections(current);
  return current.sections[id];
}

/**
 * Count valid email leads in a file on disk.
 */
function countLeadsInFile(filename, baseDir = ".") {
  if (!filename) return 0;
  const filePath = path.resolve(baseDir, filename);
  if (!fs.existsSync(filePath)) {
    _leadCountCache.delete(filePath);
    return 0;
  }
  try {
    const st = fs.statSync(filePath);
    const sig = `${st.mtimeMs}:${st.size}`;
    const cached = _leadCountCache.get(filePath);
    if (cached && cached.sig === sig) {
      return cached.count;
    }
    const content = fs.readFileSync(filePath, "utf8");
    const lines = content.split("\n");
    let count = 0;
    for (let i = 0; i < lines.length; i++) {
      const clean = lines[i].trim();
      if (clean && !clean.startsWith("#") && clean.includes("@")) {
        count++;
      }
    }
    _leadCountCache.set(filePath, { sig, count });
    return count;
  } catch (_) {
    return 0;
  }
}

/**
 * Get all sections enriched with lead counts and resume existence.
 */
function getAllSectionsWithStats(baseDir = ".") {
  const { activeSectionId, sections } = loadRoleSections();
  const list = Object.values(sections).map(sec => {
    const leadCount = countLeadsInFile(sec.emailFile, baseDir);
    const resumePath = path.resolve(baseDir, sec.resumeFile);
    let resumeExists = fs.existsSync(resumePath);
    let effectiveResume = sec.resumeFile;

    if (!resumeExists && sec.fallbackResume) {
      const fallbackPath = path.resolve(baseDir, sec.fallbackResume);
      if (fs.existsSync(fallbackPath)) {
        resumeExists = true;
        effectiveResume = sec.fallbackResume;
      }
    }

    return {
      ...sec,
      senderEmail: sec.senderEmail || process.env.GMAIL_ADDRESS || "Milinchaware@gmail.com",
      senderName: sec.senderName || `Milin Chaware | ${sec.name}`,
      isActive: sec.id === activeSectionId,
      leadCount,
      resumeExists,
      effectiveResume
    };
  });

  return { activeSectionId, sections: list };
}

/**
 * Get raw text content of leads for a section.
 */
function getSectionLeads(sectionId, baseDir = ".") {
  const { sections } = loadRoleSections();
  const sec = sections[sectionId];
  if (!sec || !sec.emailFile) return "";
  const filePath = path.resolve(baseDir, sec.emailFile);
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8");
}

/**
 * Save raw text content of leads for a section.
 */
function saveSectionLeads(sectionId, content, baseDir = ".") {
  const { sections } = loadRoleSections();
  const sec = sections[sectionId];
  if (!sec || !sec.emailFile) throw new Error("Invalid section id or emailFile missing");
  const filePath = path.resolve(baseDir, sec.emailFile);
  fs.writeFileSync(filePath, content, "utf8");
  _leadCountCache.delete(filePath);
  return countLeadsInFile(sec.emailFile, baseDir);
}

module.exports = {
  ROLE_SECTIONS_FILE,
  DEFAULT_SECTIONS,
  loadRoleSections,
  saveRoleSections,
  getActiveSection,
  setActiveSection,
  updateSection,
  countLeadsInFile,
  getAllSectionsWithStats,
  getSectionLeads,
  saveSectionLeads
};
