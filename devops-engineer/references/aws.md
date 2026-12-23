# AWS operations: the account, EC2, VPC, EBS, load balancers, CloudWatch, cost and S3

Read this when the project **already runs on AWS**, has AWS credits, or needs a service only AWS offers, and the question is how to run it there (often after an AWS course). It is not a reason to move a small app to AWS: the rest of the skill still says "managed platform or one VPS first" (hosting.md section 3).

| Situation | What you do |
|---|---|
| The app runs on AWS today (EC2, Lightsail, Beanstalk, ECS, S3) | Keep it. Review and fix it in place with the sections below; don't replatform as the fix |
| Starting on AWS (credits, a client's account, a required region) | Section 2 picks the smallest service that fits; then sections 1, 3 and 8 on day one |
| A small app with no AWS reason | Not this file: hosting.md |

**Who owns what:** this file owns running, scaling, backups, monitoring and cost on AWS. **Access belongs to `security-engineer`:** IAM policies and keys, MFA details, S3 Block Public Access, bucket policies and presigned URLs, IMDS and SSRF, CloudTrail and GuardDuty as detection. Here those get one line and a pointer, not a second copy.

**AWS changes often.** The main defaults and limits below were checked against AWS docs in December 2026, but AWS changes them; prices are never fixed here. Say "check the AWS pricing page for your region" for every cost, and check the current docs before relying on a default.

In Review mode, run only the read-only commands in section 0, report each finding with `file:line` (or the command that showed it), and change nothing until the user picks a fix. Anything that creates, changes or deletes a resource (`run-instances`, `modify-*`, `put-*`, `create-*`, `delete-*`, `start-instance-refresh`) needs the user's yes first and is a paid action when it creates something.

---

## 0. Read-only checks (Review mode)

The user runs these (or you do, with their profile, after they agree); none of them changes anything. Never print user data or secret values back into the chat: look for the pattern, report "a secret is in user data", not the value.

```bash
aws sts get-caller-identity                       # which account and identity; a root ARN (…:root) means root keys exist: stop and tell the owner
aws ec2 describe-instances --query 'Reservations[].Instances[].{id:InstanceId,type:InstanceType,state:State.Name,imds:MetadataOptions.HttpTokens,hops:MetadataOptions.HttpPutResponseHopLimit,role:IamInstanceProfile.Arn,ip:PublicIpAddress,az:Placement.AvailabilityZone}' --output table
aws ec2 describe-security-groups --query "SecurityGroups[].{id:GroupId,name:GroupName,open:IpPermissions[?IpRanges[?CidrIp=='0.0.0.0/0'] || Ipv6Ranges[?CidrIpv6=='::/0']].[IpProtocol,FromPort,ToPort]}"   # only rules open to the whole internet
aws ec2 describe-instance-attribute --instance-id i-0123456789abcdef0 --attribute disableApiTermination
aws ec2 describe-volumes --filters Name=status,Values=available --query 'Volumes[].[VolumeId,Size,VolumeType,CreateTime]'   # unattached, still billed
aws ec2 describe-volumes --query 'Volumes[].[VolumeId,VolumeType,Encrypted]' --output table
aws ec2 describe-addresses --query 'Addresses[].[PublicIp,AssociationId,InstanceId]'   # no AssociationId = idle Elastic IP, still billed
aws ec2 get-ebs-encryption-by-default
aws ec2 get-instance-metadata-defaults
aws autoscaling describe-auto-scaling-groups --query 'AutoScalingGroups[].{name:AutoScalingGroupName,hc:HealthCheckType,grace:HealthCheckGracePeriod,azs:AvailabilityZones,lt:LaunchTemplate.LaunchTemplateName,lc:LaunchConfigurationName}'
aws cloudwatch describe-alarms --query 'MetricAlarms[].[AlarmName,MetricName,StateValue,join(`,`,AlarmActions)]' --output table
aws logs describe-log-groups --query 'logGroups[?retentionInDays==null].logGroupName'   # never-expire groups
aws dlm get-lifecycle-policies ; aws backup list-backup-plans
aws cloudtrail describe-trails ; aws budgets describe-budgets --account-id 111122223333
aws s3api get-bucket-versioning --bucket myapp-uploads
aws s3api get-bucket-lifecycle-configuration --bucket myapp-uploads
aws s3api get-public-access-block --bucket myapp-uploads          # findings here go to security-engineer
aws s3api get-object-lock-configuration --bucket myapp-backups
```

Files to read in the repo: `user-data*.sh` / cloud-init, security group JSON or `*.tf` with `aws_security_group`, launch templates, `appspec.yml` and its hook scripts, `.ebextensions/` and `.platform/`, deploy scripts calling `aws`, lifecycle/CORS/policy JSON, CloudFormation/CDK/SAM templates, Terraform `provider "aws"` blocks.

---

## 1. The account on day one

Before the first instance. Most of these are the owner's clicks in the console; give them as numbered steps (owner-accounts.md has the general checklist).

| Do | Why |
|---|---|
| **Root user: MFA on, no access keys, not used day to day.** Delete any root access key | Root can do anything, including closing the account; a leaked root key cannot be limited |
| **People sign in as themselves:** IAM Identity Center (several accounts or several people) or, for one small account, an IAM user per person with MFA. No shared logins | Who did what stays traceable; one person leaving doesn't mean rotating everyone's password. Which policies each gets: `security-engineer` |
| **Billing alerts:** an AWS Budgets budget with email alerts at, say, 50/80/100% of the expected month, plus Cost Anomaly Detection. Accounts opened since 15 July 2025 may be on the free plan with credits: note when the plan or credits end | A budget alerts; it does not stop spending. A forgotten NAT gateway or a loop of uploads shows up in days, not at month end |
| **CloudTrail:** Event history keeps 90 days of management events by default, per Region; create **one multi-region trail** to an S3 bucket the app can't write to (versioned, lifecycle for retention). Data events (every S3 object read/write) cost extra: turn them on only for a reason | After an incident, "who stopped the instance / opened port 22 / deleted the bucket" needs this. Detection rules on top: `security-engineer` |
| **Alternate contacts** (billing, operations, security) set to a monitored address; account email owned by the business | AWS sends abuse, health and billing notices there |
| **Region chosen on purpose** (section 11) and EBS encryption by default turned on in that region (`aws ec2 enable-ebs-encryption-by-default`, per region) | Every new volume and snapshot is then encrypted without anyone remembering |
| **Tags from the first resource:** `Project`, `Environment`, `Owner`; then activate them as cost allocation tags in the Billing console (keys can take up to a day to appear, and another to activate) | Cost Explorer can split the bill by project only for activated tags |

**Verify:** `aws sts get-caller-identity` from a person's profile shows an IAM user or an Identity Center role, never `:root`; the IAM console shows root MFA on and no root keys; a test budget alert email arrives; `aws cloudtrail get-trail-status --name <trail>` shows `IsLogging: true`.

---

## 2. Which AWS service, by Ops level

| Service | Fits | You run | Watch |
|---|---|---|---|
| **Lightsail** | Starter: one small server or a WordPress/Node app, predictable monthly bundle | The OS (like any VPS: recipes.md) | Fewer knobs than EC2; it is a VPS with AWS billing, so the VPS rules in SKILL.md area 5 apply |
| **One EC2 instance** (+ RDS) | Starter/Production when the team wants AWS but one server is enough | OS, patches, the app process, backups | Sections 3–8; a single instance is a single point of failure (auto-recovery helps with host failure only) |
| **Elastic Beanstalk** | Production for a classic web app that wants ALB + Auto Scaling without building them | The app bundle and `.ebextensions` / `.platform` hooks | Platform versions retire; deploy policy (immutable or rolling with extra batch) instead of all-at-once (push-to-deploy.md) |
| **ECS on Fargate** (ECS Express Mode for the simple path) | Production/Scale for containers; Express Mode takes an image and creates the ALB, scaling and URL | Images and task definitions; no servers | The ALB and any NAT gateway are hourly costs before traffic; Express Mode itself has no extra charge |
| **App Runner** | Existing users only | — | **Closed to new customers**; AWS points new ones to ECS Express Mode. Don't propose it for a new project |
| **EKS** | Scale, with a team that already runs Kubernetes | The cluster add-ons and upgrades | existing-stacks.md section 4; never for a small app |

Database: **RDS (or Aurora) instead of a database on the EC2 instance** whenever the budget allows: automated backups with point-in-time recovery, patching and Multi-AZ are then settings, not projects. A stopped RDS instance starts again by itself after 7 days, so "stop it to save money" is not a long-term plan.

---

## 3. Launching an EC2 instance done right

| Setting | Do | Common mistake |
|---|---|---|
| **AMI** | A current official image (Amazon Linux 2023 or Ubuntu LTS from Canonical); note the AMI ID in the launch template | A random community AMI; an image years old that patches for an hour at boot |
| **Instance type** | `t4g` (Graviton, Arm) if every dependency has Arm builds, else `t3`/`t3a`; size from a measurement, not a guess | `t3`/`t3a`/`t4g` launch in **unlimited** credit mode by default: a CPU stuck above baseline is not throttled but billed as surplus credits. Watch `CPUSurplusCreditBalance`, or switch to standard mode and accept throttling |
| **Root volume** | `gp3`, encrypted, sized with room for logs and Docker images (area 5 disk alert still applies) | `gp2` by habit (gp3 is cheaper per GiB with a 3,000 IOPS / 125 MiB/s baseline at any size); 8 GiB root that fills with images |
| **Security groups** | 80/443 from the internet only on the ALB (or the instance if there's no ALB); the app port from the **ALB's security group**; the DB port from the **app's security group**; no 22 (next row) | `22` or `5432`/`3306`/`6379` from `0.0.0.0/0`. A database port never has a CIDR source, only the app's security group |
| **Admin access** | **SSM Session Manager:** SSM Agent (preinstalled on Amazon Linux and recent Ubuntu AMIs), an instance role with `AmazonSSMManagedInstanceCore`, outbound 443 to the SSM endpoints (NAT, or interface endpoints `ssm`, `ssmmessages`, `ec2messages` in a private subnet). No inbound port. EC2 Instance Connect is the other option (still port 22, but from AWS's range or an Instance Connect Endpoint, with short-lived keys) | Open 22 "temporarily" forever; a shared `.pem` key mailed around. **Prove a Session Manager session works before you close 22** (the skill's lockout rule), and **move the deploy path first** if CI deploys over SSH (the GitHub Actions → SSH flow in push-to-deploy.md, or a script like `ssh ... git pull`): `aws ssm send-command --document-name AWS-RunShellScript` from CI through an OIDC role, SSH tunnelled over Session Manager, or CodeDeploy. An admin `/32` rule also blocks GitHub-hosted runners |
| **IMDSv2 required** | `--metadata-options "HttpEndpoint=enabled,HttpTokens=required,HttpPutResponseHopLimit=2"` (hop limit 2 only when containers on the host call IMDS; else 1); or set it as the account default per region (`modify-instance-metadata-defaults`). Scripts use the token form below | IMDSv1 left on, which makes an SSRF bug a credential leak (`security-engineer` owns the SSRF side); `curl 169.254.169.254/...` without a token fails once v2 is required (and a script may store the error text as the value) |
| **Instance role** | An instance profile with only what the app needs (read one secret, write one bucket prefix); the SDK picks the credentials up by itself | `aws configure` on the server, `AWS_ACCESS_KEY_ID` in `.env` or user data. Policy contents: `security-engineer` |
| **Termination protection** | On for production instances that aren't in an Auto Scaling group (`--disable-api-termination`), and set shutdown behavior to **stop** | It doesn't stop an Auto Scaling group from terminating, and with shutdown behavior "terminate" a `shutdown` from inside the OS still terminates |
| **User data** | Install and configure only; **no secrets**: anyone with `ec2:DescribeInstanceAttribute` and any process on the box (via IMDS) can read it, and the script stays on disk under `/var/lib/cloud/instances/<id>/`. Fetch secrets at runtime from SSM Parameter Store / Secrets Manager with the instance role | Passwords and API keys in user data; expecting it to run again (it runs **once, as root, at first boot** by default); not knowing the log: `/var/log/cloud-init-output.log` |
| **Tags** | `Name`, `Project`, `Environment`, `Owner` on the instance **and** its volumes (launch template `TagSpecifications`) | Untagged volumes nobody dares delete |

IMDSv2 from a script (the PUT gets a token, the GET sends it):

```bash
TOKEN=$(curl -sf -X PUT "http://169.254.169.254/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 21600")
curl -sf -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/instance-id
```

A secret in user data that already went out: **rotate it** in its provider first (anyone who could describe the instance had it), then move the new value to Parameter Store / Secrets Manager, clear the user data (stop the instance, `modify-instance-attribute --user-data Value=`), and delete the copy under `/var/lib/cloud/instances/`. Removing it from the file alone is not enough.

**Verify:** `describe-instances` shows `HttpTokens: required` and an instance profile; a Session Manager session opens with no inbound 22 rule; the section 0 security group query lists only 80/443, and only on the public entry point; user data contains no secret; `/var/log/cloud-init-output.log` ends without errors.

---

## 4. VPC basics

- **The default VPC is fine to start** (public subnets in every AZ). A custom VPC is worth it once there's a database or private service: public subnets for the ALB (and NAT if any), private subnets for app servers and the database.
- **Database in a private subnet, not publicly accessible**, reached only from the app's security group; prefer RDS over a DB on EC2 (section 2).
- **NAT gateway** costs per hour (per AZ) plus per GB processed, even when idle: often the biggest line on a small bill. Alternatives, in order: **gateway VPC endpoints for S3 and DynamoDB** (no charge; S3 traffic stops going through NAT), interface endpoints only for the few services needed, app servers in a public subnet with a strict security group and no inbound from the internet except via the ALB (fine at Starter), IPv6 with an egress-only internet gateway. One NAT per AZ is the resilient setup; one shared NAT is the cheap one (an AZ failure cuts egress): say which you chose.
- **Network ACLs:** the **default** NACL allows all traffic in and out; a new **custom** NACL has only the final deny rule, so it blocks everything until you add rules, and NACLs are stateless, so return traffic needs the ephemeral port range (1024–65535) allowed. Most apps need only security groups; leave NACLs at default unless there's a reason, and never "debug" by adding NACLs.

---

## 5. EBS volumes, snapshots and AMIs

- **gp3 over gp2:** gp3 is cheaper per GiB and gives 3,000 IOPS and 125 MiB/s at any size; a live `modify-volume --volume-type gp3` converts without downtime (the user's yes first).
- **Growing a volume:** snapshot first; `modify-volume --size`; then grow the partition and the filesystem on the instance. Check the filesystem with `df -hT` and the device with `lsblk`:

  ```bash
  sudo growpart /dev/nvme0n1 1          # partition number from lsblk
  sudo xfs_growfs -d /                  # XFS: Amazon Linux default; takes the mount point
  sudo resize2fs /dev/nvme0n1p1         # ext4: Ubuntu default; takes the device
  ```

  Volumes only grow, never shrink. Since January 2026 a volume allows up to **four modifications in a rolling 24 hours**, each after the previous one finishes (the old "wait 6 hours" rule is gone; check the current docs). Plan the size and performance in one change.
- **Snapshots on a schedule with retention:** Amazon Data Lifecycle Manager (by tag, e.g. daily, keep 7) or **AWS Backup** (a plan with retention, cross-region or cross-account copy for Production). Snapshots are incremental but still billed; deregistering an AMI keeps its snapshots unless you pass `--delete-associated-snapshots` (available since 2025), so old AMIs leave paid snapshots behind.
- **Consistency:** `create-image` reboots the instance by default so the filesystem is consistent; `--no-reboot` gives a crash-consistent image (like pulling the power). For a database on the instance, flush/stop it or rely on the DB's own dump (operations.md) rather than the snapshot alone.
- **Restore drill** (operations.md section 4): create a volume from last night's snapshot in the same AZ, attach it to a scratch instance, mount it read-only, check files and the DB dump open; or launch from the AMI and hit `/health`. Write the date in the Ops profile.
- **DeleteOnTermination:** the root volume defaults to **true** (terminating the instance deletes it); volumes attached later default to false. Keep data on a separate volume or, better, in RDS/S3, and check the attribute after launch (`describe-instances … BlockDeviceMappings`).
- **"Stopped means free" is wrong:** a stopped instance still pays for its EBS volumes, snapshots and Elastic IPs.

---

## 6. Elastic IPs and public IPv4 charges

- Since **1 February 2024** every public IPv4 address is billed per hour, **attached or idle**, including an Elastic IP on a running instance (the free tier has covered some in-use hours for eligible accounts: check). Find them with `describe-addresses` and the VPC console's Public IP insights.
- Behind an ALB the instances need **no** public IP. Without an ALB, one Elastic IP for the instance the DNS points at (an auto-assigned public IP changes on every stop/start); release idle Elastic IPs (the user's yes; a released address can't always be recovered, so update DNS first).
- A deleted instance or released IP whose DNS record still points at it is a takeover risk (recipes.md section 9).

---

## 7. ALB + Auto Scaling group + launch template

Only when one instance isn't enough or minutes of downtime matter, and only after the app is **stateless**: sessions in Redis/DB, uploads in S3, cron and queue workers running once (SKILL.md area 7).

| Do | Detail |
|---|---|
| **Launch template, not launch configuration** | Launch configurations are being phased out (no new instance types since 2023; new accounts since October 2024 can't create them). Migrate with the console's copy-to-launch-template |
| **At least 2 AZs** | Subnets in two or more AZs for the ALB and the group; minimum capacity 2 for Production |
| **A real but shallow health check path** | Target group health check on a route that proves this instance's app process answers (e.g. `/healthz`: no database call), not `/` (a static page or CDN can answer while the app is broken). **Not the DB-checking `/health`:** a short database outage would mark every instance unhealthy and the group would replace healthy servers. The DB-checking `/health` belongs to the external uptime check and alarms. Thresholds and interval set on purpose |
| **ELB health checks on the group** | The group's default health check is **EC2 status only**: an instance whose app is dead stays in service. Turn on ELB health checks (`update-auto-scaling-group --health-check-type ELB --health-check-grace-period 300`, the grace long enough for the app to boot) |
| **Deregistration delay** | Default 300 s; set it to slightly more than the longest normal request (often 30–60 s) so deploys and scale-in drain without dragging |
| **Deploys = new launch template version + instance refresh** | `start-instance-refresh` with a minimum healthy percentage (e.g. 90) and warmup; never SSH into group instances to update them. The image or user data pulls a tagged release, never `latest` |
| **Scaling** | Target tracking (e.g. average CPU or requests per target), with a maximum that fits the budget alert |
| **No Elastic IPs or local data on group instances** | They are replaced at any time; EBS volumes of terminated instances are deleted or orphaned |

**Verify:** stop the app process on one instance: the target turns unhealthy and the group replaces the instance; a request loop during an instance refresh shows no failed requests; `describe-auto-scaling-groups` shows `HealthCheckType: ELB` and two or more AZs.

---

## 8. CloudWatch: alarms that reach someone

- **An SNS topic with a confirmed subscriber** (email or SMS someone reads) on every alarm; an unconfirmed subscription delivers nothing.
- **Host failure:** simplified automatic recovery is on by default for supported instance types. For SNS notice and faster recovery, add a CloudWatch alarm on `StatusCheckFailed_System` with the **recover** action (the recover action works only with the system check), and a separate alarm on `StatusCheckFailed_Instance` with the **reboot** action, with different evaluation periods (AWS suggests 2 for recover, 3 for reboot) so they don't race. Instances in an Auto Scaling group: let the group replace them instead.

  ```bash
  # user's yes first: creates an alarm (small monthly cost)
  aws cloudwatch put-metric-alarm --alarm-name myapp-web-recover \
    --namespace AWS/EC2 --metric-name StatusCheckFailed_System \
    --dimensions Name=InstanceId,Value=i-0123456789abcdef0 \
    --statistic Maximum --period 60 --evaluation-periods 2 --threshold 1 \
    --comparison-operator GreaterThanOrEqualToThreshold \
    --alarm-actions arn:aws:automate:eu-central-1:ec2:recover arn:aws:sns:eu-central-1:111122223333:myapp-alerts
  ```

- **CPU alone is not monitoring.** EC2 reports CPU, network and status checks, **not memory or disk**: install the CloudWatch agent (instance role with `CloudWatchAgentServerPolicy`) for `mem_used_percent` and `disk_used_percent`, alarm on disk past 80% and 90% (SKILL.md area 5).
- **ALB symptoms:** alarms on `HTTPCode_Target_5XX_Count`, `TargetResponseTime` (p95) and `UnHealthyHostCount`, which users feel, beat CPU on the pager (operations.md).
- **Log retention:** new log groups **never expire** by default; set retention (14–30 days for app logs, matching `privacy-legal`) with `aws logs put-retention-policy --log-group-name /myapp/app --retention-in-days 30`. Log ingestion is billed per GB: no debug logging in production.
- An external uptime check still matters: CloudWatch is inside AWS and won't tell you DNS or the certificate broke.

---

## 9. Cost

| Lever | Use |
|---|---|
| **Budgets + Cost Anomaly Detection + Cost Explorer by tag** | Day one (section 1); review the top 5 lines monthly |
| **Savings Plans** (Compute: EC2, Fargate, Lambda; EC2 Instance: one family in one region) or **Reserved Instances** (RDS) | Only for the steady baseline that has run for a few months; 1 or 3 years |
| **Spot** | CI runners, batch and workers that can stop with a 2-minute notice; never the only web server or a database |
| **Graviton (`t4g`, `m7g`…)** | Usually cheaper for the same work when dependencies support Arm |
| **NAT and data transfer** | Gateway endpoints for S3, CloudFront in front of S3/ALB for public content, app and DB in the same region; data transfer out (and between AZs) is billed per GB |
| **Idle resources** | Unattached volumes, old snapshots and AMIs, idle Elastic IPs, an idle ALB or NAT, forgotten test stacks: a monthly sweep with the section 0 queries |
| **Stop dev/staging at night** | Instance Scheduler or a scheduled action; remember volumes and IPs still bill, and RDS restarts after 7 days |

Give each option a rough monthly cost now and at 10× and tell the owner to check the AWS pricing calculator; never quote AWS prices as fixed.

---

## 10. S3 operations

Access (Block Public Access on at account and bucket level, bucket policies, `aws:SecureTransport`, presigned URLs, SSE-KMS key policies) is `security-engineer`'s; new buckets already come with Block Public Access on and ACLs disabled (Object Ownership "bucket owner enforced"), so "set ACLs for security" advice is outdated. This section is about keeping data, cost and delivery right.

**Versioning and lifecycle.** Versioning protects against overwrite and delete, but **without a noncurrent-version rule every old version is kept and billed forever**. Every versioned bucket gets, in one lifecycle configuration:

```json
{
  "Rules": [
    {
      "ID": "old-versions-and-stuck-uploads",
      "Status": "Enabled",
      "Filter": { "Prefix": "" },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 30 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    },
    {
      "ID": "clean-delete-markers",
      "Status": "Enabled",
      "Filter": { "Prefix": "" },
      "Expiration": { "ExpiredObjectDeleteMarker": true }
    }
  ]
}
```

- Don't add `NewerNoncurrentVersions` unless you mean it: it keeps that many old versions **forever**, so a deleted file's data never goes away and its delete marker never expires.
- `put-bucket-lifecycle-configuration` **replaces the whole configuration**: `get-bucket-lifecycle-configuration` first and merge, or you delete the existing rules.
- Incomplete multipart uploads are invisible in listings but billed; the abort rule cleans them.
- Days are confirmed with the owner (`privacy-legal` when files hold personal data); a `tmp/` prefix rule for abandoned uploads is in operations.md section 10.
- Objects under 128 KB don't transition to other classes by default; a rule that moves tiny files saves nothing.
- **Never transition files the app serves** (product images, avatars, invoices users download) to `GLACIER` or `DEEP_ARCHIVE`: they stop opening until someone restores them, which takes minutes to hours. Served files stay in Standard, Intelligent-Tiering or Glacier Instant Retrieval; Flexible Retrieval and Deep Archive are for backups and archives only.

**Storage classes** (IA and Glacier classes add retrieval fees and higher request prices; check the pricing page):

| Class (API name) | Minimum duration | Minimum billed size | Retrieval | Use |
|---|---|---|---|---|
| Standard (`STANDARD`) | none | none | instant, no fee | Default, app files |
| Intelligent-Tiering (`INTELLIGENT_TIERING`) | none | none (objects < 128 KB are never moved) | instant, no retrieval fee; a monitoring fee per object | Unknown access patterns, mostly large files |
| Standard-IA (`STANDARD_IA`) | 30 days | 128 KB | instant, per-GB fee | Backups read rarely |
| One Zone-IA (`ONEZONE_IA`) | 30 days | 128 KB | instant, per-GB fee | Only data you can recreate: **lost if that AZ is lost** |
| Glacier Instant Retrieval (`GLACIER_IR`) | 90 days | 128 KB | milliseconds, per-GB fee | Archives read a few times a year |
| Glacier Flexible Retrieval (`GLACIER`, formerly "S3 Glacier") | 90 days | (40 KB metadata per object) | minutes to hours after a restore request | Old backups |
| Glacier Deep Archive (`DEEP_ARCHIVE`) | 180 days | (40 KB metadata per object) | hours after a restore request | Compliance archives |

Deleting or moving an object before its minimum duration is billed as if it stayed. Notes that say "Glacier" alone, or "S3-IA", are describing the old names.

**Object Lock for backups.** Backups that a leaked key or ransomware must not delete go to a bucket with Object Lock (requires versioning; can be turned on for an existing bucket since November 2023, and can't be turned off after). Default retention in **governance** mode first (users with a special permission can still remove it, good for testing); **compliance** mode can't be shortened or removed by anyone, root included, until it expires, so set its days carefully. Existing objects are not locked by turning it on. The backup writer's key can put objects but not change retention (`security-engineer` for the policy).

**Static sites and public files: CloudFront + Origin Access Control.** The S3 website endpoint is HTTP-only and needs a public bucket. Instead: a private bucket, a CloudFront distribution whose origin is the bucket's **REST endpoint** (`myapp-site.s3.eu-central-1.amazonaws.com`, not the `s3-website` endpoint, which can't use OAC), OAC on the origin, and a bucket policy allowing only that distribution (`security-engineer` checks it). The ACM certificate for the custom domain must be in **us-east-1**. The default root object serves `/index.html` only at the root, not in subfolders (a CloudFront Function rewrites `/docs/` → `/docs/index.html`; an SPA maps 403/404 to `/index.html`). Deploys upload hashed assets and invalidate only `index.html`. CloudFront in front also cuts S3 egress and request load for public downloads.

**Creating buckets from the CLI.** Outside us-east-1 the region must be given twice:

```bash
aws s3api create-bucket --bucket myapp-uploads-111122223333 --region eu-central-1 \
  --create-bucket-configuration LocationConstraint=eu-central-1
```

Without `--create-bucket-configuration` the call fails (or creates the bucket in us-east-1 when no region is set). Turn on versioning and the lifecycle above in the same script.

**CORS** only when the browser talks to S3 directly (presigned uploads): `AllowedOrigins` lists the exact app origins (`https://app.example.com`), `AllowedMethods` only what's used (`PUT`, `GET`), `ExposeHeaders: ["ETag"]` for multipart uploads. CORS is not access control; the presigned URL is.

**Verify:** `get-bucket-versioning` → `Enabled` and `get-bucket-lifecycle-configuration` shows a `NoncurrentVersionExpiration` and `AbortIncompleteMultipartUpload` rule on every versioned bucket; backups bucket shows `ObjectLockEnabled`; the site loads over HTTPS from CloudFront while the bucket URL returns 403.

---

## 11. Region

- Closest to the users with every service you need, measured (latency from the users' networks), not guessed. Not every service or instance type exists in every region; check before committing.
- **Check the region's current health first.** In 2026 AWS's Middle East regions (UAE `me-central-1`, Bahrain `me-south-1`) had a long disruption after physical damage to data centers, AWS advised customers to move workloads to other regions, and data held only in the damaged locations was reported lost. Before choosing a Gulf region, read the AWS Health Dashboard; for Egypt and Gulf users a European region (e.g. `eu-central-1` Frankfurt) is the usual alternative, and the measured latency decides.
- **Whatever the region, keep backups in a second region** (AWS Backup cross-region copy, S3 replication, or the off-AWS copy from operations.md): a region-wide loss is rare but real, and a backup in the same region doesn't survive it.
- Data that must stay in a country: `privacy-legal` decides, then the region follows.
- App, database and bucket in the **same region** (and the app's AZs) to avoid latency and cross-AZ/region transfer charges. CloudFront certificates live in us-east-1 regardless.

---

## 12. Review report rows

| Finding | Severity | Smallest fix |
|---|---|---|
| Secret (DB password, API key) in user data or a launch template | Critical | Rotate it now; fetch from Parameter Store / Secrets Manager via the instance role; clear user data and the on-disk copy |
| Long-lived access keys on a server or in a deploy script (`AWS_ACCESS_KEY_ID`, `aws configure`) | Critical | Instance role on EC2; GitHub Actions OIDC to a role for CI (push-to-deploy.md); deactivate then delete the old keys after the switch (`security-engineer`) |
| Database/Redis port open to `0.0.0.0/0` | Critical | Source = the app's security group; DB in a private subnet / RDS not publicly accessible |
| SSH 22 open to `0.0.0.0/0` | High | Session Manager (prove a session works), move CI deploys off SSH (SSM Run Command via OIDC, or CodeDeploy), then remove the rule; else the admin IP `/32` only (blocks GitHub-hosted runners) |
| Root access keys exist, or root has no MFA | Critical | Owner deletes the keys and turns on MFA |
| No backups of the instance/DB, or never restored | Critical | DLM/AWS Backup or RDS backups with retention, plus a restore drill |
| Versioned bucket with no noncurrent expiration / multipart abort | Medium | The lifecycle rules in section 10 (merged with existing ones) |
| Files the app serves transition to `GLACIER`/`DEEP_ARCHIVE` | High | Remove that transition (and restore what already moved); Intelligent-Tiering or Glacier Instant Retrieval for rarely viewed served files |
| Production in one region with backups only in that region | Medium | Cross-region or off-AWS backup copy; check the region's health (section 11) |
| IMDSv1 allowed (`HttpTokens: optional`) | High | Require v2 after checking scripts and SDKs use tokens (`security-engineer` for SSRF) |
| ASG on EC2 health checks only / health check on `/` or on a DB-checking route / one AZ | High | ELB health checks with a grace period on a shallow app route, two AZs |
| No alarms, or alarms with no confirmed SNS subscriber; CPU-only monitoring | High | Recover/reboot alarms, agent for disk and memory, ALB 5xx/latency, a subscriber who reads |
| No budget alert; NAT gateway or idle ALB/Elastic IPs/volumes nobody uses | Medium | Budget + anomaly detection; remove idle resources after the owner agrees |
| Log groups set to never expire | Low | Retention 14–30 days |
| No CloudTrail trail (only the 90-day history) | Medium | One multi-region trail to a locked bucket |
| Termination protection off on a single production instance; root volume DeleteOnTermination with data on it | Medium | Turn it on; shutdown behavior stop; data off the root volume |
| Launch configuration instead of launch template | Low | Copy to a launch template |
