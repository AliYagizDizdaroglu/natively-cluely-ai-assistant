# Answer-first spike: control / treatment pairs for review

Lab-only file, never committed. Control = captured b1-final prompt as-is (3.5-lite HIGH). T1 = + the answer-first paragraph. T2 = T1 + a "every part still answered" sentence. 2 reps each (rep 1 / rep 2); spoken text only (cue block stripped).

---

## RE10 (short)

**Question:** What is the Azure equivalent of AWS Lambda?

**C rep 1** (27 words):
> That would be Azure Functions. It provides serverless event-driven compute that scales down to zero, letting us execute backend code or trigger microservices without provisioning dedicated servers.

**C rep 2** (35 words):
> The Azure equivalent of AWS Lambda is Azure Functions. It provides serverless, event-driven compute that scales automatically based on incoming triggers, which makes it ideal for lightweight backend workloads or API endpoints without managing infrastructure.

**T1 rep 1** (31 words):
> The Azure equivalent is Azure Functions, which provides serverless, event-driven compute that scales automatically based on request load. It lets you run code without managing underlying infrastructure, directly matching Lambda's capabilities.

**T1 rep 2** (35 words):
> Azure Functions is the direct equivalent of AWS Lambda, providing serverless compute that scales down to zero when idle. I use it for event-driven workflows and lightweight automation without having to manage underlying virtual machines.

**T2 rep 1** (35 words):
> Azure Functions is the direct equivalent, providing serverless event-driven compute that scales automatically from zero. I use it for lightweight backend tasks and event triggers where you only pay per execution without managing underlying infrastructure.

**T2 rep 2** (28 words):
> The Azure equivalent is Azure Functions. It provides serverless, event-driven compute that scales automatically from zero, letting you run backend logic or lightweight microservices without managing underlying infrastructure.

---

## RH13 (short)

**Question:** What's the time complexity of your rate limiter?

**C rep 1** (45 words):
> It's constant time, or O(1), per request. Because we use Redis to maintain the token buckets and run an atomic Lua script for the check-and-update logic, the lookup and increment happen directly in memory with zero table scans, ensuring minimal overhead even at high throughput.

**C rep 2** (42 words):
> It runs in O(1) constant time per request. Because it relies on Redis in-memory lookups and atomic operations, checking and updating a tenant's token count takes the exact same amount of time regardless of how many active tenants are in the system.

**T1 rep 1** (33 words):
> It's O(1) constant time. Because we use Redis atomic operations and Lua scripts, checking and updating the token bucket happens in constant time per request, regardless of how many active tenants we have.

**T1 rep 2** (40 words):
> The time complexity is O(1) constant time. Because I use Redis hash lookups and atomic Lua scripts, checking and updating the token bucket takes constant time regardless of how many tenants are active, keeping gateway overhead well under a millisecond.

**T2 rep 1** (47 words):
> It's O(1) constant time. Because the token bucket state lives in Redis, looking up and updating the tenant's counters takes constant time. I wrap the check-and-update logic in an atomic Redis Lua script, keeping the execution O(1) on the server while preventing race conditions under high concurrency.

**T2 rep 2** (44 words):
> The time complexity is O(1) constant time. Every request executes a single atomic operation in Redis—typically via a Lua script—that instantly looks up and updates the tenant's token bucket by key, so performance stays completely flat regardless of how many tenants we scale to.

---

## RE18 (single-part)

**Question:** How do you undo your last commit in git?

**C rep 1** (52 words):
> I'd use git reset --soft HEAD~1 to undo the commit while keeping my changes safely staged so I can re-commit them. If I want to keep the changes in my working directory but un-staged, I'd use a mixed reset, and I only use --hard if I need to completely discard those changes.

**C rep 2** (56 words):
> I use git reset --soft HEAD~1 to undo the last commit while keeping my changes staged and ready to modify. If I want to completely discard the work, I'll use --hard instead. And if that commit has already been pushed to a shared branch, I use git revert to safely roll it back without rewriting history.

**T1 rep 1** (66 words):
> I use git reset --soft HEAD~1 if I want to undo the commit while keeping my changes safely staged to modify them. If I need the changes unstaged, I drop the soft flag to use the default mixed reset. And if I want to completely discard both the commit and the working changes, I use --hard, though only when I'm certain I don't need that code.

**T1 rep 2** (48 words):
> If I want to keep my changes intact but unstaged so I can modify them, I run git reset HEAD~1. If I want to keep the changes fully staged, I use --soft, and if I need to completely discard both the commit and the changes, I use --hard.

**T2 rep 1** (48 words):
> I use git reset --soft HEAD~1 to undo the last commit while keeping my changes staged and ready to modify. If I want to unstage the files as well, I drop the soft flag, and I only reach for --hard if I want to completely discard those changes.

**T2 rep 2** (68 words):
> I use git reset --soft HEAD~1 to undo the last commit while keeping my changes safely staged. If I want to keep the modifications but unstage them, I use a mixed reset, which is the default. If I need to completely wipe out both the commit and the local changes, I'll use --hard, though I only do that when I'm completely sure I want to discard the work.

---

## RE11 (single-part)

**Question:** What is overfitting?

**C rep 1** (51 words):
> Overfitting happens when a model memorizes the training data instead of learning the underlying patterns, capturing noise and random variations. Because it fits the training set too closely, it generalizes poorly to unseen production data. To prevent it, I rely on techniques like regularization, cross-validation, and monitoring validation loss during training.

**C rep 2** (56 words):
> Overfitting happens when a model learns the training data too well, memorizing noise and random fluctuations instead of the underlying patterns. Because it’s so tightly bound to that specific dataset, it fails to generalize and performs poorly on unseen data. I usually prevent it by applying regularization, using cross-validation, or monitoring validation loss for early stopping.

**T1 rep 1** (50 words):
> Overfitting happens when a model memorizes the training data—including all its noise and outliers—instead of learning the true underlying pattern. In production, this shows up as great offline evaluation metrics that completely collapse on live traffic. I prevent it by applying strict regularization, using robust cross-validation, and pruning redundant features.

**T1 rep 2** (39 words):
> Overfitting happens when a machine learning model learns the training data too well, capturing random noise and specific quirks instead of the underlying pattern. As a result, it performs great during training but fails to generalize to unseen data.

**T2 rep 1** (42 words):
> Overfitting happens when a model learns the training data's noise and random fluctuations rather than the underlying signal, which tanks its performance on unseen data. I usually prevent it by using techniques like early stopping, regularization, or keeping the model architecture simpler.

**T2 rep 2** (58 words):
> Overfitting happens when a model learns the training data too well, capturing random noise and idiosyncratic details instead of the underlying pattern. As a result, it performs exceptionally well during training but generalizes poorly to unseen production data. I usually prevent this by using proper regularization, cross-validation, and keeping a close eye on validation loss curves during training.

---

## RH05 (many-part)

**Question:** Distinguish the three probe types: explain startup, readiness, and liveness probes for a model server that needs 90 seconds to load its model.

**C rep 1** (62 words):
> I use a startup probe to protect slow-starting workloads, giving the model server a generous window to load its weights into memory without premature restarts. Once that succeeds, the readiness probe takes over to verify the server is actively ready to accept inference traffic. Finally, the liveness probe runs continuously during operation to catch deadlocks and restart the container if it freezes.

**C rep 2** (74 words):
> I use a startup probe to protect slow-starting model servers by disabling liveness and readiness checks until the model finishes its ninety-second initialization. Once startup succeeds, the readiness probe takes over to verify the model is fully loaded in memory and ready to handle inference requests without returning errors. Finally, the liveness probe runs continuously during runtime to detect deadlocks or memory hangs, restarting the container only if it stops responding during normal operation.

**T1 rep 1** (77 words):
> I use a startup probe with a generous failure threshold and a ninety-second window so Kubernetes doesn't kill the container while large model weights are loading into memory. Once that succeeds, the readiness probe takes over to route traffic only when the server is fully initialized and ready to serve inferences. Finally, the liveness probe runs continuously in the background with an initial delay longer than ninety seconds to safely restart the pod if it deadlocks later.

**T1 rep 2** (72 words):
> startup probes protect slow-loading model servers by delaying liveness and readiness checks until the ninety-second weight initialization finishes, preventing kubernetes from killing the container prematurely. once startup passes, the liveness probe periodically checks if the server is healthy and triggers a restart only if it deadlocks or crashes. meanwhile, the readiness probe continuously controls whether the pod receives incoming inference traffic, pulling it from the load balancer if internal queues back up.

**T2 rep 1** (78 words):
> A startup probe handles slow-starting containers like a model server taking ninety seconds to load weights; it disables liveness and readiness checks until it passes, preventing premature kills. Once startup finishes, the readiness probe takes over to verify the model server can accept incoming inference requests, pulling it from the load balancer if it gets overwhelmed. The liveness probe runs continuously during runtime to detect deadlocks or out-of-memory states, restarting the container only if it becomes completely unresponsive.

**T2 rep 2** (64 words):
> I use a startup probe with a generous failure threshold and a multi-minute timeout so heavy model weights load completely without triggering premature kills. Once that passes, the readiness probe takes over to verify that the server is actively serving inference requests. Finally, the liveness probe runs periodically during runtime to catch deadlocks or memory freezes, restarting the container only if it permanently hangs.

---

## RH12 (many-part)

**Question:** Design a Python AI gateway that fronts three LLM providers, with failover, per-tenant rate limits and cost tracking.

**C rep 1** (64 words):
> I'd build it using FastAPI with a unified Pydantic request schema that dynamically routes payloads to OpenAI, Anthropic, and Gemini clients. For rate limits, a Redis sliding-window middleware keyed by tenant ID would enforce tier quotas before requests hit the upstream providers. Finally, cost tracking would run asynchronously by parsing token counts from the provider responses and logging them alongside calculated costs to PostgreSQL.

**C rep 2** (77 words):
> I'd build the gateway using FastAPI with async handlers to manage concurrent client requests efficiently. For provider routing, I'd implement an abstract base class with unified Pydantic schemas to seamlessly abstract the three LLM APIs. Tenant rate limits would run on Redis using a sliding window token bucket algorithm keyed by tenant ID to enforce precise limits. Finally, cost tracking would intercept completion payloads, extract token usage, and asynchronously log it to PostgreSQL for billing and auditing.

**T1 rep 1** (69 words):
> I'd build this in FastAPI using a unified provider interface with Pydantic models for request validation, routing traffic across OpenAI, Anthropic, and Gemini via a pluggable adapter pattern. For per-tenant rate limits, I'd use Redis with a sliding window algorithm checking tenant tiers before hitting upstream APIs. Cost tracking happens asynchronously by intercepting token usage from response metadata, logging token counts to PostgreSQL alongside tenant IDs for real-time attribution.

**T1 rep 2** (78 words):
> I'd build this in FastAPI using a provider adapter pattern with a unified interface so routing requests across OpenAI, Anthropic, and Gemini is completely transparent. For per-tenant rate limits, I'd use a Redis sliding window to enforce quotas per API key without adding latency to the main request loop. Cost tracking would run via an asynchronous middleware that reads token counts from responses, maps them to a pricing table, and logs usage to PostgreSQL for billing and analytics.

**T2 rep 1** (70 words):
> I would build this in FastAPI using an async adapter pattern where each LLM provider implements a common interface, allowing the gateway to route requests and handle failovers seamlessly. For per-tenant rate limits, I'd use Redis with a sliding window sorted set keyed by tenant ID to enforce precise quotas. Cost tracking would run via custom middleware that counts tokens and logs usage asynchronously to PostgreSQL for billing and analytics.

**T2 rep 2** (72 words):
> I'd build this in FastAPI using an abstract client interface to front OpenAI, Anthropic, and Gemini, allowing the gateway to dynamically route requests and handle fallbacks seamlessly. For per-tenant rate limits, I'd implement a Redis-backed token bucket algorithm keyed by tenant identifier to enforce quotas accurately. Cost tracking would run via an asynchronous middleware that extracts token counts from response payloads, calculates costs against provider pricing models, and logs them to PostgreSQL.
