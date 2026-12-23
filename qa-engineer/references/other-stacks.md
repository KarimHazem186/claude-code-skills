# Other stacks (Java, Python, PHP, .NET, Go) and tests inside a CI/CD pipeline

Read this when Step 1 finds a non-JavaScript project (`pom.xml`, `build.gradle`, `testng.xml`, `*.feature`, `conftest.py`, `phpunit.xml`, `*.csproj`, `go.mod`) or a Jenkins/GitLab pipeline. The four principles and the 8 areas don't change; only the tools do. Tools and plugins change between versions: check the current docs before copying a flag or pinning a version.

- **Keep the stack the project already has.** An existing Selenium + JUnit/TestNG suite is fixed in place, not rewritten in Playwright. Suggest a switch only when the suite is being started over, and ask first.
- **Don't add tools the team won't read:** no Cucumber, Allure, Selenium Grid or a second runner unless there is a reason (below).
- [`scripts/test-check.mjs`](../scripts/test-check.mjs) reads JS/TS and Python only. On Java, PHP, .NET or Go it finds nothing useful for the backend tests; if the repo also has a front-end `package.json`, ignore its "no test runner / no test script / no test files" findings for the backend. Review by hand with the traps table in section 5.

---

## 1. Detect the stack

| File you find | Stack | Run locally | Run in CI | JUnit XML report |
|---|---|---|---|---|
| `pom.xml`, `mvnw`, `src/test/java` | Maven | `./mvnw test` (unit only) | `./mvnw -B -ntp verify` (unit + integration, once) | `target/surefire-reports/TEST-*.xml`, `target/failsafe-reports/TEST-*.xml` |
| `build.gradle(.kts)`, `gradlew` | Gradle | `./gradlew test` | `./gradlew check` (or `build`) | `build/test-results/<task>/*.xml` |
| `testng.xml` | TestNG suite file, usually wired into Surefire `suiteXmlFiles` | as above | as above | as above |
| `*.feature` + `cucumber-*` dependency | Cucumber (BDD) | as above | as above | as above |
| `pytest.ini`, `pyproject.toml` `[tool.pytest.ini_options]`, `conftest.py` | pytest | `pytest -x -q` | `pytest --junit-xml=reports/junit.xml` | the path you give |
| `phpunit.xml(.dist)`, `tests/Pest.php`, `artisan` | PHPUnit / Pest / Laravel | `php artisan test`, `vendor/bin/phpunit`, `vendor/bin/pest` | add `--log-junit reports/junit.xml` | the path you give |
| `*.csproj` referencing xUnit, `*.sln` | .NET | `dotnet test` | `dotnet test` + a logger (section 3) | `TestResults/` or the path you give |
| `go.mod`, `*_test.go` | Go | `go test ./...` | `go test -race -count=1 ./...` | via `gotestsum --junitfile report.xml` |

What the dependencies tell you (Java): `selenium-java` = browser E2E; `rest-assured` = API tests; `testcontainers` = real DB in tests; `spring-boot-starter-test` = JUnit 5 + Mockito + AssertJ; `h2` in test scope = an in-memory DB standing in for the real one (a trap, section 2.4); `cucumber-java` = BDD; `allure-*` = report layer.

---

## 2. Java

### 2.1 Tools map

| Need | Java default | Notes |
|---|---|---|
| Unit (area 2) | **JUnit 5** + AssertJ; `@ParameterizedTest` + `@CsvSource` for edge-case tables | TestNG if the project already uses it (`@DataProvider`); don't mix both in one module |
| Integration / API (area 3) | `@SpringBootTest(webEnvironment = RANDOM_PORT)` + Rest Assured over real HTTP, or `@SpringBootTest` + `@AutoConfigureMockMvc` (mock web environment, no server); **Testcontainers** for the real DB | Spring Boot connects to the container with `@ServiceConnection` (`spring-boot-testcontainers`) |
| API against a deployed test environment | **Rest Assured**, base URI from config | Staging or a preview env only, never production |
| External services | WireMock at the network edge, or the provider's test mode | Mockito only for clients of services you don't own |
| E2E (area 4) | **Selenium WebDriver** (existing suites) | Playwright for Java exists for new suites; ask first |
| Time | Inject `java.time.Clock`; `Clock.fixed(...)` in tests | Never `LocalDate.now()` deep in business code |
| Money | `BigDecimal` (or integer minor units), never `double` | `new BigDecimal("10.0").equals(new BigDecimal("10.00"))` is false: compare with `compareTo` / AssertJ `isEqualByComparingTo` |

### 2.2 Maven: Surefire for unit tests, Failsafe for integration tests

| | Surefire | Failsafe |
|---|---|---|
| Runs | unit tests, `test` phase | integration/browser/API tests, `integration-test` phase, results checked in `verify` |
| Default class names | `Test*`, `*Test`, `*Tests`, `*TestCase` | `IT*`, `*IT`, `*ITCase` |
| Report folder | `target/surefire-reports` | `target/failsafe-reports` |

- Failsafe needs both goals bound (`integration-test` and `verify`) in `pom.xml`. Run `mvn verify`, not `mvn integration-test`: that stops before teardown and before the result check.
- **Silent traps:** `*IT` classes in a project without Failsafe never run. Selenium or Rest Assured classes named `*Test` run in the unit phase, need a running app, and make the unit job slow or red. Name them `*IT` or select them by tag.
- **Pick suites by tag:** JUnit 5 `@Tag("smoke")` (or TestNG groups) + `-Dgroups=smoke` (Surefire/Failsafe `groups`; `excludedGroups` to leave some out).
- **Skipping:** `-DskipTests` skips Surefire (since Failsafe 3.6.0 it no longer skips Failsafe; older versions skipped both), `-DskipITs` skips Failsafe, `-Dmaven.test.skip` skips both and their compilation. A release build with any of them ships untested.
- **`-Dmaven.test.failure.ignore=true` / `<testFailureIgnore>true`** keeps the build going with failing tests (Maven calls it "NOT RECOMMENDED"). Remove it; it is how failing tests reach a deploy (section 4.3).
- **"Tests run: 0" is not a pass:** wrong class names, or JUnit 4 `org.junit.Test` annotations with only the JUnit 5 engine on the classpath, make tests disappear while the build stays green. Check the count in the report.
- **In CI:** `./mvnw -B -ntp verify` once (`-B` batch mode, `-ntp` no download progress). Not `mvn test` in one stage and `mvn install` in the next: `install` runs every test again. Wrapper committed (`mvnw`, `.mvn/wrapper/`). Surefire `rerunFailingTestsCount` and TestNG `retryAnalyzer` are retries, not fixes (area 6).

### 2.3 Gradle

- JUnit 5 needs `useJUnitPlatform()` on the `Test` task; without it the JUnit 5 tests are not found. Tags: `useJUnitPlatform { includeTags 'smoke' }`.
- `ignoreFailures = true` = Maven's `testFailureIgnore`: remove it.
- Integration tests get their own suite (the JVM Test Suite plugin, or a source set + a `Test` task) that `check` depends on, so `./gradlew check` runs them.
- Gradle skips tests when nothing changed (up to date). To rerun a flaky test locally use `./gradlew test --rerun` (or `cleanTest test`); CI on a fresh workspace runs them anyway.

### 2.4 Integration and API tests (area 3 in Java)

- **Real database:** `@SpringBootTest` + Testcontainers (Postgres/MySQL, the same engine and migrations, Flyway or Liquibase, as production). `@DataJpaTest` configures an embedded in-memory DB when one is on the classpath; H2 has different SQL, constraints and locking, so a green test can fail on Postgres. Use `@AutoConfigureTestDatabase(replace = Replace.NONE)` with a container.
- **Rollback, and where it does not happen:** `@DataJpaTest` and `@Transactional` tests roll back after each test, which hides races and commit-time behavior: race tests (stock, seats, coupons) run without the test transaction, on separate connections, against a reset DB. With `RANDOM_PORT` the server runs in another thread and transaction, so its writes are **not** rolled back even when the test is `@Transactional`: reset the DB per run or give each test unique data.
- **Don't mock your own code:** `@MockBean`/`@MockitoBean` on your own repository or service inside the test of that service tests the mock.
- **Permissions:** two real users; user B asks for user A's record and gets 403/404 with the data unchanged. `@WithMockUser(roles = "ADMIN")` on every test hides a missing ownership check.
- **Rest Assured:** assert the body and the effect (the row, the stock), not only `statusCode(201)`. One shared `RequestSpecification` (`RequestSpecBuilder`) with the base URI from a system property or env var defaulting to local. Log with `log().ifValidationFails()` and `logConfig().blacklistDefaultSensitiveHeaders()` (hides `Authorization`, `Cookie`; not on by default), never `log().all()` with real tokens in CI logs.

### 2.5 Selenium WebDriver (area 4 in Java)

- **Waits:** an explicit `WebDriverWait` + `ExpectedConditions` (`visibilityOfElementLocated`, `elementToBeClickable`, `urlContains`) at each step. No `Thread.sleep`. Don't mix implicit and explicit waits (the Selenium docs warn this causes unpredictable wait times); keep the implicit wait at 0.
- **Page objects:** one class per page or component holds the locators and the actions (`loginPage.signIn(user)`); assertions stay in the test, so a test reads like the user's flow. Locators: id, name, `data-testid` or visible text; never absolute XPath (`/html/body/div[3]/...`) or long CSS chains.
- **Drivers:** Selenium Manager (bundled since Selenium 4.6) finds and caches the right driver. Remove hard-coded `webdriver.chrome.driver` paths and committed driver binaries; WebDriverManager is optional. If CI agents have no internet, preinstall the browser and driver on the agent image. Selenium Grid only when you really need many browsers in parallel; at Essential one headless Chrome in CI is enough.
- **One driver per test** (a `ThreadLocal<WebDriver>` when running in parallel) and `driver.quit()` in `@AfterEach`/`@AfterMethod`, which runs even after a failure. A `static` shared driver breaks parallel runs and leaks browsers.
- **Base URL** from config (`-DbaseUrl=` or env), defaulting to the local app; the setup refuses a production host (same guard as [patterns.md](patterns.md) section 5).
- **On failure:** screenshot + page source, attached to the report, taken while the driver is still open: a JUnit 5 extension implementing `AfterTestExecutionCallback` (it runs before `@AfterEach`, where the driver is quit) that checks `context.getExecutionException()`, or, in TestNG, at the start of `@AfterMethod(alwaysRun = true)` with an `ITestResult` parameter (status `FAILURE`), before `quit()`.
- **Data:** each test creates its own user and order through the API or a factory; no shared `testuser1` that every test logs into and changes. Test credentials come from CI secrets, never from `testng.xml`, a `.properties` file or the code.

### 2.6 Cucumber only when the features are a real contract

- Use it when someone outside the developers (product owner, client, tester) reads or writes the `.feature` files and signs off on them as the acceptance criteria. Otherwise plain JUnit tests named after the behavior are cheaper and easier to maintain.
- If it stays: steps are thin and call page objects or API clients; steps are reused by domain, not one step per sentence variant; scenarios share no static state (use the per-scenario object from dependency injection); tags (`@smoke`) pick suites; each scenario runs alone.

### 2.7 TestNG specifics

`testng.xml` defines suites and `parallel="methods"|"classes"` (drivers must be thread-safe, see 2.5). `dependsOnMethods` chains create order dependence: each test sets up its own data instead. `@DataProvider` is the table-driven tool; screenshots per 2.5.

---

## 3. Python, PHP, .NET, Go (short)

**Python (pytest).** Basics in [patterns.md](patterns.md) section 6. Django: `pytest-django` with `@pytest.mark.django_db`. Parallel with `pytest-xdist` needs one DB per worker. Order bugs: `pytest-randomly`. Reports: `pytest --junit-xml=...`. Traps: `time.sleep`, session-scoped fixtures that tests mutate, settings that point tests at the dev DB.

**PHP (PHPUnit / Pest / Laravel).**
- Run with `php artisan test`. `RefreshDatabase` migrates, then wraps each test in a transaction when the schema is current. Factories: `User::factory()->create()`. Seeders: `$this->seed()`. External HTTP: `Http::fake()`.
- **Check which database the tests use:** the `<env>` lines in `phpunit.xml` or `.env.testing`. If neither sets it, the tests use the `.env` database, and `RefreshDatabase` wipes it.
- SQLite in memory standing in for MySQL/Postgres is the same trap as H2.
- Reports: `--log-junit`. Pest runs in parallel with `--parallel`.

**.NET (xUnit).**
- Integration tests use `WebApplicationFactory<Program>` (`Microsoft.AspNetCore.Mvc.Testing`) plus Testcontainers for .NET. The EF Core InMemory provider is not a relational database, so don't use it to prove queries or constraints. Edge-case tables: `[Theory]` + `[InlineData]`.
- xUnit runs test classes in parallel, so share a DB container through `IClassFixture`/`ICollectionFixture` and give each test its own data.
- Reports in the classic VSTest mode: `--logger trx` is built in; JUnit XML needs the `JUnitXml.TestLogger` package (`--logger "junit;LogFilePath=..."`). The newer Microsoft.Testing.Platform mode uses report extensions instead: check the current docs for the project's mode.

**Go.**
- Table-driven tests with `t.Run`. Handlers through `net/http/httptest`; a real DB through testcontainers-go.
- `-race` finds data races. `-count=1` turns off the test cache. `-shuffle=on` randomizes order and prints the seed to reproduce.
- `t.Parallel()` tests must not share mutable state. JUnit XML comes from `gotestsum --junitfile`.

---

## 4. Tests inside a CI/CD pipeline

The pipeline file belongs to `devops-engineer`; this section decides which tests run at each stage and what must block a deploy.

### 4.1 Which suites run where

| Stage | Suites | Against | A failure… |
|---|---|---|---|
| **Pull/merge request** | unit + integration/API (test DB as a service or Testcontainers) + 1–3 E2E smoke on one browser | the app started inside the job | blocks the merge |
| **Merge to main** | the same suites again, in the same `verify` that builds the one artifact/image tagged with the commit (main is a new commit after a merge or squash) | the app started inside the job | stops the deploy of that commit |
| **After deploy to staging** | smoke: health, login, the main flow, one safe write with a seeded test account | the staging URL (`https://staging.example.com`) | blocks promotion of that same artifact to production |
| **Nightly** | full regression: every E2E, all browsers, mobile and RTL, slow suites | staging or a fresh environment | notifies an owner; a red nightly blocks the next release |
| **Performance** | load tests, only with a trigger | staging (`speed-engineer`) | reviewed by a person |
| **After production deploy** | read-only health check only, no test writes (owned by devops-engineer) | production | triggers the rollback |

### 4.2 Publish the results

- Every runner writes JUnit XML (section 1); the CI shows it. Jenkins: the `junit` step in the **test stage's** `post { always { … } }`. GitLab: `artifacts: when: always` + `reports: junit: <file>`. GitLab's report **does not change the job status**: the test command itself must exit non-zero. GitHub Actions has no built-in JUnit view: upload the XML and traces as artifacts with `if: always()`, or use a test-report action (third party: ask first, check its current docs).
- Keep failure evidence as artifacts: screenshots, page source, Playwright traces, logs.
- **Allure is optional:** nice history and attachments, but one more plugin and report step. Add it only when someone reads it.

### 4.3 A failing or UNSTABLE result blocks the deploy

- **The test command must fail its stage.** Remove whatever swallows the exit code on test jobs: `-Dmaven.test.failure.ignore=true`, `<testFailureIgnore>`, Gradle `ignoreFailures = true`, `|| true`, `catchError(buildResult: 'SUCCESS', …)`, GitHub `continue-on-error: true`, GitLab `allow_failure: true`.
- **Jenkins:** the `junit` step marks the build **UNSTABLE** when a test failed, but later stages still run. So the deploy stage needs a second guard: `options { skipStagesAfterUnstable() }`, or `when { expression { currentBuild.currentResult == 'SUCCESS' } }` on the deploy stage. A `junit` step in the pipeline-level `post` runs after the deploy, which is too late to stop it.
- **Empty is not green:** `junit` fails the build on missing or empty results by default. Don't set `allowEmptyResults: true` to silence it; find out why 0 tests ran.
- **Production:** continuous delivery means a person approves the promotion after staging smoke passes. Continuous deployment means an automatic promotion backed by health checks and an automatic rollback. A pipeline that deploys to production with neither is unsafe (devops-engineer owns that gate).

The test side of a Jenkinsfile; devops-engineer owns the rest (agents, timeouts, credentials):

```groovy
options { skipStagesAfterUnstable() }
stages {
  stage('Test') {
    steps { sh './mvnw -B -ntp verify' }   // fails the stage when a test fails
    post { always { junit '**/target/*-reports/TEST-*.xml' } }
  }
  stage('Deploy to staging') {
    when { expression { currentBuild.currentResult == 'SUCCESS' } }
    steps { sh './deploy.sh staging' }
  }
  stage('Smoke on staging') {
    // a `smoke` profile that runs only @Tag("smoke") tests
    steps { sh './mvnw -B -ntp clean verify -Psmoke -DbaseUrl=https://staging.example.com' }   // clean: no old reports counted as this run
    post { always { junit '**/target/*-reports/TEST-*.xml' } }
  }
}
```

### 4.4 Quality gates

- **Required to merge:** all tests pass; the test count didn't fall to 0 or drop sharply; **coverage on changed code** (e.g. most of the new or changed lines in risky folders covered). Not a global percentage, which rewards tests of getters and punishes old code nobody touched. SonarQube applies its gate to "new code"; a diff-coverage step over the JaCoCo / coverage.py / Go / coverlet report does the same. The setup belongs to devops-engineer and code-quality; you say what the gate checks.
- A test that passed only on a retry counts as flaky, not green (area 6).

### 4.5 Test data as code

- Factories/builders and a seed script live in the repo and run on a fresh DB in every CI job (service container or Testcontainers), after the same migrations as production ([patterns.md](patterns.md) section 5).
- Never a shared copy of production data in CI or staging. Staging smoke uses test accounts created by the seed, with unique data per run (`qa+${BUILD_NUMBER}@example.com`), payment test mode and a message sink, so no real customer is charged or messaged.

### 4.6 Shift-left, in practice

- Tests ship in the same PR as the feature. At Standard, a new write path or permission rule without a test is not done.
- Each acceptance criterion (from `product-manager`) becomes one test named after it. Plain Given/When/Then test names are enough; Cucumber only per 2.6.
- A tester reads the acceptance criteria before coding starts and adds the edge cases (zero, Arabic input, user B, double submit), so they become tests up front instead of bug reports later.
- Every fixed bug gets a regression test that was seen failing first (Fix mode).

### 4.7 What the CI job needs (tell devops-engineer)

- JDK version (from `maven.compiler.release` or the Gradle toolchain), the committed wrapper, a dependency cache (`~/.m2/repository` or the Gradle cache) keyed on the build files.
- Docker on the agent when tests use Testcontainers, or a DB service container.
- A headless browser on the agent for Selenium; the driver comes from Selenium Manager, or is preinstalled when agents have no internet.
- `baseUrl` and test credentials as CI secrets (Jenkins `withCredentials`), never in `pom.xml`, `testng.xml` or the code.
- The report paths from section 1 for the publisher, and the artifacts to keep on failure.

---

## 5. Traps to look for in a review

| Trap | Why it hurts | Fix |
|---|---|---|
| Tests (UI or API) pointed at the production URL, or writing real orders there | Real customers' data changed; real charges and messages | Base URL from config, defaulting to local; staging for smoke; a guard that refuses production hosts. **Critical** |
| `-Dmaven.test.failure.ignore`, `ignoreFailures`, `\|\| true` + `junit`, deploy stage without a SUCCESS gate | Failing tests turn the build UNSTABLE and it deploys anyway | Let the test command fail; `skipStagesAfterUnstable()` or a `when` on SUCCESS |
| `Thread.sleep`, or an implicit wait mixed with explicit waits | Slow and flaky; unpredictable wait times | Explicit `WebDriverWait` per step, implicit wait 0 |
| `static WebDriver`, no `quit()` | Parallel runs collide; browsers leak on the agent | One driver per test or a `ThreadLocal`, `quit()` in an after hook |
| Absolute XPath, locators repeated in every test | Breaks on any layout change | Page objects; id, name, `data-testid` or visible text |
| One shared test account or order id, hard-coded passwords | Tests depend on each other; secrets in git | Data created per test; credentials from CI secrets |
| Browser/API tests named `*Test` (run by Surefire) or `*IT` with no Failsafe | Unit job needs a running app, or the ITs never run | Failsafe with `*IT`, or tags + a separate job |
| JUnit 4 annotations with only the JUnit 5 engine, Gradle without `useJUnitPlatform()` | "Tests run: 0" and a green build (recent Gradle fails a test task that has test sources but discovers no tests; older versions and Maven don't) | Fix the engine or annotations; check the count |
| H2 / SQLite / EF InMemory standing in for the real DB | Green tests, broken SQL, constraints and locking in production | Testcontainers with the production engine |
| `@MockBean`/`@MockitoBean` of the class under test | The test checks the mock | Real beans + real DB; mock only external clients |
| Rest Assured asserting only the status code; `log().all()` | Wrong body or no DB write still passes; tokens in CI logs | Assert body and effect; `log().ifValidationFails()` + `blacklistDefaultSensitiveHeaders()` |
| `mvn test` then `mvn install` in the next stage; `clean install` everywhere | Tests run twice; slow pipeline | `./mvnw -B -ntp verify` once |
| `-DskipTests` / `-Dmaven.test.skip` in the release build | Ships code no test checked | Release the artifact that passed the pipeline |
| `retryAnalyzer`, `rerunFailingTestsCount`, high retries | Flaky tests hidden as green | Find the cause (area 6); retries only to collect evidence |
| Cucumber with no business reader | Step sprawl, slow to change | Plain JUnit tests named after the behavior |
