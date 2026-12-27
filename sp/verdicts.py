import json, io, sys

V = {
"W01": (2,2,2,"Correct image-versus-container distinction with writable-layer detail; natural spoken length."),
"W02": (2,2,2,"Accurate layer caching explanation plus the correct Dockerfile ordering rule; well paced."),
"W03": (2,2,2,"Correct latency-versus-archival tradeoff and names Glacier retrieval delay; good length."),
"W04": (2,2,2,"Accurate: managed HTTPS endpoint hosting the model artifact plus its inference container, with autoscaling."),
"W05": (2,2,2,"Correct DAG definition and a sound reason for acyclicity in scheduling."),
"W06": (2,2,2,"Correct reproducibility, audit and rollback rationale for versioning artifacts with code."),
"W07": (2,2,2,"Correct pod-versus-deployment distinction including rescheduling and rolling updates."),
"W08": (2,2,1,"Correct drift distinction with a good example, but 91 words runs past a comfortable spoken answer."),
"W09": (2,2,2,"Correctly names configuration drift and repeatability as the problem IaC solves."),
"W10": (2,2,2,"Sensible date-versioned prefix layout with a lifecycle rule; spelled-out date format is a minor spoken snag."),
"W11": (2,2,2,"Correct builder-versus-runtime split with accurate image size and attack surface reasoning."),
"W12": (2,2,2,"Correct operator-versus-sensor distinction including the poll-until-condition behaviour."),
"M01": (2,2,2,"Names PSI and KS against a training baseline plus prediction and label monitoring; accurate and concise."),
"M02": (1,2,2,"Mostly sound pipeline but calls ModelStep the evaluation step and orders ProcessingStep after training."),
"M03": (2,2,2,"HPA on custom Prometheus metrics plus KEDA queue depth and a warm replica; technically sound."),
"M04": (2,2,2,"Correct audit, review and reproducibility argument for CloudFormation over console clicks."),
"M05": (2,2,2,"KMS customer-managed keys, bucket policies, TLS and VPC endpoints are all correct controls."),
"M06": (2,2,2,"Correctly splits code, data and model tests including a single mini-batch smoke train."),
"M07": (2,2,2,"Retries with exponential backoff plus idempotency to avoid duplicate records is exactly right."),
"M08": (2,2,1,"Right shrink tactics (slim base, multi-stage, layer order) but 86 words is long to say aloud."),
"M09": (2,2,2,"Clean real-time-versus-batch tradeoff with concrete use cases; ideal spoken length."),
"M10": (2,2,2,"Covers business, model and infrastructure metrics plus diversity and coverage; well balanced."),
"M11": (2,2,2,"MIG and time-slicing with namespace quotas and priority classes is the correct multi-team answer."),
"M12": (1,2,2,"Canary and auto-rollback are right, but the Model Registry does not route live traffic as claimed."),
"M13": (2,2,2,"Correct external secrets manager with reference-by-path and runtime injection by the pipeline."),
"M14": (1,2,2,"Misattributes data streaming to AWS Training Compiler; the file packing, loaders and NVMe cache advice is sound."),
"M15": (2,2,2,"Correct claim-check pattern: store the payload in S3 and pass only the URI through XCom."),
"M16": (2,2,2,"Correct registry role: versioning, lineage, and approval status triggering CI/CD deployment."),
"M17": (2,2,2,"Correctly falls back to unsupervised feature and prediction drift plus proxy metrics when labels lag."),
"M18": (2,2,2,"Correct on NVIDIA base images, the Container Toolkit, and host driver minimum-version compatibility."),
"M19": (2,2,2,"Correctly separates liveness from readiness and ties readiness to model weights being loaded."),
"M20": (2,2,1,"Strong schema, freshness and property-based testing answer, but 95 words overruns a spoken reply."),
"M21": (2,2,2,"Account isolation, parameterised config and a gated promotion path directly answer the structuring question."),
"M22": (2,2,2,"Random search into Bayesian optimisation with successive halving and spot checkpointing is accurate."),
"M23": (2,2,2,"Correctly ties the retrain trigger to validation or business metric degradation, not raw input drift."),
"M24": (2,2,2,"Chunked time windows with capped concurrency is the right backfill answer; crisp delivery."),
"M25": (2,2,2,"Tokenised identifiers, cascading deletion across stores and a deletion audit log all fit the compliance ask."),
"M26": (2,2,2,"Centralised advisory-triggered rebuilds through a regression suite answers the patching question in 41 words."),
"M27": (2,2,2,"Balanced: names the multi-service case for a mesh and the sidecar latency cost against it."),
"M28": (2,2,2,"Correctly identifies training-serving skew and a shared feature-store transformation definition as the fix."),
"H01": (1,2,2,"Right debugging sequence, but citing the Model Registry as the place to inspect drift is a wrong tool."),
"H02": (2,2,1,"Correct use of ModelLatency versus OverheadLatency and real fixes, but 87 words is long to say."),
"H03": (2,2,1,"Correct automated pipeline with a ConditionStep gate and rollback; 86 words of API names strains delivery."),
"H04": (2,2,2,"Correctly reaches for kubelet events and load testing the memory spikes staging misses."),
"H05": (2,2,2,"Sensible first checks: data volume growth, external latency, resource throttling and late upstream data."),
"H06": (2,2,2,"Correctly diagnoses per-prefix request limits and fixes with prefix spreading, parallel reads and local caching."),
"H07": (2,2,2,"Clean discriminator: broken ranges or nulls mean a pipeline bug, normal inputs with rising error mean drift."),
"H08": (2,2,2,"Digest comparison first, then environment, architecture and resource limits; exactly the right sequence."),
"H09": (1,2,1,"Answers a CloudFormation stack question in Terraform state-file vocabulary; also 83 words of jargon."),
"H10": (2,2,2,"Correct order: cut traffic first, then point-in-time recovery and backfill of corrupted downstream data."),
"H11": (2,2,1,"Correct commit isolation, profiler and instance allocation checks, but 96 words is far past a spoken reply."),
"H12": (2,2,2,"Multi-region routing with health-checked failover and replication; zero downtime slightly overclaims async replication."),
"L01": (2,2,2,"Covers training, offline plus shadow validation, and canary rollout, answering all three parts concisely."),
"L02": (2,2,1,"Correct per-workload node pools, Karpenter, KEDA and spot batch, but 108 words is long to speak."),
"L03": (2,2,1,"Addresses all four parts including alert fatigue, but 121 words is far too long for a spoken reply."),
"L04": (2,2,2,"Handles late data via data intervals and idempotent partition overwrites, capped backfills, shared features."),
"L05": (2,2,2,"Import existing resources, DRY stacks with per-environment parameters, and a gated promotion path."),
"L06": (2,2,1,"Covers tests, gates, approver, canary and rollback correctly, but 107 words overruns a spoken answer."),
}

pairs_path, out_path = sys.argv[1], sys.argv[2]
pairs = json.load(io.open(pairs_path, encoding="utf-8"))
keys = [it["key"] for it in pairs["items"]]
assert set(keys) == set(V), sorted(set(keys) ^ set(V))
assert len(keys) == len(V), (len(keys), len(V))

out = {}
for k in keys:
    c, t, dv, r = V[k]
    assert len(r.split()) <= 25, (k, len(r.split()))
    out[k] = {"correctness": c, "on_topic": t, "delivery": dv, "reason": r}

with io.open(out_path, "w", encoding="utf-8") as f:
    f.write(json.dumps(out, ensure_ascii=False, indent=2))
    f.write("\n")
print("wrote %d entries" % len(out))
