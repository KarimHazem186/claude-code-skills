# AWS access

Read this when the project touches AWS: `@aws-sdk/*` or `aws-sdk` in `package.json`, `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` in env files or setup docs, a `~/.aws` profile in a README or script, IAM or bucket-policy JSON, `*.tf` with `provider "aws"`, CDK, CloudFormation or SAM templates, or an app that runs on EC2, ECS, Lambda, Elastic Beanstalk or Lightsail. It covers who and what can get into the account: people, the app's credentials, a leaked key, S3 access, instance metadata (IMDS) and SSRF, security groups, and detection.

Running, scaling, backups, monitoring, logs and cost on AWS belong to `devops-engineer`. The S3 upload checks (magic bytes, EXIF, size) stay in [exposure-and-platform.md](exposure-and-platform.md) §4, and the SSRF code in §7.

**The repo shows only half of it.** Code, policies and Terraform are in the repo. Root MFA, account-level Block Public Access, CloudTrail, console users and live bucket policies are in the account. In an audit, say which of these you could not see, and offer the read-only commands in §8 for the user to run with their own credentials. Never open `~/.aws/credentials` or print an `.env` value; list profile names (`aws configure list-profiles`) and variable names only.

## 1. People: who signs in to the account

| Rule | Why |
|---|---|
| **Root user: MFA on, no access keys, used only for the few tasks that need root.** A passkey or security key is the strongest MFA. Keep the root email and phone current; they are the recovery path | Root can do everything, including close the account, and its permissions can't be limited. AWS now requires root MFA on every account type (registered within 14 days of first sign-in); check it is really on |
| **One identity per person, never a shared login.** Teams use IAM Identity Center (enabling it in a standalone account creates an AWS Organization with that account as the management account). A small team without that: one IAM user per person with a console password and MFA, in a group that holds the policy | A shared password in a WhatsApp group can't be revoked for one person, and CloudTrail can't tell who did what |
| **Laptops get short-lived credentials:** `aws sso login` for Identity Center users, or `aws login` (AWS CLI 2.32.0 or later, uses the console sign-in and rotates temporary credentials) | A long-lived key in `~/.aws/credentials` is the one stolen by a malicious npm install (exposure-and-platform.md §6) |
| **Someone leaves → their access goes the same day,** and any key they saw is rotated | Former staff and freelancers are a common way back in |

## 2. Code: what the app uses to call AWS

**Do:** give the app a role, not a key. The SDK finds role credentials by itself; no `accessKeyId` in code.

| Where the code runs | Credentials | Notes |
|---|---|---|
| EC2 | **Instance profile** (an IAM role attached to the instance) | Remove `AWS_ACCESS_KEY_ID` from the server's env: the SDK's default chain reads env keys **before** the instance role, so a forgotten key keeps winning. Require IMDSv2 first (§5) |
| ECS | **Task role** (not the task execution role, not the EC2 host's role) | Credentials come from `169.254.170.2`; on the EC2 launch type also block containers from the host's IMDS (§5) |
| Lambda | The function's **execution role** | One role per function, scoped to what it touches |
| GitHub Actions | **OIDC role**, no keys in repository secrets | Trust policy below. The workflow file belongs to `devops-engineer` |
| Vercel | **Vercel OIDC federation** (`@vercel/oidc-aws-credentials-provider`, role ARN in `AWS_ROLE_ARN`) | Trust `sub` limited to the team, project and environment (`owner:<team>:project:<name>:environment:production`); check Vercel's current docs |
| Any other host (a VPS elsewhere, Railway, Netlify) with no OIDC to AWS | **One dedicated IAM user per app and environment**, access key only (no console password), policy scoped to its bucket and prefix, key in the host's secret store | Rotate by creating the second key, deploying it, deactivating the old one, then deleting it. Never the same key on a laptop |

GitHub Actions trust policy: limit `aud` **and** `sub` to the repository and branch (or a protected environment). IAM refuses a GitHub trust policy without `sub` or with only a wildcard, but `repo:myorg/*` still lets every repository in the org in.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:myorg/myapp:ref:refs/heads/main"
      }
    }
  }]
}
```

**Least privilege for the app's role or user:** the bucket and prefix it uses, the actions it calls, nothing else. No `"Action": "*"`, no `"s3:*"`, no `"Resource": "*"`, no `AdministratorAccess` on an app identity.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "AppObjects", "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::myapp-uploads/uploads/*" },
    { "Sid": "AppListOwnPrefix", "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::myapp-uploads",
      "Condition": { "StringLike": { "s3:prefix": "uploads/*" } } }
  ]
}
```

Drop the `ListBucket` statement if the app never lists. Object actions take the `/*` ARN; `ListBucket` takes the bucket ARN, which is why copied policies often grant one or the other to the wrong resource.

**Verify:** search code for `accessKeyId`, `secretAccessKey`, `credentials: {`, `AWS.config.update`; policy JSON and Terraform for `"*"` in `Action` or `Resource`, `s3:*`, `AdministratorAccess`, an `aws_instance` without `iam_instance_profile`, and `aws_iam_access_key` (its secret lands in the Terraform state, so the state file is a secret too). IAM Access Analyzer policy validation (free) flags overly broad statements; an external access analyzer (free, one per Region in use) lists buckets, roles and KMS keys reachable from outside the account. The unused-access analyzer is paid; check the pricing page.

## 3. A leaked access key

Contain first; the analysis comes after. Each step is the user's, in the console or CLI, with their own credentials.

1. **Deactivate the key now:** IAM → Users → the user → Security credentials → Deactivate, or `aws iam update-access-key --user-name myapp-s3 --access-key-id <key id> --status Inactive`. Give the app a new key (or better, a role, §2) and redeploy, then delete the old key. Deleting the line from git is not containment: bots find public keys within minutes.
2. **Sessions already made with it keep working.** Temporary credentials the attacker created with the key (`GetSessionToken`, or `AssumeRole` into a role the key could assume) stay valid until they expire, up to 36 hours. Attach AWS managed `AWSDenyAll` to the user if nothing else uses it (it also blocks a new key on that same user). Otherwise attach the policy below with the time **now, right after deactivating the key** (not the time of the leak: `DateLessThan` denies only sessions issued before that time, and the attacker's were issued after the leak); it doesn't affect long-term keys. Then use **Revoke active sessions** on every role the user could assume.

```json
{ "Version": "2012-10-17",
  "Statement": { "Effect": "Deny", "Action": "*", "Resource": "*",
    "Condition": { "DateLessThan": { "aws:TokenIssueTime": "2026-12-20T09:00:00Z" } } } }
```

3. **An `AWSCompromisedKeyQuarantine…` policy on the user** means AWS found the key in public. It limits some actions, not all. Leave it until the key is deleted.
4. **What did it do?** CloudTrail Event history is on by default, free, keeps 90 days of management events, and is **per Region**. Look up the key ID (the ID is not the secret) in every Region:

```bash
KEY_ID="the leaked key ID (starts with AKIA)"   # the ID only, never the secret
for r in $(aws ec2 describe-regions --query "Regions[].RegionName" --output text); do
  echo "== $r"
  aws cloudtrail lookup-events --region "$r" \
    --lookup-attributes AttributeKey=AccessKeyId,AttributeValue="$KEY_ID" \
    --start-time 2026-12-01T00:00:00Z --query "Events[].[EventTime,EventName]" --output text
done
```

   Calls made with temporary credentials carry their own key IDs, so run the loop again with `AttributeKey=Username,AttributeValue=myapp-s3` (the IAM user's name), and look up the roles that user could assume (`AttributeKey=EventName,AttributeValue=AssumeRole`). S3 object reads (`GetObject`) are data events and **are not in Event history**. Without a trail that logs S3 data events, or server access logs, "no sign of downloads" proves nothing: treat the data the key could read as exposed, and hand notification duties to `privacy-legal`.
5. **Look for what an attacker leaves behind,** in every Region: new IAM users, access keys, login profiles, roles and trust-policy changes (`CreateUser`, `CreateAccessKey`, `CreateLoginProfile`, `AttachUserPolicy`, `PutUserPolicy`, `UpdateAssumeRolePolicy`), EC2 instances and Spot requests (often large GPU types), Lambda functions, key pairs, SES sending. Check Billing and Cost Explorer by Region and service, and open an AWS Support case about charges you didn't make.
6. **Then the code:** move the app to a role (§2), rotate every other secret that sat in the same file, and clean the git history only after rotating (SKILL.md, Incident mode).

## 4. S3 access

New buckets start private: Block Public Access on and ACLs disabled (Object Ownership "Bucket owner enforced"). Buckets become public when someone follows an old tutorial.

**Do:**
- **Block Public Access, all four settings, at the account level and on each bucket.** The account setting covers every bucket in every Region; `BlockPublicPolicy` at the account level also stops someone with policy rights from turning it off per bucket. BPA doesn't rewrite policies: switching it off later makes an old public policy live again.

```bash
aws s3control put-public-access-block --account-id 111122223333 \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

- **ACLs stay off** (Bucket owner enforced). Code that sends `ACL: 'public-read'` fails with `AccessControlListNotSupported`; the fix is a presigned URL or CloudFront, not turning ACLs back on.
- **Read the bucket policy for these traps:**

| In the policy | What it really means |
|---|---|
| `"Effect": "Allow"` with `"Principal": "*"` or `{"AWS": "*"}` | Anyone on the internet, no AWS account needed |
| That Allow plus an `aws:Referer` condition | Still anyone: the client sets `Referer`. AWS says not to use it to keep people out |
| `s3:GetObject` on `arn:aws:s3:::bucket/*` for uploads | Every file (ID cards, invoices) opens by URL; keys like `kyc/<user>/id.jpg` are easy to guess |
| `s3:ListBucket` on `arn:aws:s3:::bucket` to everyone | Anyone lists every file name |
| `"Effect": "Deny"` with `"Principal": "*"` and a condition | Fine: the non-TLS and outside-the-org denies are written this way |
| Allow with a fixed `aws:SourceArn`, `aws:SourceAccount`, `aws:PrincipalOrgID`, `aws:SourceVpce` or a narrow `aws:SourceIp` | Not public (S3 treats an `aws:SourceIp` range wider than /8 as public) |

- **Refuse plain HTTP** with a deny on both the bucket and its objects:

```json
{ "Version": "2012-10-17",
  "Statement": [{ "Sid": "DenyNonTLS", "Effect": "Deny", "Principal": "*", "Action": "s3:*",
    "Resource": ["arn:aws:s3:::myapp-uploads", "arn:aws:s3:::myapp-uploads/*"],
    "Condition": { "Bool": { "aws:SecureTransport": "false" } } }] }
```

- **Private files: check ownership in the database, then sign the stored key.** A presign route that signs whatever `key` the browser sends is an IDOR. GET URLs live 60 to 300 seconds and download as attachments:

```js
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// after: const doc = await db.document.findFirst({ where: { id, userId: user.id } }); if (!doc) → 404
const url = await getSignedUrl(s3, new GetObjectCommand({
  Bucket: process.env.S3_BUCKET, Key: doc.storageKey, ResponseContentDisposition: 'attachment',
}), { expiresIn: 120 });
```

  Expiry can be up to 7 days with an IAM user's key, but a URL signed with role credentials dies when that session ends (an EC2 role's credentials last about 6 hours), and any URL dies when its signing key is deactivated. So short URLs made on demand are the reliable pattern.
- **Browser uploads: presigned POST** with a key the server chose, a size range and an exact type. `createPresignedPost` defaults to 3600 seconds; set it lower:

```js
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';

const key = `uploads/${user.id}/${crypto.randomUUID()}.jpg`;        // never the user's filename
const { url, fields } = await createPresignedPost(s3, {
  Bucket: process.env.S3_BUCKET, Key: key, Expires: 120,
  Conditions: [['content-length-range', 1, 5_000_000], ['eq', '$Content-Type', 'image/jpeg']],
  Fields: { 'Content-Type': 'image/jpeg' },
});
// browser: FormData with every field, the file appended last, POST to url
```

  Then the server checks the stored object before attaching it to a record (exposure-and-platform.md §4). The bucket's CORS allows only the app's origin and `POST`.
- **Public assets (product photos, a static site): a private bucket behind CloudFront with Origin Access Control,** not a public bucket and not the S3 website endpoint (HTTP only, needs a public bucket, can't use OAC). OAI is the legacy option. The bucket policy names the distribution:

```json
{ "Version": "2012-10-17",
  "Statement": [{ "Sid": "AllowCloudFrontOAC", "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" }, "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::myapp-public-assets/*",
    "Condition": { "StringEquals": { "AWS:SourceArn": "arn:aws:cloudfront::111122223333:distribution/EDFDVBD6EXAMPLE" } } }] }
```

  Keep public assets and private uploads in **separate buckets**, so one policy mistake can't publish the ID cards.
- **Encryption is not access control.** With the default SSE-S3, anyone the policy lets in reads the file in plain form. With SSE-KMS and a customer managed key, the key policy is a second gate: readers need `kms:Decrypt`, CloudFront OAC needs its own key-policy statement, and the key policy never allows `"Principal": "*"`.

**Closing a public bucket:** say what stops loading (images on pages that used the raw S3 URL, links already shared) and what replaces it (CloudFront, presigned URLs). Files that were public should be treated as already copied.

## 5. Instance metadata (IMDS) and SSRF

Every EC2 instance answers on `http://169.254.169.254` (and `[fd00:ec2::254]` when enabled) with its metadata, its user data and **the temporary credentials of its role** (`/latest/meta-data/iam/security-credentials/<role>`). An SSRF in the app (link preview, "import image from URL", a webhook tester) that reaches it hands those credentials to the attacker.

**Do:**
- **Require IMDSv2.** A metadata request then needs a token obtained with a `PUT` and a header, which a typical SSRF (a GET to a URL the attacker picks) can't send. Check the `MetadataNoToken` CloudWatch metric is zero first, so nothing on the box still uses v1.

```bash
aws ec2 modify-instance-metadata-options --instance-id i-0123456789abcdef0 \
  --http-tokens required --http-endpoint enabled --http-put-response-hop-limit 1
# new instances in this Region (repeat per Region); use 2 only if containers on them need IMDS
aws ec2 modify-instance-metadata-defaults --region eu-central-1 --http-tokens required --http-put-response-hop-limit 1
```

  Terraform: `metadata_options { http_endpoint = "enabled"  http_tokens = "required"  http_put_response_hop_limit = 1 }`.
- **Hop limit 1 unless containers on the instance need IMDS.** Containers in bridge networking count as an extra hop, so AWS suggests 2 for them. Better: give containers their own credentials (ECS task role) and block their access to the host's IMDS (on ECS: `ECS_AWSVPC_BLOCK_IMDS=true` for `awsvpc` tasks, an iptables rule for bridge mode; check the current ECS docs).
- **Scripts and old docs use the token form:**

```bash
TOKEN=$(curl -sf -X PUT "http://169.254.169.254/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 21600")
curl -sf -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/instance-id
```

- **IMDSv2 does not replace the SSRF check.** ECS task credentials at `169.254.170.2` need no token (only an unguessable path from the container's environment), and an SSRF also reaches Redis, admin ports and other hosts in the VPC. Use the resolved-IP check in [exposure-and-platform.md](exposure-and-platform.md) §7: it blocks `169.254.0.0/16` and `fc00::/7` (which covers `fd00:ec2::254`). A hostname or `startsWith('http')` check is bypassed by a redirect or a DNS name.
- **Fix order:** when moving a server from a static key to an instance role, fix the SSRF and require IMDSv2 **before or in the same change**. Otherwise the new role's credentials become reachable through the hole.
- **No secrets in user data.** Any process on the instance can read it through IMDS, and so can anyone with permission to describe the instance's attributes. The app reads secrets at runtime from SSM Parameter Store or Secrets Manager with its role (`devops-engineer` sets those up).

## 6. Security groups are the access layer

Security groups allow only (no deny rules), are stateful, and a new one has no inbound rules. They decide what can reach the instance at all.

| Port | Source |
|---|---|
| 80 / 443 on the load balancer, or on the single web server (Nginx/Caddy) when there is no load balancer | `0.0.0.0/0` and `::/0` (the only public rule) |
| App port (3000, 8080) | The load balancer's security group ID; with no load balancer, not open at all (the proxy reaches it on localhost) |
| 22 (SSH) / 3389 (RDP) | **Closed:** SSM Session Manager or EC2 Instance Connect instead (prove a session works before removing the rule; setup is `devops-engineer`'s). If it must stay open, the admin's IP as `/32`, never `0.0.0.0/0` or `::/0` |
| 5432 / 3306 / 27017 / 6379 (databases, Redis) | The app's security group ID only. RDS "Publicly accessible" = No |

A custom network ACL denies everything until rules are added and is stateless (return traffic needs the ephemeral port range); most apps need only security groups.

**Verify:** `aws ec2 describe-security-groups --filters Name=ip-permission.cidr,Values=0.0.0.0/0 --query "SecurityGroups[].[GroupId,GroupName]"`, then the same with `Name=ip-permission.ipv6-cidr,Values=::/0`; read the ports on each group found. In Terraform, search `cidr_blocks = ["0.0.0.0/0"]` and `ipv6_cidr_blocks = ["::/0"]` on anything but 80/443.

## 7. Detection

| What | How |
|---|---|
| **A lasting record of every Region** | One multi-Region trail (console-created trails start logging on their own; the CLI needs `--is-multi-region-trail`, `--enable-log-file-validation` and `aws cloudtrail start-logging`) to a dedicated bucket the app's role can't write to or delete from. Event history alone is 90 days, one Region at a time |
| **Who opened private files** | S3 data events on the sensitive bucket, or server access logs. Both cost money; turn them on for the bucket with ID cards or medical files (Sensitive and Regulated levels) |
| **Alert on root sign-in** | An EventBridge rule in `us-east-1` (root console sign-ins are recorded there) matching `{"detail-type": ["AWS Console Sign In via CloudTrail"], "detail": {"userIdentity": {"type": ["Root"]}}}`, sent to an SNS topic someone reads |
| **Alert on IAM changes** | The same kind of rule, also in `us-east-1` (IAM is a global service), with `"source": ["aws.iam"]` and event names such as `CreateUser`, `CreateAccessKey`, `CreateLoginProfile`, `AttachUserPolicy`, `PutUserPolicy`, `UpdateAssumeRolePolicy` (needs the trail above). Check the current EventBridge docs for the pattern |
| **Threat findings (optional)** | GuardDuty: regional, 30-day free trial per Region, then paid (check the pricing page). Flags instance credentials used from outside AWS, crypto mining and known-bad IPs |
| **Public or cross-account access** | IAM Access Analyzer external access analyzer in each Region in use (free) |

A sudden bill is often the first sign of a leaked key: AWS Budgets alerts are set up by `devops-engineer`, and a spike goes straight to §3.

## 8. Read-only checks for an audit

Run only with the user's OK, with their credentials, against their own account. None of these print a secret.

```bash
aws sts get-caller-identity                                    # which account and identity
aws iam get-account-summary --query "SummaryMap.[AccountMFAEnabled,AccountAccessKeysPresent]"   # root MFA = 1, root keys = 0
aws iam generate-credential-report >/dev/null; aws iam get-credential-report --query Content --output text | base64 -d   # per user: MFA, key age, last use
aws s3control get-public-access-block --account-id 111122223333
aws s3api get-public-access-block --bucket myapp-uploads
aws s3api get-bucket-policy-status --bucket myapp-uploads      # IsPublic
aws s3api get-bucket-ownership-controls --bucket myapp-uploads
aws ec2 describe-instances --query "Reservations[].Instances[].[InstanceId,MetadataOptions.HttpTokens,MetadataOptions.HttpPutResponseHopLimit,IamInstanceProfile.Arn]"
aws cloudtrail describe-trails --query "trailList[].[Name,IsMultiRegionTrail,S3BucketName]"
aws accessanalyzer list-analyzers
```

`describe-instances`, the security-group check in §6 and `list-analyzers` are per Region; repeat them for each Region the app uses. Reading the results:
- An error from `get-public-access-block` saying no configuration exists means **the setting is not configured**, not that the check passed.
- If `get-credential-report` says the report isn't ready yet, wait a few seconds and run it again.
- Access denied on a command means the identity can't read that setting; say it was not checked, don't guess.
