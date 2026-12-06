import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  buildSkillGraph,
  computeAffectedSubgraph,
  cosineSimilarity,
  fetchOpenAiCompatibleEmbeddings,
  previewContextSlimming,
  querySkillGraph,
  readAliasesDocument,
  resolveBgeM3Config,
  SkillParseCache,
  syncSkillEmbeddingsCache,
} from '../packages/core/dist/index.js';

function legacyScoreNode(node, queryLower, queryTokens) {
  if (node.role === 'ghost-missing') return 0;
  const idLower = node.id.toLowerCase();
  const nameLower = node.name.toLowerCase();
  const descLower = node.description.toLowerCase();
  const headingsLower = node.headings.map((h) => h.text.toLowerCase()).join(' ');
  const packLower = node.packId.toLowerCase();
  let score = 0;
  if (idLower === queryLower || nameLower === queryLower) score += 30;
  else if (idLower.includes(queryLower) || nameLower.includes(queryLower)) score += 14;
  if (descLower.includes(queryLower) && queryLower.length >= 2) score += 8;
  for (const token of queryTokens) {
    if (token.length === 1 && !/[\u4e00-\u9fff]/.test(token)) continue;
    if (idLower.includes(token) || nameLower.includes(token)) score += 5;
    if (descLower.includes(token)) score += 2.5;
    if (headingsLower.includes(token)) score += 1.5;
    if (packLower.includes(token)) score += 1;
  }
  if (score > 0 && node.deprecated) score *= 0.65;
  return score;
}

function legacyQuery(snapshot, query, limit = 5) {
  const lower = query.trim().toLowerCase();
  const latin = lower.match(/[a-z0-9]+/g) ?? [];
  const cjkChars = lower.match(/[\u4e00-\u9fff]/g) ?? [];
  const cjkBigrams = [];
  for (let i = 0; i < cjkChars.length - 1; i += 1) cjkBigrams.push(cjkChars[i] + cjkChars[i + 1]);
  const tokens = Array.from(new Set([...latin, ...cjkBigrams, ...cjkChars]));
  return snapshot.nodes
    .filter((n) => n.role !== 'ghost-missing')
    .map((n) => ({ id: n.id, score: legacyScoreNode(n, lower, tokens) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((x) => x.id);
}

/**
 * 45-query 5-category evaluation suite:
 *   Q1 (12): Chinese colloquial intents
 *   Q2 (10): Fuzzy English task descriptions
 *   Q3 (8) : Deprecation, conflict, and missing-dependency safety checks
 *   Q4 (10): Cross-pack & multi-stage pipeline routing
 *   Q5 (5) : Zero-bridge hard Chinese semantic queries (tests true BGE-M3 gain over lexical BM25)
 */
const EVAL_SUITE = [
  // --- Q1: Chinese colloquial intents (12) ---
  { cat: 'zh-colloquial', query: '帮我把论文做成学术会议海报', expectAny: ['paper-poster-html'] },
  { cat: 'zh-colloquial', query: '做一套答辩用的幻灯片和演讲稿', expectAny: ['paper-slides', 'paper-talk', 'slides'] },
  { cat: 'zh-colloquial', query: '跑一下这个研究方向的新颖性查新', expectAny: ['novelty-check'] },
  { cat: 'zh-colloquial', query: '检查论文参考文献有没有胡编乱造', expectAny: ['citation-audit', 'citation-crosscheck'] },
  { cat: 'zh-colloquial', query: '帮我检查这篇理论论文的数学定理证明有没有漏洞', expectAny: ['proof-checker', 'proof-writer'] },
  { cat: 'zh-colloquial', query: '写一个暗黑模式无障碍响应式管理后台界面', expectAny: ['ui-styling', 'impeccable', 'ui-ux-pro-max'] },
  { cat: 'zh-colloquial', query: '给项目设计一套三层设计规范与配色变量', expectAny: ['design-system', 'ui-ux-pro-max'] },
  { cat: 'zh-colloquial', query: '把前端界面打磨精致并加点自然动效', expectAny: ['impeccable', 'ui-ux-pro-max'] },
  { cat: 'zh-colloquial', query: '帮我给发明点撰写专利权利要求书', expectAny: ['claims-drafting', 'patent-pipeline'] },
  { cat: 'zh-colloquial', query: '根据实验数据画几张发论文用的矢量架构图', expectAny: ['figure-spec', 'paper-figure', 'paper-illustration'] },
  { cat: 'zh-colloquial', query: '编译我的 LaTeX 论文成投稿 PDF', expectAny: ['paper-compile', 'paper-writing'] },
  { cat: 'zh-colloquial', query: '前端报错兼容性排错搜一下社区解法', expectAny: ['web-debug-search'] },

  // --- Q2: Fuzzy English task descriptions (10) ---
  { cat: 'en-fuzzy', query: 'make my react dashboard accessible with dark mode and tailwind', expectAny: ['ui-styling', 'impeccable', 'ui-ux-pro-max'] },
  { cat: 'en-fuzzy', query: 'verify if every number in my manuscript matches experiment logs', expectAny: ['paper-claim-audit', 'experiment-audit'] },
  { cat: 'en-fuzzy', query: 'hostile reviewer 2 rejection memo simulation before submission', expectAny: ['kill-argument'] },
  { cat: 'en-fuzzy', query: 'draft a safe response to OpenReview conference reviewers', expectAny: ['rebuttal'] },
  { cat: 'en-fuzzy', query: 'formalize a mathematical theorem in Lean prover', expectAny: ['lean-formalize'] },
  { cat: 'en-fuzzy', query: 'design brand tone of voice and visual identity style guide', expectAny: ['brand', 'design'] },
  { cat: 'en-fuzzy', query: 'find published IEEE and ACM journal citations', expectAny: ['semantic-scholar', 'openalex'] },
  { cat: 'en-fuzzy', query: 'orchestrate multi-seed GPU training jobs with OOM retry', expectAny: ['experiment-queue', 'run-experiment'] },
  { cat: 'en-fuzzy', query: 'build a walking skeleton prototype first then add features one rung at a time', expectAny: ['research-implement-feature'] },
  { cat: 'en-fuzzy', query: 'sync my local LaTeX manuscript two-way with Overleaf', expectAny: ['overleaf-sync'] },

  // --- Q3: Deprecation, conflict & missing-dep safety checks (8) ---
  { cat: 'safety-alerts', query: 'conference poster', expectAny: ['paper-poster-html'], expectConflict: true },
  { cat: 'safety-alerts', query: 'paper-poster', expectAny: ['paper-poster-html'], expectConflict: true },
  { cat: 'safety-alerts', query: '做学术海报', expectAny: ['paper-poster-html'], expectConflict: true },
  { cat: 'safety-alerts', query: 'banner design social media hero', expectAny: ['banner-design'], expectMissingPrereq: true },
  { cat: 'safety-alerts', query: '设计总路由 design router', expectAny: ['design'], expectMissingPrereq: true },
  { cat: 'safety-alerts', query: '检查引用核对 bib', expectAny: ['citation-audit', 'citation-crosscheck'] },
  { cat: 'safety-alerts', query: '做会议 poster 打印 PDF', expectAny: ['paper-poster-html'], expectConflict: true },
  { cat: 'safety-alerts', query: '广告横幅首图设计', expectAny: ['banner-design'], expectMissingPrereq: true },

  // --- Q4: Cross-pack & multi-stage pipeline routing (10) ---
  { cat: 'pipeline-route', query: '从零找方向做实验到写完论文投稿全流程', expectAny: ['research-pipeline'] },
  { cat: 'pipeline-route', query: '从实验报告写到编译出论文 PDF 全流程', expectAny: ['paper-writing'] },
  { cat: 'pipeline-route', query: '机器人具身智能选题找 idea', expectAny: ['idea-discovery-robot'] },
  { cat: 'pipeline-route', query: '国自然 NSFC 基金申请书撰写', expectAny: ['grant-proposal'] },
  { cat: 'pipeline-route', query: '写专利全流程从交底书到国家格式', expectAny: ['patent-pipeline'] },
  { cat: 'pipeline-route', query: '把论文改成会议 talk 全套 PPT 和演讲稿', expectAny: ['paper-talk', 'paper-slides'] },
  { cat: 'pipeline-route', query: '拒稿后文本重投换会议流程', expectAny: ['resubmit-pipeline'] },
  { cat: 'pipeline-route', query: '管理本地技能图谱和编排工作流', expectAny: ['skill-weave'] },
  { cat: 'pipeline-route', query: '定时自动化周期任务', expectAny: ['automation'] },
  { cat: 'pipeline-route', query: '画一个可爱的像素风 SVG 图标', expectAny: ['pixel-art'] },

  // --- Q5: Zero-bridge hard Chinese semantic intents (5) ---
  { cat: 'zh-zero-bridge', query: '用苏格拉底式提问带我从第一性原理推导开源项目的设计决策', expectAny: ['rederive'] },
  { cat: 'zh-zero-bridge', query: '按需租用一台便宜的云端显卡算力服务器', expectAny: ['vast-gpu', 'serverless-modal'] },
  { cat: 'zh-zero-bridge', query: '快速总结单篇预印本文章的核心思想', expectAny: ['alphaxiv', 'deepxiv', 'arxiv'] },
  { cat: 'zh-zero-bridge', query: '把多人在线协作排版的稿件拉回本地一起改', expectAny: ['overleaf-sync'] },
  { cat: 'zh-zero-bridge', query: '对多次跑出来的数值指标做统计显著性对比分析', expectAny: ['analyze-results'] },
];

async function main() {
  const useHybrid = process.argv.includes('--hybrid');
  const dataDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'skill-weave');
  const graph = buildSkillGraph({ workspaceRoot: process.cwd(), includeDefaults: true }, new SkillParseCache());
  const aliases = readAliasesDocument(dataDir).aliases;
  const availableIds = new Set(graph.nodes.filter((n) => n.role !== 'ghost-missing').map((n) => n.id));
  const bgeConfig = useHybrid ? resolveBgeM3Config({ workspaceRoot: process.cwd(), dataDir }) : null;

  let cachedVectors = undefined;
  let bgeInitError = null;
  if (bgeConfig) {
    console.log(`Warming BGE-M3 embedding cache (${bgeConfig.model} @ ${bgeConfig.baseUrl})...`);
    const tWarm = performance.now();
    try {
      const synced = await syncSkillEmbeddingsCache(graph, bgeConfig, { dataDir, aliases });
      cachedVectors = synced.vectors;
      console.log(
        `  OK in ${Math.round(performance.now() - tWarm)} ms: ${synced.embeddedCount} newly embedded, ${synced.cachedCount} loaded from disk cache (${dataDir}/embeddings-cache.json).\n`,
      );
    } catch (err) {
      bgeInitError = err instanceof Error ? err.message : String(err);
      console.log(`  [WARN] BGE-M3 API failed during index warm-up -> falling back to bm25-local.`);
      console.log(`  Reason: ${bgeInitError.slice(0, 240)}\n`);
    }
  } else if (useHybrid) {
    console.log('[WARN] --hybrid passed, but no SKILL_WEAVE_EMBEDDING_BASE_URL / API_KEY found in .env.\n');
  }

  const activeSuite = EVAL_SUITE.filter((tc) => tc.expectAny.some((id) => availableIds.has(id)));
  let queryVectors = null;
  if (cachedVectors && bgeConfig) {
    try {
      const tQ = performance.now();
      queryVectors = await fetchOpenAiCompatibleEmbeddings(
        activeSuite.map((tc) => tc.query),
        bgeConfig,
      );
      console.log(`  Embedded ${queryVectors.length} eval queries in 1 batch (${Math.round(performance.now() - tQ)} ms).\n`);
    } catch (err) {
      bgeInitError = err instanceof Error ? err.message : String(err);
      console.log(`  [WARN] Query batch embedding failed -> ${bgeInitError.slice(0, 240)}\n`);
    }
  }

  const mkBucket = () => ({ top1: 0, ret5: 0, mrr: 0, ms: 0 });
  const stats = {
    legacy: mkBucket(),
    bm25: mkBucket(),
    hybrid: mkBucket(),
    hybridActiveCount: 0,
    hybridFallbackCount: 0,
    hybridFirstError: null,
    conflictPass: 0,
    conflictTotal: 0,
    missingPass: 0,
    missingTotal: 0,
    byCat: {},
  };

  for (const tc of activeSuite) {
    if (!stats.byCat[tc.cat]) {
      stats.byCat[tc.cat] = { total: 0, legacyRet5: 0, bm25Ret5: 0, hybridRet5: 0, bm25Top1: 0, hybridTop1: 0 };
    }
    stats.byCat[tc.cat].total += 1;

    // 1. Legacy v0.1
    const tL0 = performance.now();
    const legIds = legacyQuery(graph, tc.query, 5);
    stats.legacy.ms += performance.now() - tL0;
    const legRank = legIds.findIndex((id) => tc.expectAny.includes(id));
    if (legRank === 0) stats.legacy.top1 += 1;
    if (legRank >= 0) {
      stats.legacy.ret5 += 1;
      stats.legacy.mrr += 1 / (legRank + 1);
      stats.byCat[tc.cat].legacyRet5 += 1;
    }

    // 2. v0.2 Pure BM25 + Bilingual Bridge
    const tB0 = performance.now();
    const bm25Res = querySkillGraph(graph, tc.query, { limit: 5, aliases });
    stats.bm25.ms += performance.now() - tB0;
    const bm25Ids = bm25Res.matches.map((m) => m.skillId);
    const bm25Rank = bm25Ids.findIndex((id) => tc.expectAny.includes(id));
    if (bm25Rank === 0) {
      stats.bm25.top1 += 1;
      stats.byCat[tc.cat].bm25Top1 += 1;
    }
    if (bm25Rank >= 0) {
      stats.bm25.ret5 += 1;
      stats.bm25.mrr += 1 / (bm25Rank + 1);
      stats.byCat[tc.cat].bm25Ret5 += 1;
    }

    // 3. v0.2 Hybrid BM25 + BGE-M3 RRF (using batched query vectors & cached skill vectors)
    let activeRes = bm25Res;
    const qIdx = activeSuite.indexOf(tc);
    if (cachedVectors && queryVectors && queryVectors[qIdx]) {
      const tH0 = performance.now();
      const qVec = queryVectors[qIdx];
      const vecScores = new Map();
      for (const [skillId, sVec] of cachedVectors.entries()) {
        const sim = cosineSimilarity(qVec, sVec);
        if (sim > 0.25) vecScores.set(skillId, Number(sim.toFixed(4)));
      }
      const hybRes = querySkillGraph(graph, tc.query, {
        limit: 5,
        aliases,
        vectorScores: vecScores,
      });
      stats.hybrid.ms += performance.now() - tH0;
      stats.hybridActiveCount += 1;
      activeRes = hybRes;

      const hIds = hybRes.matches.map((m) => m.skillId);
      const hRank = hIds.findIndex((id) => tc.expectAny.includes(id));
      if (hRank === 0) {
        stats.hybrid.top1 += 1;
        stats.byCat[tc.cat].hybridTop1 += 1;
      }
      if (hRank >= 0) {
        stats.hybrid.ret5 += 1;
        stats.hybrid.mrr += 1 / (hRank + 1);
        stats.byCat[tc.cat].hybridRet5 += 1;
      }
    }

    if (tc.expectConflict) {
      stats.conflictTotal += 1;
      if (activeRes.conflicts.length > 0) stats.conflictPass += 1;
    }
    if (tc.expectMissingPrereq) {
      stats.missingTotal += 1;
      if (activeRes.prerequisites.some((p) => p.missing)) stats.missingPass += 1;
    }
  }

  const N = Math.max(1, activeSuite.length);
  const pct = (x, d = N) => `${((x / Math.max(1, d)) * 100).toFixed(1)}%`;
  const hasHybrid = Boolean(cachedVectors && stats.hybridActiveCount > 0);

  console.log(
    `=== SkillWeave v0.2 Paired Evaluation (${activeSuite.length}/${EVAL_SUITE.length} queries | BGE-M3 active: ${stats.hybridActiveCount}/${N}${stats.hybridFallbackCount ? `, fallback: ${stats.hybridFallbackCount}` : ''}) ===`,
  );
  console.log(`Graph: ${graph.nodes.length} nodes, ${graph.edges.length} edges | cold scan ${graph.scanDurationMs} ms\n`);

  if (hasHybrid) {
    console.log('| Metric | v0.1 Legacy Literal | v0.2 BM25 + Bridge | v0.2 + BGE-M3 Hybrid |');
    console.log('| :--- | :---: | :---: | :---: |');
    console.log(`| Top-1 Accuracy | ${pct(stats.legacy.top1)} (${stats.legacy.top1}/${N}) | ${pct(stats.bm25.top1)} (${stats.bm25.top1}/${N}) | ${pct(stats.hybrid.top1)} (${stats.hybrid.top1}/${N}) |`);
    console.log(`| Ret@5 Recall | ${pct(stats.legacy.ret5)} (${stats.legacy.ret5}/${N}) | ${pct(stats.bm25.ret5)} (${stats.bm25.ret5}/${N}) | ${pct(stats.hybrid.ret5)} (${stats.hybrid.ret5}/${N}) |`);
    console.log(`| MRR@5 | ${(stats.legacy.mrr / N).toFixed(3)} | ${(stats.bm25.mrr / N).toFixed(3)} | ${(stats.hybrid.mrr / N).toFixed(3)} |`);
    console.log(`| Avg Query Latency | ${(stats.legacy.ms / N).toFixed(2)} ms | ${(stats.bm25.ms / N).toFixed(2)} ms | ${(stats.hybrid.ms / N).toFixed(2)} ms |`);
  } else {
    console.log('| Metric | v0.1 Legacy Literal | v0.2 BM25 + Bilingual Bridge | Delta |');
    console.log('| :--- | :---: | :---: | :---: |');
    console.log(`| Top-1 Accuracy | ${pct(stats.legacy.top1)} (${stats.legacy.top1}/${N}) | ${pct(stats.bm25.top1)} (${stats.bm25.top1}/${N}) | +${(((stats.bm25.top1 - stats.legacy.top1) / N) * 100).toFixed(1)}pp |`);
    console.log(`| Ret@5 Recall | ${pct(stats.legacy.ret5)} (${stats.legacy.ret5}/${N}) | ${pct(stats.bm25.ret5)} (${stats.bm25.ret5}/${N}) | +${(((stats.bm25.ret5 - stats.legacy.ret5) / N) * 100).toFixed(1)}pp |`);
    console.log(`| MRR@5 | ${(stats.legacy.mrr / N).toFixed(3)} | ${(stats.bm25.mrr / N).toFixed(3)} | +${((stats.bm25.mrr - stats.legacy.mrr) / N).toFixed(3)} |`);
    console.log(`| Avg Query Latency | ${(stats.legacy.ms / N).toFixed(2)} ms | ${(stats.bm25.ms / N).toFixed(2)} ms | - |`);
  }
  console.log(`| Deprecation/Conflict Catch | - | ${pct(stats.conflictPass, stats.conflictTotal)} (${stats.conflictPass}/${stats.conflictTotal}) | ${hasHybrid ? pct(stats.conflictPass, stats.conflictTotal) : '-'} |`);
  console.log(`| Missing-Dep Catch | - | ${pct(stats.missingPass, stats.missingTotal)} (${stats.missingPass}/${stats.missingTotal}) | ${hasHybrid ? pct(stats.missingPass, stats.missingTotal) : '-'} |\n`);

  console.log('Per-Category Ret@5 Breakdown:');
  for (const [cat, c] of Object.entries(stats.byCat)) {
    const hybPart = hasHybrid ? ` -> BGE-M3 ${pct(c.hybridRet5, c.total)} (${c.hybridRet5}/${c.total}, Top-1 ${pct(c.hybridTop1, c.total)})` : '';
    console.log(
      `  - ${cat.padEnd(15)} : v0.1 ${pct(c.legacyRet5, c.total)} (${c.legacyRet5}/${c.total}) -> BM25 ${pct(c.bm25Ret5, c.total)} (${c.bm25Ret5}/${c.total})${hybPart}`,
    );
  }

  if (stats.hybridFirstError) {
    console.log(`\n[Hybrid Query Error Sample]: ${stats.hybridFirstError.slice(0, 240)}`);
  }

  const allSlim = previewContextSlimming(graph, { keepRoles: ['macro-pipeline', 'router'] });
  const arisSlim = previewContextSlimming(graph, { packIds: ['aris'], keepRoles: ['macro-pipeline', 'router'] });
  const resumePlan = computeAffectedSubgraph(graph, 'research-pipeline', 'paper-writing');
  console.log('\nContext Slimming & Subgraph Resume:');
  console.log(`  All Packs : ${allSlim.totalSkills} -> ${allSlim.exposedSkills.length} skills | ${allSlim.beforePromptTokens} -> ${allSlim.afterPromptTokens} tok (-${allSlim.reductionPercent}%)`);
  console.log(`  ARIS Pack : ${arisSlim.totalSkills} -> ${arisSlim.exposedSkills.length} skills | ${arisSlim.beforePromptTokens} -> ${arisSlim.afterPromptTokens} tok (-${arisSlim.reductionPercent}%)`);
  console.log(`  Subgraph Resume (paper-writing in research-pipeline): affected ${resumePlan.affectedNodes.length} nodes, locked upstream ${resumePlan.lockedUpstreamNodes.length}, blast ${Math.round(resumePlan.blastRadiusRatio * 100)}%`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
