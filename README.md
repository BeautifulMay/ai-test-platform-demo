# AI 测试效能平台 Demo

这是一个本地可演示的前端 Demo，用来对应简历里的“基于大模型的智能化测试效能平台（AI Test Agent 与缺陷治理）”项目。

## 运行方式

在当前目录启动本地预览服务：

```powershell
python -m http.server 8787 -b 127.0.0.1
```

浏览器访问：

```text
http://127.0.0.1:8787/index.html
```

如果想直接打开已经跑完的演示态，可以访问：

```text
http://127.0.0.1:8787/index.html?scenario=coupon&state=done
```

可选场景参数：

```text
scenario=login   登录接口回归
scenario=coupon  秒杀领券接口
scenario=order   订单超时关闭
```

## 演示主线

面试时建议按这条线讲：

1. 输入 PRD 或接口变更说明。
2. Agent 解析需求，识别接口、规则、风险点。
3. RAG 从 PRD、Swagger、历史缺陷、测试代码中召回相关上下文。
4. 生成正向、异常、边界、回归、一致性测试用例。
5. 通过 Function Calling 模拟调用 GitLab、Jenkins、Pytest、Allure、Jira。
6. 聚合失败断言、日志、相似缺陷，给出根因候选和缺陷草稿。
7. 支持连续追问，模拟 Redis 保存多轮测试上下文。

## 与简历技术点的对应关系

| 简历技术点 | Demo 中的体现 |
|---|---|
| LangChain Agent 编排 | “Agent 编排链路”六个节点 |
| RAG 检索 | “知识库召回”中的 PRD、Swagger、历史缺陷、测试代码 |
| Milvus + ES + Reranker | 用召回结果模拟语义召回、关键词召回、重排序后的输出 |
| Function Calling | GitLab、Jenkins、Pytest、Jira 工具调用模拟 |
| Pytest / Allure | 自动生成用例与执行结果表 |
| Celery 异步任务 | 页面中的执行状态流转和长任务进度模拟 |
| SSE 流式输出 | “Agent 编排链路”和日志持续追加模拟 |
| Redis 多轮上下文 | “连续追问”模块基于本轮结果回答 |
| 缺陷治理 | 缺陷分析、影响范围、建议动作、Jira 草稿 |

## 面试讲法

可以这样介绍：

“这个 Demo 不是简单地让大模型直接生成测试用例，而是把测试流程拆成多个 Agent 节点。前面先做需求解析和知识召回，把 PRD、Swagger、历史缺陷、测试代码作为上下文；中间生成接口测试、异常测试、边界测试和回归用例；后面通过 Function Calling 触发 Jenkins、Pytest、Allure，并把失败结果和历史缺陷做关联，最后生成缺陷分析和 Jira 草稿。这样做的重点是把 AI 放到测试闭环里，辅助召回、生成和分析，但缺陷结论仍然保留人工确认。”

如果被追问“真实性”，可以补充：

“Demo 里工具调用和执行结果是模拟数据，目的是展示链路。真实落地时，Jenkins、GitLab、Jira、Pytest 都可以通过 API 接入；RAG 部分可以用 Milvus 存向量、Elasticsearch 做关键词召回，再用 reranker 做重排序。”

## 可继续扩展的方向

- 增加真实 FastAPI 后端接口。
- 接入 OpenAI 或本地大模型，动态生成测试用例。
- 读取 Swagger JSON，自动解析接口参数。
- 把生成的用例落成 Pytest 文件。
- 把报告导出为 Allure 风格 HTML 或 Markdown。
