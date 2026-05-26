const scenarios = [
  {
    id: "login",
    name: "登录接口回归",
    brief: "验证码、账号锁定、Token 过期",
    endpoint: "POST /api/auth/login",
    parallel: 60,
    requirement:
      "登录接口新增图形验证码校验。连续 5 次密码错误后锁定账号 15 分钟。登录成功返回 accessToken 与 refreshToken，accessToken 有效期 2 小时。需要覆盖正常登录、验证码错误、密码错误、锁定账号、Token 过期后的刷新逻辑。",
  },
  {
    id: "coupon",
    name: "秒杀领券接口",
    brief: "库存扣减、一人一单、MQ 异步下单",
    endpoint: "POST /api/voucher/seckill",
    parallel: 180,
    requirement:
      "秒杀领券接口需要在高并发下保证不超卖，同一用户只能成功领取一次。接口先通过 Redis + Lua 完成库存预扣减和一人一单校验，再发送 RocketMQ 消息异步创建订单。需要验证接口响应、最终订单、消息重试和幂等控制。",
  },
  {
    id: "order",
    name: "订单超时关闭",
    brief: "定时任务、状态流转、支付竞态",
    endpoint: "PATCH /api/orders/{id}/close-timeout",
    parallel: 30,
    requirement:
      "订单创建后 30 分钟内未支付应自动关闭。已支付订单不能被关闭。需要覆盖定时任务触发、待支付到已关闭的状态流转、支付与关闭同时发生时的数据一致性，以及关闭后的库存/优惠券回滚。",
  },
];

const pipelineSteps = [
  ["parse", "需求解析", "提取接口、规则、风险点"],
  ["retrieve", "知识召回", "匹配 PRD、Swagger、历史缺陷"],
  ["generate", "用例生成", "组合正向、异常、边界场景"],
  ["execute", "脚本执行", "调用 Pytest 与 Mock 数据"],
  ["analyze", "缺陷分析", "关联日志与相似缺陷"],
  ["ticket", "缺陷流转", "生成 Jira 单并触发回归"],
];

const knowledgeBase = {
  login: [
    {
      type: "Swagger",
      title: "POST /api/auth/login",
      text: "必填字段 username、password、captchaId、captchaCode；成功返回 accessToken、refreshToken、expiresIn。",
      tags: ["接口文档", "参数校验"],
    },
    {
      type: "历史缺陷",
      title: "BUG-218 验证码复用导致绕过校验",
      text: "验证码校验成功后未删除缓存，攻击者可重复使用同一 captchaId。",
      tags: ["相似缺陷", "Redis"],
    },
    {
      type: "测试代码",
      title: "test_auth_lock_policy.py",
      text: "已有账号锁定测试，但未覆盖验证码错误和 Token 刷新链路。",
      tags: ["Pytest", "覆盖缺口"],
    },
  ],
  coupon: [
    {
      type: "PRD",
      title: "秒杀领券规则",
      text: "库存扣减必须原子化；用户维度必须一人一单；接口成功后订单允许异步落库。",
      tags: ["业务规则", "高并发"],
    },
    {
      type: "历史缺陷",
      title: "BUG-431 MQ 重复消费产生重复订单",
      text: "消费者未做幂等判断，RocketMQ 重试时重复写入订单。",
      tags: ["相似缺陷", "RocketMQ"],
    },
    {
      type: "测试代码",
      title: "test_voucher_seckill.py",
      text: "已有库存边界测试，缺少并发压测后的 Redis、MySQL、MQ 三方一致性校验。",
      tags: ["自动化测试", "数据一致性"],
    },
  ],
  order: [
    {
      type: "PRD",
      title: "订单履约状态机",
      text: "待支付、已支付、已关闭为互斥状态；已支付订单不可自动关闭。",
      tags: ["状态流转", "履约"],
    },
    {
      type: "历史缺陷",
      title: "BUG-377 支付回调与关闭任务并发覆盖状态",
      text: "定时任务使用普通更新语句，未限制当前状态，导致已支付订单被关闭。",
      tags: ["并发竞态", "SQL"],
    },
    {
      type: "Swagger",
      title: "PATCH /api/orders/{id}/close-timeout",
      text: "仅内部任务调用，需要校验订单当前状态和更新时间。",
      tags: ["接口文档", "内部接口"],
    },
  ],
};

const generatedCases = {
  login: [
    ["TC-AUTH-001", "正向", "正确账号密码 + 正确验证码，返回双 Token", "pass", "420ms"],
    ["TC-AUTH-002", "异常", "验证码错误时返回 400，不生成 Token", "pass", "388ms"],
    ["TC-AUTH-003", "安全", "同一 captchaId 成功后再次使用必须失败", "fail", "512ms"],
    ["TC-AUTH-004", "边界", "连续 5 次密码错误后账号锁定 15 分钟", "pass", "635ms"],
    ["TC-AUTH-005", "回归", "accessToken 过期后 refreshToken 可刷新", "pass", "451ms"],
  ],
  coupon: [
    ["TC-SEC-001", "并发", "库存 100、并发 180，成功订单数不得超过库存", "pass", "1.8s"],
    ["TC-SEC-002", "幂等", "同一用户重复请求只能成功一次", "pass", "690ms"],
    ["TC-SEC-003", "一致性", "接口成功数、Redis 扣减、MySQL 订单数一致", "fail", "2.4s"],
    ["TC-SEC-004", "消息", "MQ 重复投递不能创建重复订单", "fail", "1.2s"],
    ["TC-SEC-005", "降级", "库存为空时快速失败，不进入下单链路", "pass", "142ms"],
  ],
  order: [
    ["TC-ORD-001", "定时", "超过 30 分钟未支付订单自动关闭", "pass", "1.1s"],
    ["TC-ORD-002", "状态", "已支付订单不能被关闭", "pass", "540ms"],
    ["TC-ORD-003", "竞态", "支付回调与关闭任务同时执行，最终状态只能为已支付或已关闭之一", "fail", "930ms"],
    ["TC-ORD-004", "补偿", "关闭订单后库存和优惠券状态回滚", "pass", "780ms"],
    ["TC-ORD-005", "边界", "未到 30 分钟不触发关闭", "pass", "510ms"],
  ],
};

const defectSummary = {
  login: {
    title: "验证码缓存未失效，存在重复使用风险",
    root: "登录成功后 captchaId 对应的 Redis key 未立即删除，历史缺陷 BUG-218 与当前失败日志高度相似。",
    impact: "可能导致验证码被复用，绕过新增的人机校验。",
    action: "建议在验证码校验成功后执行删除，并补充重复 captchaId 的回归用例。",
    owner: "auth-service",
    level: "P1",
  },
  coupon: {
    title: "MQ 消费幂等不足，最终订单数与成功请求数不一致",
    root: "Jenkins 回归日志显示消费者重试后重复写订单，和历史缺陷 BUG-431 相似；缺少 userId + voucherId 唯一约束或业务幂等判断。",
    impact: "高并发下可能出现重复订单，影响库存与订单一致性。",
    action: "建议补充唯一索引和消费者幂等校验，再跑并发一致性回归。",
    owner: "voucher-service",
    level: "P0",
  },
  order: {
    title: "支付回调与关闭任务存在状态覆盖",
    root: "关闭任务的更新语句未限制当前状态为 WAIT_PAY，并发时可能覆盖支付回调写入的 PAID 状态。",
    impact: "用户已支付订单可能被错误关闭，引发财务和履约风险。",
    action: "建议使用条件更新或乐观锁，并加入支付/关闭竞态回归测试。",
    owner: "order-service",
    level: "P0",
  },
};

const toolCalls = {
  login: [
    ["GitLab", "查询 auth-service 最近 3 次提交，发现 CaptchaValidator 变更。"],
    ["Jenkins", "触发 auth-api-regression #128，本轮 5 个用例。"],
    ["Pytest", "执行 tests/auth/test_login_policy.py，产出 Allure 报告。"],
    ["Jira", "生成缺陷草稿 AUTH-912，等待人工确认。"],
  ],
  coupon: [
    ["GitLab", "查询 voucher-service Lua 脚本与 MQ 消费者变更。"],
    ["Jenkins", "触发 seckill-regression #207，开启 180 并发压测。"],
    ["Pytest", "执行 tests/voucher/test_seckill_consistency.py。"],
    ["Jira", "生成缺陷草稿 VOUCHER-633，关联 BUG-431。"],
  ],
  order: [
    ["GitLab", "查询 order-service 定时任务与状态机提交。"],
    ["Jenkins", "触发 order-timeout-regression #96。"],
    ["Pytest", "执行 tests/order/test_timeout_close.py。"],
    ["Jira", "生成缺陷草稿 ORDER-405，关联 BUG-377。"],
  ],
};

let currentScenario = "login";
let lastRun = null;
let running = false;

const $ = (id) => document.getElementById(id);

function renderScenarios() {
  $("scenarioList").innerHTML = scenarios
    .map(
      (item) => `
        <button class="scenario-button ${item.id === currentScenario ? "active" : ""}" data-scenario="${item.id}" type="button">
          <strong>${item.name}</strong>
          <span>${item.brief}</span>
        </button>
      `,
    )
    .join("");

  document.querySelectorAll("[data-scenario]").forEach((button) => {
    button.addEventListener("click", () => {
      if (running) return;
      currentScenario = button.dataset.scenario;
      loadScenario();
    });
  });
}

function loadScenario() {
  const scenario = scenarios.find((item) => item.id === currentScenario);
  $("requirementInput").value = scenario.requirement;
  $("endpointInput").value = scenario.endpoint;
  $("parallelInput").value = scenario.parallel;
  renderScenarios();
  resetResults(false);
}

function renderPipeline(activeIndex = -1, failed = false) {
  $("pipeline").innerHTML = pipelineSteps
    .map((step, index) => {
      let state = "";
      if (index < activeIndex) state = "done";
      if (index === activeIndex) state = failed ? "failed" : "active";
      return `<div class="step ${state}"><b>${step[1]}</b><span>${step[2]}</span></div>`;
    })
    .join("");
}

function addLog(message) {
  const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  const log = document.createElement("div");
  log.className = "log-item";
  log.innerHTML = `<span class="log-time">${time}</span><span>${message}</span>`;
  $("activityLog").prepend(log);
}

function renderKnowledge(items = []) {
  if (!items.length) {
    $("knowledgeList").innerHTML = `<div class="empty">运行后展示召回内容</div>`;
    return;
  }

  $("knowledgeList").innerHTML = items
    .map(
      (item) => `
        <article class="knowledge-item">
          <strong>${item.type}：${item.title}</strong>
          <p>${item.text}</p>
          <div class="tag-line">${item.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}</div>
        </article>
      `,
    )
    .join("");
}

function renderToolCalls(items = []) {
  if (!items.length) {
    $("toolList").innerHTML = `<div class="empty">运行后展示工具调用</div>`;
    return;
  }

  $("toolList").innerHTML = items
    .map(
      ([name, text]) => `
        <article class="tool-item">
          <strong>${name}</strong>
          <p>${text}</p>
        </article>
      `,
    )
    .join("");
}

function renderCases(cases = []) {
  if (!cases.length) {
    $("caseTableBody").innerHTML = `<tr><td colspan="5" class="empty-cell">运行后生成测试用例</td></tr>`;
    return;
  }

  $("caseTableBody").innerHTML = cases
    .map(([id, type, assertion, result, duration]) => {
      const label = result === "pass" ? "通过" : result === "fail" ? "失败" : "跳过";
      return `
        <tr>
          <td>${id}</td>
          <td>${type}</td>
          <td>${assertion}</td>
          <td><span class="result-${result}">${label}</span></td>
          <td>${duration}</td>
        </tr>
      `;
    })
    .join("");
}

function renderDefect(summary = null) {
  if (!summary) {
    $("defectPanel").className = "defect-panel empty";
    $("defectPanel").textContent = "暂无缺陷分析";
    return;
  }

  $("defectPanel").className = "defect-panel";
  $("defectPanel").innerHTML = `
    <div class="defect-card">
      <h3>${summary.title}</h3>
      <div class="defect-meta">
        <div><span>等级</span><strong>${summary.level}</strong></div>
        <div><span>服务</span><strong>${summary.owner}</strong></div>
        <div><span>流转</span><strong>Jira 草稿</strong></div>
      </div>
      <p><b>根因判断：</b>${summary.root}</p>
      <p><b>影响范围：</b>${summary.impact}</p>
      <p><b>建议动作：</b>${summary.action}</p>
    </div>
  `;
}

function renderMetrics(cases = []) {
  const pass = cases.filter((item) => item[3] === "pass").length;
  const fail = cases.filter((item) => item[3] === "fail").length;
  $("caseCount").textContent = cases.length;
  $("passCount").textContent = pass;
  $("failCount").textContent = fail;
  $("riskLevel").textContent = fail >= 2 ? "高" : fail === 1 ? "中" : cases.length ? "低" : "未运行";
}

function resetResults(clearInputs = true) {
  lastRun = null;
  renderPipeline();
  renderKnowledge();
  renderToolCalls();
  renderCases();
  renderDefect();
  renderMetrics();
  $("activityLog").innerHTML = "";
  $("runState").textContent = "等待执行";
  if (clearInputs) loadScenario();
  window.lucide?.createIcons();
}

function renderCompletedState() {
  const scenario = scenarios.find((item) => item.id === currentScenario);
  renderPipeline(pipelineSteps.length);
  renderKnowledge(knowledgeBase[currentScenario]);
  renderToolCalls(toolCalls[currentScenario]);
  renderCases(generatedCases[currentScenario]);
  renderDefect(defectSummary[currentScenario]);
  renderMetrics(generatedCases[currentScenario]);
  $("runState").textContent = `完成：${scenario.name}`;
  $("activityLog").innerHTML = "";
  [
    "需求解析完成，已识别接口、规则和风险点。",
    "知识库召回完成，已匹配 PRD、Swagger、历史缺陷和测试代码。",
    "自动化用例执行完成，失败用例已进入缺陷分析。",
    "缺陷草稿已生成，可进入人工确认和回归验证。",
  ].forEach(addLog);
  lastRun = {
    scenario,
    cases: generatedCases[currentScenario],
    knowledge: knowledgeBase[currentScenario],
    defect: defectSummary[currentScenario],
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPipeline() {
  if (running) return;
  running = true;
  $("runBtn").disabled = true;
  $("runState").textContent = "执行中";
  $("activityLog").innerHTML = "";
  renderKnowledge();
  renderToolCalls();
  renderCases();
  renderDefect();
  renderMetrics();

  const scenario = scenarios.find((item) => item.id === currentScenario);
  const ragEnabled = $("ragSwitch").checked;
  const mockEnabled = $("mockSwitch").checked;
  const ciEnabled = $("ciSwitch").checked;

  const messages = [
    `解析 ${$("endpointInput").value} 的业务规则，识别 ${$("parallelInput").value} 并发与 ${$("thresholdInput").value} 阈值。`,
    ragEnabled ? "通过向量召回 + BM25 + 重排序，匹配 PRD、Swagger、历史缺陷和测试代码。" : "跳过知识库召回，仅基于当前输入生成用例。",
    "生成正向、异常、边界、回归和一致性测试用例，并补齐历史缺陷回归场景。",
    mockEnabled ? "构造 Mock 数据并启动 Pytest 任务，实时同步 Allure 报告状态。" : "使用真实测试环境数据执行 Pytest 任务。",
    "聚合失败断言、接口响应、服务日志和相似缺陷，输出根因候选。",
    ciEnabled ? "生成 Jira 缺陷草稿，并触发失败用例的回归流水线。" : "生成缺陷分析报告，不触发 CI 回归。",
  ];

  for (let i = 0; i < pipelineSteps.length; i += 1) {
    renderPipeline(i);
    addLog(messages[i]);
    if (i === 1 && ragEnabled) renderKnowledge(knowledgeBase[currentScenario]);
    if (i === 3) {
      renderCases(generatedCases[currentScenario]);
      renderMetrics(generatedCases[currentScenario]);
    }
    if (i === 4) renderDefect(defectSummary[currentScenario]);
    if (i === 5) renderToolCalls(toolCalls[currentScenario]);
    await wait(700);
  }

  renderPipeline(pipelineSteps.length);
  $("runState").textContent = `完成：${scenario.name}`;
  addLog("测试闭环完成，已生成报告、缺陷草稿和回归建议。");
  lastRun = {
    scenario,
    cases: generatedCases[currentScenario],
    knowledge: ragEnabled ? knowledgeBase[currentScenario] : [],
    defect: defectSummary[currentScenario],
  };
  running = false;
  $("runBtn").disabled = false;
}

function answerQuestion(question) {
  const summary = defectSummary[currentScenario];
  const lower = question.toLowerCase();

  if (!lastRun) {
    return "请先运行一次测试闭环。运行后我会基于本轮用例、失败断言和召回知识回答追问。";
  }

  if (question.includes("为什么") || question.includes("原因") || question.includes("失败")) {
    return `本轮失败优先怀疑业务逻辑问题，不是单纯脚本问题。依据是：失败用例可稳定复现，断言集中在核心规则上；同时召回到相似历史缺陷。当前根因候选是：${summary.root}`;
  }

  if (question.includes("回归") || question.includes("怎么测")) {
    return "回归建议分三层：先补失败场景的接口自动化用例；再加入历史缺陷的防回归用例；最后在 CI 中保留核心链路冒烟，避免每次全量回归成本过高。";
  }

  if (question.includes("环境") || question.includes("脚本")) {
    return "可以从三点排除环境和脚本问题：同一测试数据重复执行是否稳定失败；Mock 数据与真实环境是否表现一致；服务日志和接口响应是否能对应到同一业务分支。";
  }

  if (question.includes("面试") || question.includes("怎么说")) {
    return "面试里可以按“输入资料、Agent 编排、RAG 召回、用例生成、执行验证、缺陷流转”这条主线讲。重点强调 AI 不是直接替代判断，而是辅助召回、生成和分析，最终仍保留人工确认。";
  }

  return `结合本轮结果，我会先看失败用例和相似缺陷，再判断影响范围。当前最关键的结论是：${summary.title}。`;
}

function askQuestion() {
  const input = $("questionInput");
  const question = input.value.trim();
  if (!question) return;

  const userNode = document.createElement("div");
  userNode.className = "chat-message user";
  userNode.textContent = question;
  $("chatBox").appendChild(userNode);

  const answerNode = document.createElement("div");
  answerNode.className = "chat-message assistant";
  answerNode.textContent = answerQuestion(question);
  $("chatBox").appendChild(answerNode);
  $("chatBox").scrollTop = $("chatBox").scrollHeight;
  input.value = "";
}

function exportReport() {
  if (!lastRun) {
    addLog("请先运行一次测试闭环，再导出报告。");
    return;
  }

  const failed = lastRun.cases.filter((item) => item[3] === "fail");
  const md = [
    `# ${lastRun.scenario.name} 测试报告`,
    "",
    `- 接口：${lastRun.scenario.endpoint}`,
    `- 生成用例：${lastRun.cases.length}`,
    `- 失败用例：${failed.length}`,
    `- 缺陷等级：${lastRun.defect.level}`,
    "",
    "## 失败分析",
    "",
    `- 缺陷：${lastRun.defect.title}`,
    `- 根因：${lastRun.defect.root}`,
    `- 建议：${lastRun.defect.action}`,
    "",
    "## 用例明细",
    "",
    "| 用例 | 类型 | 断言 | 结果 | 耗时 |",
    "|---|---|---|---|---|",
    ...lastRun.cases.map((item) => `| ${item[0]} | ${item[1]} | ${item[2]} | ${item[3]} | ${item[4]} |`),
  ].join("\n");

  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${lastRun.scenario.id}-test-report.md`;
  link.click();
  URL.revokeObjectURL(url);
}

document.addEventListener("DOMContentLoaded", () => {
  renderPipeline();
  renderScenarios();
  loadScenario();
  const params = new URLSearchParams(window.location.search);
  if (params.get("scenario") && scenarios.some((item) => item.id === params.get("scenario"))) {
    currentScenario = params.get("scenario");
    loadScenario();
  }
  if (params.get("state") === "done") {
    renderCompletedState();
  }
  $("runBtn").addEventListener("click", runPipeline);
  $("resetBtn").addEventListener("click", () => resetResults(true));
  $("exportBtn").addEventListener("click", exportReport);
  $("askBtn").addEventListener("click", askQuestion);
  $("questionInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") askQuestion();
  });
  setTimeout(() => window.lucide?.createIcons(), 100);
});
