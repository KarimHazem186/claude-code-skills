# Existing stacks: reviewing and fixing Jenkins, Java builds, Kubernetes, registries, Prometheus, ELK, Terraform and Ansible

Read this when the project **already runs** one of these tools, or a team that operates them asks for a review or a fix (often after a DevOps course). It is not a shopping list: for a small app that doesn't have them, the rest of the skill still says "managed platform or one VPS first". The decision rule:

| Situation | What you do |
|---|---|
| The stack exists and works, or a team runs it | Review it in place and keep it. Fix the traps below; don't replatform (no "move to Vercel / GitHub Actions" as the fix) |
| The stack exists but nobody can run it (one owner, no ops person) | Fix the dangerous traps first, then name the simpler setup and what moving would cost, and let the owner decide |
| The stack doesn't exist yet | Not this file: SKILL.md Step 3 and the "don't add Kubernetes/Jenkins to a small app" rule apply |

Each section: **Look at** (files) → **Traps** → **Fix** → **Verify**. In Review mode, report each trap as a row with `file:line` and change nothing until the user picks a fix. Which tests run in the pipeline is `qa-engineer`'s call; this file owns the gate (a deploy happens only when those tests passed). `scripts/deploy-check.mjs` was written for Node projects: on a Java repo it reports only Dockerfile/compose findings (and its "no HEALTHCHECK" note doesn't apply under Kubernetes). It does not read Jenkinsfiles, Kubernetes manifests, Secret YAML or `pom.xml`, so a short report from it proves nothing here: read the files below yourself.

---

## 1. Jenkins

**Look at:** `Jenkinsfile` (and shared libraries under `vars/`), `jenkins.yaml` (Configuration as Code), `plugins.txt`, the agent setup, and what the user can paste from *Manage Jenkins* (security realm, authorization, nodes, plugin manager warnings).

**Traps:**

| Trap | Why it hurts | Fix |
|---|---|---|
| Builds run on the controller (`agent any` with executors on the built-in node, `agent { label 'master' }` or `'built-in'`) | A build has the same file access as Jenkins itself (credentials, every job's config) and can overload and crash the controller | Built-in node: **0 executors**; builds on agents (static, Docker or Kubernetes agents) with labels. Check which jobs relied on the built-in node first. The old "master/slave" terms are now **controller/agent** |
| Plugins and core never updated | Jenkins publishes security advisories for core and plugins regularly; old plugins are a common way in | Update on a schedule (LTS line), read the advisories shown in *Manage Jenkins*, remove unused plugins, pin versions in `plugins.txt` if they use it |
| Jenkins reachable from the internet, anonymous read on, or "anyone can do anything" | Job logs, parameters and workspace files leak; with more rights, anyone runs code | Behind VPN/SSO or at least the proxy with TLS; a real security realm; matrix/role-based authorization; anonymous gets nothing |
| Credentials in Groovy double quotes: `sh "docker login -p ${PASS}"`, `echo` of a secret, passwords as job `parameters` | Groovy expands the secret before the shell runs, so it lands in process arguments and can break masking; parameters are stored in build history in plain text | `withCredentials([...])` or `credentials()` in `environment`, used in **single-quoted** `sh '...'` so the shell expands it; never `echo` a secret; secrets never as parameters; `docker login --password-stdin` |
| No `options` | A hung build holds an agent forever; two deploys race; build history fills `JENKINS_HOME` | `timeout(...)`, `disableConcurrentBuilds()`, `buildDiscarder(logRotator(numToKeepStr: '30'))`. With an approval step, put `timeout` on each stage (the production stage gets its own, longer one) instead of the whole pipeline |
| `triggers { pollSCM('* * * * *') }` | Load on Jenkins and the git host, delayed builds | A webhook from the git host (GitHub/GitLab/Bitbucket plugin); keep polling only where webhooks can't reach Jenkins |
| Test failures are swallowed (`-Dmaven.test.failure.ignore=true`, `\|\| true`, `catchError`) so `junit` marks the build **UNSTABLE** and the deploy stage still runs | A plain failing `mvn verify` fails the step; once its exit code is ignored, `junit` marks failed tests as UNSTABLE (yellow), not FAILED, and the next stages run, so broken code ships. `junit` in the pipeline-level `post` runs after the deploy and gates nothing | `junit` in the test stage's `post { always { ... } }`; then `options { skipStagesAfterUnstable() }` or the deploy stage's `when { expression { currentBuild.currentResult == 'SUCCESS' } }` (with `beforeAgent true`). Deploy only on SUCCESS |
| Production deploy straight after build, no approval, no smoke test, no rollback | Continuous **deployment** to production without automatic checks is a gamble | Continuous **delivery**: an `input` step (with `submitter`) before production, **or** an automatic gate that waits for the rollout, runs a smoke test and rolls back on failure. Put `input` in a stage with its own `agent` (top-level `agent none`) so waiting doesn't hold an executor |
| No backup of `JENKINS_HOME` | Job configs, credentials store and history are gone with the disk | Back it up (excluding workspaces and caches) with the `secrets/` folder, off the server; better, jobs as code (`Jenkinsfile` in each repo, JCasC for the controller) so a rebuild is quick; test a restore |
| Tools not pinned (`mvn` from whatever the agent has) | Builds differ between agents | Maven/Gradle wrapper in the repo, or `tools { jdk '...'; maven '...' }`, or a pinned build image as the agent |

**Fix (shape of a safe declarative pipeline):**

```groovy
pipeline {
  agent none
  options {
    disableConcurrentBuilds()                          // a build waiting for approval holds newer ones in the queue
    buildDiscarder(logRotator(numToKeepStr: '30'))
    skipStagesAfterUnstable()
  }
  stages {
    stage('Build and test') {
      agent { label 'java' }
      options { timeout(time: 20, unit: 'MINUTES') }
      steps {
        sh './mvnw -B -ntp verify'                     // unit + integration tests, once
        stash name: 'jar', includes: 'target/*.jar'    // the tested jar goes into the image
        script { env.IMAGE = "registry.example.com/myapp:${env.GIT_COMMIT}" }   // GIT_COMMIT exists only after checkout
      }
      post { always { junit '**/target/surefire-reports/*.xml, **/target/failsafe-reports/*.xml' } }
    }
    stage('Image') {
      agent { label 'docker' }
      options { timeout(time: 15, unit: 'MINUTES') }
      steps {
        unstash 'jar'
        withCredentials([usernamePassword(credentialsId: 'registry', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {
          sh '''
            echo "$REG_PASS" | docker login registry.example.com -u "$REG_USER" --password-stdin
            docker build -t "$IMAGE" .
            docker push "$IMAGE"
          '''
        }
      }
    }
    stage('Deploy staging') {
      agent { label 'deploy' }
      options { timeout(time: 15, unit: 'MINUTES') }
      steps { sh './deploy.sh staging "$IMAGE"' }
    }
    stage('Deploy production') {
      when {
        branch 'main'                                  // multibranch jobs only; a plain pipeline job has no branch condition
        beforeInput true
      }
      options { timeout(time: 1, unit: 'DAYS') }       // stage options apply before input, so this also limits the approval wait
      input {
        message 'Deploy this image to production?'
        submitter 'release-managers'
      }
      agent { label 'deploy' }
      steps { sh './deploy.sh production "$IMAGE"' }    // same image; waits for rollout, smoke test, rollback on failure
    }
  }
}
```

Adapt labels, credential ids and the deploy command to theirs; the single-quoted `sh` blocks are the point (the shell expands `$REG_PASS`, Groovy doesn't). A pipeline-level `timeout` would also count the time spent waiting for approval, hence one per stage. The image stage uses the jar that passed the tests (a runtime-only Dockerfile, section 3); `IMAGE` is set in a `script` step because a top-level `environment` block is evaluated before any checkout, when `GIT_COMMIT` is still empty. If the build already archives the jar or image elsewhere, keep that and add only what is missing.

**Verify:** the built-in node shows 0 executors; a commit with a failing test ends UNSTABLE or FAILED and the deploy stages show as skipped; the console log shows `****` where secrets are used; an anonymous browser session sees the login page only; a webhook delivery appears in the git host's webhook log; a `JENKINS_HOME` backup was restored once.

---

## 2. Maven and Gradle builds in CI

**Look at:** `pom.xml` (and parent POMs), `mvnw` + `.mvn/wrapper/`, `build.gradle(.kts)`, `settings.gradle(.kts)`, `gradlew` + `gradle/wrapper/`, `gradle.properties`, any `settings.xml` in the repo, the CI file.

**Traps → fix:**

| Trap | Fix |
|---|---|
| `mvn clean install` in CI (installs into the agent's local repo, picks up stale snapshots, noisy logs) | `./mvnw -B -ntp verify` (`-B` batch mode, `-ntp` no download progress); `deploy` only in the release/publish step |
| Wrapper not committed, so each agent uses its own Maven/Gradle | Commit `mvnw`/`gradlew` and their wrapper folders (`mvn wrapper:wrapper`, `gradle wrapper`), executable bit set |
| No dependency cache between runs (slow builds, rate-limited downloads) | Cache `~/.m2/repository` or `~/.gradle/caches` keyed on the build files, or a repository proxy (Nexus/Artifactory) |
| Tests run twice (`mvn install` in "Build", `mvn test` again in "Test") | One `verify`, then publish its reports; split stages only if each runs different tests |
| `-DskipTests` / `-x test` in the release build | The artifact that ships is the one that passed the tests: reuse the tested jar (`stash`/`unstash`, or the artifact repository) rather than packaging again. `-DskipTests` is acceptable only in an image build of a commit that already passed `verify` in the same pipeline |
| Unit and integration tests mixed in one Surefire run | Surefire for unit tests (`*Test`), Failsafe for integration tests (`*IT`, runs in `integration-test`/`verify`, so teardown still runs after a failure). Check the plugin docs for the current default patterns |
| `-SNAPSHOT` dependencies (or a `-SNAPSHOT` version) in a release | Release only with fixed versions; enforce with the Maven Enforcer rule that bans snapshots in releases, or the release plugin's check |
| Repository passwords or tokens in `pom.xml`/`build.gradle` | A `<server>` id in `settings.xml` supplied by CI (Jenkins config file / secret file), or `ORG_GRADLE_PROJECT_*` env vars from the CI secret store; rotate anything that was committed |
| Repository URLs over plain `http://` | Maven blocks external HTTP repositories by default in recent versions; use HTTPS for every repository and mirror |

**Verify:** a fresh agent with an empty cache builds with only the wrapper and JDK; the test count in the reports matches one run, not two; `grep -rn "SNAPSHOT" pom.xml` on a release tag is empty; no password in any committed build file.

---

## 3. Java containers (Dockerfile for JVM apps)

**Look at:** `Dockerfile`, `.dockerignore`, `application.properties`/`application.yml`, how the jar is built (in the Dockerfile or in CI).

**Traps:**
- `FROM openjdk:...`: the official `openjdk` image is **deprecated** on Docker Hub (only early-access builds still update). Use a maintained distribution such as `eclipse-temurin`, `amazoncorretto` or `sapmachine`.
- A **JDK** in the runtime image: bigger image, compilers and tools an attacker can use. Build with the JDK, run with a **JRE** (`eclipse-temurin:<version>-jre`) or a jlink-built runtime.
- Running as **root**, no `.dockerignore` (`target/`, `.git`, `.env*` copied in).
- `ENTRYPOINT java -jar app.jar` in **shell form**: `java` runs as a child of `/bin/sh`, so `SIGTERM` on deploy doesn't reach the JVM, the container is killed after the grace period and in-flight requests drop. Use exec form `ENTRYPOINT ["java", ..., "-jar", "/app/app.jar"]`.
- **Memory:** the JVM sizes its heap from the container limit as a percentage, and the default is small (historically 25%; check your JDK's release notes). Set `-XX:MaxRAMPercentage` explicitly (often 70–75 when the container runs only the app) instead of a fixed `-Xmx` that ignores the limit. Never run without a memory limit in Kubernetes.
- **Spring Boot Actuator** with `management.endpoints.web.exposure.include=*` on a public port: `env`, `configprops`, `heapdump` and `loggers` leak secrets and allow changes. Expose only `health` (the default) and the few you need (`info`, `prometheus`), on a separate management port that isn't routed publicly.

**Fix:**

```dockerfile
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN ./mvnw -B -ntp dependency:go-offline
COPY src/ src/
RUN ./mvnw -B -ntp package -DskipTests      # only if this pipeline already ran verify on this commit

FROM eclipse-temurin:21-jre
RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app app
WORKDIR /app
COPY --from=build /src/target/*.jar /app/app.jar
USER 10001
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
```

Use the Java version the project targets (`maven.compiler.release` / `java.toolchain`). `-DskipTests` here is fine only because the pipeline ran `verify` on the same commit before building the image; if the Dockerfile is the only build, run the tests in it. Better, when the CI already built and tested the jar: drop the build stage and copy that jar (`COPY target/*.jar /app/app.jar` in the runtime stage), as the Jenkins example in section 1 does. A numeric `USER` lets Kubernetes `runAsNonRoot` verify it.

**Health:** Kubernetes ignores the Dockerfile `HEALTHCHECK` and uses probes (section 4). Add a `HEALTHCHECK` only when the image runs under Docker/Compose, and check the tool it calls exists in the image (`docker run --rm <image> which curl`). Spring Boot Actuator offers `/actuator/health/liveness` and `/actuator/health/readiness`; whether they are on by default depends on the Boot version and environment, so request them once in staging. Recent Spring Boot versions (3.4+) shut down gracefully by default; older ones need `server.shutdown=graceful`.

**Verify:** `docker run --rm <image> id` shows a non-root uid; `docker stop` on a running container logs a graceful shutdown within seconds, not a kill after 10; inside the container `java -XX:+PrintFlagsFinal -version | grep -E 'MaxRAMPercentage|MaxHeapSize'` shows the heap you expect for the limit; `curl` on the public URL for `/actuator/env` returns 404.

---

## 4. Kubernetes manifests and Helm

**Look at:** `k8s/*.yaml`, `manifests/`, `Chart.yaml` + `values*.yaml` + `templates/`, `kustomization.yaml` + overlays, Argo CD `Application` / Flux `Kustomization` objects, and the CI step that deploys. Render before reviewing: `helm template . -f values-prod.yaml` or `kubectl kustomize overlays/prod`.

**Traps:**

| Trap | Fix |
|---|---|
| `image: myapp` or `:latest` | A **commit-SHA tag** (or `@sha256:` digest) written by CI. With `:latest`, `kubectl apply` of an unchanged manifest rolls nothing out and the pipeline is still green, rollback has nothing to roll back to, and nodes run different builds |
| No `resources` | `requests` for CPU and memory (scheduling) and a memory `limit` (the JVM sizes its heap from it); a CPU limit is optional and can throttle, decide deliberately |
| No probes, or one probe used for everything | `readinessProbe` (ready for traffic: may check dependencies), `livenessProbe` (process stuck: **never** checks the database, or a DB blip restarts every pod), `startupProbe` for slow JVM starts instead of a huge `initialDelaySeconds` |
| No `securityContext` | Pod: `runAsNonRoot: true`, `runAsUser: 10001` (or a numeric `USER` in the image), `seccompProfile: { type: RuntimeDefault }`; container: `allowPrivilegeEscalation: false`, `capabilities: { drop: ["ALL"] }`, `readOnlyRootFilesystem: true` with an `emptyDir` for `/tmp`. Aim for the Pod Security Standard "restricted" on the namespace |
| A `Secret` YAML committed to git | `data:` is **base64, not encryption**: anyone with the repo has the password. By default Secrets are also stored unencrypted in etcd. Rotate what was committed, remove it from git, and use Sealed Secrets, External Secrets Operator (from the cloud's secret manager) or SOPS; turn on encryption at rest and least-privilege RBAC on Secrets |
| Config changed in a `ConfigMap`, nothing happens | ConfigMaps used as **env vars are not updated** in running pods, and `subPath` mounts never update; only whole-volume mounts refresh, later. Roll the pods: a checksum annotation on the pod template in Helm (`checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . \| sha256sum }}`), Kustomize `configMapGenerator` (name with a hash), or `kubectl rollout restart deployment/<name>` |
| Ingress without TLS, or certificates renewed by hand | TLS on every host, cert-manager with an ACME issuer for renewal, HTTP → HTTPS redirect |
| Running the community **ingress-nginx** controller (`kubernetes/ingress-nginx`) | It was retired in March 2026: no more releases or security fixes. It is a different project from NGINX's own controller. Plan a move to Gateway API or another maintained controller; annotations don't carry over one-to-one, so migrate in staging, not the week of a launch |
| `replicas: 1`, default rollout, no disruption budget | At least 2 replicas for anything that must stay up; `strategy.rollingUpdate` (defaults are 25% / 25%; `maxUnavailable: 0` keeps full capacity during a deploy); readiness gates traffic; a `PodDisruptionBudget` (`policy/v1`) protects against node drains, not against your own rollout. With one replica, `minAvailable: 1` blocks drains forever: use `maxUnavailable: 1` or more replicas. A short `preStop` sleep helps the endpoint removal finish before the JVM shuts down |
| Everything in `default`, the CI uses a cluster-admin kubeconfig | A namespace per app/environment; the CI's service account may only update Deployments (and what it really applies) in its namespace; `automountServiceAccountToken: false` for pods that don't call the API; `kubectl auth can-i --list --as=system:serviceaccount:<ns>:<sa>` to check |
| How deploys happen is unclear | Two sound ways: **CI applies** (`kubectl apply` / `helm upgrade --install --atomic --wait --timeout 5m`; Helm 4 renamed `--atomic` to `--rollback-on-failure` and warns on the old name, then `kubectl rollout status --timeout=...`, which exits non-zero when the rollout misses its progress deadline) or **GitOps** (CI only writes the new tag into a config repo, Argo CD/Flux syncs; rollback = revert the commit). Not both fighting over the same objects; no manual `kubectl edit` on production |

**Fix (deployment shape):**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: myapp, namespace: myapp-prod }
spec:
  replicas: 2
  strategy: { type: RollingUpdate, rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } }
  selector: { matchLabels: { app: myapp } }
  template:
    metadata: { labels: { app: myapp } }
    spec:
      automountServiceAccountToken: false
      securityContext: { runAsNonRoot: true, runAsUser: 10001, seccompProfile: { type: RuntimeDefault } }
      containers:
        - name: app
          image: registry.example.com/myapp:3f9c2ab        # set by CI, never latest
          ports: [{ containerPort: 8080 }]
          envFrom: [{ secretRef: { name: myapp-secrets } }] # created by External Secrets / Sealed Secrets, not committed
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 768Mi }
          startupProbe:   { httpGet: { path: /actuator/health/liveness,  port: 8080 }, periodSeconds: 5, failureThreshold: 30 }
          livenessProbe:  { httpGet: { path: /actuator/health/liveness,  port: 8080 }, periodSeconds: 10 }
          readinessProbe: { httpGet: { path: /actuator/health/readiness, port: 8080 }, periodSeconds: 5 }
          lifecycle: { preStop: { sleep: { seconds: 5 } } }   # older clusters: exec ["sh","-c","sleep 5"] if the image has a shell
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: ["ALL"] }
          volumeMounts: [{ name: tmp, mountPath: /tmp }]
      volumes: [{ name: tmp, emptyDir: {} }]
```

Sizes are placeholders: take them from real usage (`kubectl top pod`, the metrics dashboard). The `sleep` preStop action needs a recent Kubernetes version; check the cluster's version and docs.

**Verify:** `kubectl get deploy myapp -o jsonpath='{..image}'` shows a SHA tag; a deploy with a broken image fails `rollout status` and the old pods keep serving; `kubectl rollout undo` works in staging; `kubectl drain` of one node keeps the app up; `kubectl auth can-i delete secrets --as=system:serviceaccount:myapp-prod:ci -n myapp-prod` says `no`; `git log --all -- '*secret*.yaml'` shows no Secret with real values (if it does, rotate).

---

## 5. Artifact registries (Nexus, GHCR, ECR, Harbor, Artifactory)

**Look at:** where CI pushes jars and images, `distributionManagement` in `pom.xml`, the registry's repositories, retention and access settings.

**Traps → fix:**
- **Tags that move** (`latest`, `prod`, a reused `1.0`): tag every image with the **commit SHA** (and a version on releases); turn on tag immutability where the registry has it; deploy by that tag or the digest.
- **Rebuilding for production:** build once, test that artifact, then **promote the same one** to staging and production (retag without rebuilding, e.g. `docker buildx imagetools create -t registry.example.com/myapp:prod registry.example.com/myapp:<sha>`, or the registry's copy/promote feature). A rebuild is a different artifact that nobody tested.
- **Maven repositories:** releases and snapshots in separate repositories; releases can't be redeployed (a version is published once; check the repository's deployment policy); CI deploys with a dedicated account from `settings.xml`, not an admin login.
- **No cleanup:** the registry disk grows until pushes fail. Cleanup policies keep the last N tags per app plus anything still running or needed for rollback, and delete untagged images and old snapshots; preview a policy before it runs, and check the registry's docs for how it deletes (soft delete, compaction job).
- **Access:** no anonymous pull of private images; the default admin password changed; pull credentials in the cluster (`imagePullSecrets` or the cloud's node identity) read-only.
- **Scan** images in the registry or the pipeline (Trivy, the registry's scanner) before promotion, the same rule as SKILL.md area 3.

**Verify:** the image running in production has the same digest as the one tested in staging; an old tag can still be pulled for rollback; a cleanup preview doesn't list running tags.

---

## 6. Prometheus, Alertmanager and Grafana

**Look at:** `prometheus.yml`, rule files (`*.rules.yml`, `alerts/`), `alertmanager.yml`, Grafana provisioning and `grafana.ini`, compose or Helm values (kube-prometheus-stack), which ports are published.

**Traps:**
- **"Alert on everything":** dozens of CPU and memory alerts that page at night and get muted. Page only on **symptoms users feel**: site/endpoint down, error rate up, latency (p95) up, saturation that is about to cause an outage (disk, DB connections, queue backlog), certificate or backup failure. Causes (CPU at 80%) go on a dashboard. Every alert has `for:` (no flapping), a `severity` label, an **owner** (the route), and a `runbook_url` (or a one-line runbook) saying what to check first.
- **Cardinality:** labels holding user ids, emails, full URLs with ids, request ids or raw error messages create a new series per value and blow up memory. Labels are bounded sets (route template, status class, method); per-user detail goes to logs or traces.
- **Exposure:** Prometheus (9090), Alertmanager (9093), node_exporter (9100), cAdvisor (often 8080), Pushgateway and Grafana (3000) have no auth or a default login when published. Don't publish them: bind to `127.0.0.1`/the private network, reach them over VPN/SSH tunnel, or put them behind the proxy with auth and TLS. Docker-published ports bypass `ufw` (SKILL.md area 5).
- **Grafana default admin login** (`admin`/`admin` until changed): set the admin password from a secret at first start, turn off sign-up and anonymous access, use SSO for a team.
- **Retention and disk:** Prometheus keeps 15 days by default; the risk is a disk too small for the series count, or a team that expects a year. Set retention time and size explicitly (flags `--storage.tsdb.retention.time` / `--storage.tsdb.retention.size`; newer versions also accept it in the config file, check the docs) and alert on the volume filling. Long-term history needs remote storage (Thanos, Mimir, a vendor), not a huge local retention.
- **Nobody watches the watcher:** if Prometheus or Alertmanager dies, no alert fires. Add an always-firing "Watchdog" alert routed to a dead man's switch (Healthchecks.io, the paging tool's heartbeat), and an external uptime check that doesn't depend on the cluster.
- **Alertmanager routing:** everything to one email nobody reads, no grouping (one outage = 200 messages), no inhibition (node down also fires every app alert on it). Route by team/severity, `group_by` alertname and service, inhibit symptoms when the cause alert fires, and send resolved notifications.

**Fix (one symptom alert):**

```yaml
groups:
  - name: myapp
    rules:
      - alert: MyappHighErrorRate
        expr: |
          sum(rate(http_server_requests_seconds_count{job="myapp", status=~"5.."}[5m]))
            / sum(rate(http_server_requests_seconds_count{job="myapp"}[5m])) > 0.05
        for: 10m
        labels: { severity: page, team: backend }
        annotations:
          summary: "myapp 5xx above 5% for 10 minutes"
          runbook_url: "https://wiki.example.com/runbooks/myapp-errors"
```

Metric names depend on the client library (this is Micrometer's Spring Boot name); check what `/actuator/prometheus` or the app's `/metrics` really exposes. `promtool check rules` and `amtool check-config` validate the files.

**Verify:** from outside, a port scan shows none of 9090/9093/9100/3000; stopping the app in staging fires the alert once with a runbook link and a resolved message after; the Watchdog heartbeat stops when Prometheus is stopped and the dead man's switch notifies; the TSDB status page (or `topk(10, count by (__name__)({__name__=~".+"}))`) shows no metric with thousands of series from a user-id label.

---

## 7. ELK, EFK and Loki (central logs)

**Look at:** compose or Helm values for Elasticsearch/OpenSearch, Kibana, Logstash, Fluent Bit/Fluentd, Promtail/Grafana Alloy, Loki config, ILM/ISM policies, the app's logging config (`logback-spring.xml`, `log4j2.xml`).

**Traps → fix:**
- **Elasticsearch or Kibana open to the internet without auth** (9200, 5601): a classic mass data leak. Elasticsearch 8+ turns security on by default; the trap is a tutorial compose with `xpack.security.enabled=false`, or an old cluster never secured. Security on, TLS, ports private, Kibana behind SSO or the proxy with auth, separate users for the shippers with write-only roles.
- **No retention:** indices grow until the disk hits the flood-stage watermark and Elasticsearch blocks writes. An ILM policy (rollover by size/age, delete after the agreed days; OpenSearch: ISM) on every log index. **Loki keeps logs forever by default**: enable retention in the compactor (`retention_enabled: true`) with a `retention_period` in `limits_config`. Use the same 14–30 days as SKILL.md area 7 unless the owner and `privacy-legal` agree otherwise.
- **Personal data and secrets in logs:** request bodies, `Authorization` headers, tokens, passwords, national ids, full card numbers. Log ids, not content; mask in the app (logging filter) and as a second layer in the shipper.
- **No correlation id:** logs from the gateway, the Java service and the worker can't be joined. Accept or create a request id at the edge (`X-Request-Id` or W3C `traceparent`), pass it on every outgoing call and queue message, and put it in the MDC so every log line has `trace_id`/`request_id`; OpenTelemetry does this when tracing is in place.
- **Local times and free text:** timestamps in local time, 12-hour clocks or no zone make cross-service ordering wrong. JSON logs with `@timestamp` in UTC ISO 8601 (`2026-03-01T09:15:02.123Z`), a level, the service name and the correlation id; multi-line Java stack traces joined into one event (JSON encoder, or the shipper's multiline rule).
- **Promtail** reached end of life in March 2026 (no more updates): plan a move to Grafana Alloy, which has a config converter.
- **Shipper drops logs silently** when the backend is slow: check its buffer and retry settings and alert on its error/drop metrics.

**Verify:** from outside, 9200/5601/3100 don't answer; an unauthenticated `curl` to Elasticsearch inside the network returns 401; the ILM/retention policy shows on the indices and the oldest index/chunk is within the agreed days; one request id found in the gateway log finds the matching lines in every service; a search for `password`, `Authorization` or a sample token returns nothing.

---

## 8. Terraform (and OpenTofu)

**Look at:** `*.tf`, `backend` block, `.terraform.lock.hcl`, `*.tfvars`, `.gitignore`, the CI job that runs plan/apply.

**Traps → fix:**
- **Local state, or `terraform.tfstate` in git:** state holds resource details and often secrets **in plain text**. Remote backend with locking (S3 with `use_lockfile = true` in recent versions, where the DynamoDB table is deprecated; GCS; azurerm; Terraform Cloud/HCP), bucket encrypted, versioned and private, access limited to the people and CI that run Terraform. If state was committed: remove it, rotate the secrets it contained.
- **`apply` without a reviewed plan:** `terraform plan -out=tfplan` on the pull request (output posted for review), then `terraform apply tfplan` of that exact plan after approval; any `destroy` or replace in the plan is read line by line. `prevent_destroy` on databases and buckets that hold data.
- **Versions float:** pin `required_version` and provider versions, commit `.terraform.lock.hcl`.
- **Secrets in `*.tfvars` in git:** pass them from the CI secret store or the cloud's secret manager; mark outputs `sensitive`.
- **Changes in the console** drift from the code: no manual changes to managed resources; a scheduled `terraform plan` that alerts on drift.
- One state for everything: split by environment (separate state per prod/staging) so a staging change can't touch production.

**Verify:** `git log --all -- '*.tfstate*'` is empty; two simultaneous `plan`s show a lock error for the second; CI can't apply without an approved plan; `terraform plan` on main shows "No changes".

---

## 9. Ansible

**Look at:** playbooks (`site.yml`, `playbooks/`), `roles/`, `inventory`/`hosts`, `group_vars/`, `host_vars/`, `ansible.cfg`, `requirements.yml`.

**Traps → fix:**
- **Not idempotent:** `shell`/`command` tasks that run every time and report "changed". Use the real modules (`apt`, `template`, `systemd`, `user`, `lineinfile`); where `shell` is needed, add `creates:`/`removes:` or `changed_when:`. A second run should report `changed=0`.
- **Secrets in plain text** in `group_vars` or the inventory: Ansible Vault (or a lookup from the secret manager), the vault password from the CI secret store, `no_log: true` on tasks that handle secrets.
- **Running straight on production:** `ansible-playbook site.yml --check --diff --limit <one host>` first (modules without check-mode support do nothing in check mode, and the diff can print secrets; `diff: false` on those tasks), then a canary host, then the rest (`serial:` for rolling changes).
- **Floating dependencies:** pin collections and roles in `requirements.yml`; run `ansible-lint` in CI.
- **Root everywhere:** connect as a normal user and use `become` only on the tasks that need it.

**Verify:** a second run reports `changed=0`; `grep -rn "password:" group_vars host_vars` finds only vault-encrypted values; the check-mode diff was read before the real run.

---

## 10. Review report rows

Add the findings to the normal Review table in SKILL.md, one row per trap, `Area` = the section name here (Jenkins, Build, Image, Kubernetes, Registry, Monitoring, Logs, IaC). Severity guide:

| Severity | Examples |
|---|---|
| Critical | A password or token committed (pom, Secret YAML, tfstate, vars); Elasticsearch/Kibana/Jenkins/Actuator `env` reachable from the internet; deploys to production even when tests failed |
| High | `:latest` in production manifests; builds on the controller; root containers with no securityContext; no probes or memory limits on a JVM; no approval or automatic rollback before production; state without locking |
| Medium | No timeout/concurrency/discarder options; polling; tests run twice; SNAPSHOT dependencies; no cleanup policy; cardinality or alert noise; no correlation id |
| Low | Naming (master/slave), wrapper missing on a single-agent setup, a dashboard without an owner |

Lead with what breaks or leaks, the smallest fix, and the order to fix it. Respect the stack the team runs.
