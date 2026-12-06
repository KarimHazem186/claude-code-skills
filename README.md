# Claude Code skills

Three personal Claude Code skills. Each folder is installed by copying it into `~/.claude/skills/`.

| Skill | What it does |
|---|---|
| [`speed-engineer`](speed-engineer/README.md) | Keeps apps fast under real users: indexes and N+1, pagination, images, caching, loading UX. Supports Postgres/Supabase, Prisma, Drizzle, MySQL, SQL Server, MongoDB. |
| [`system-designer`](system-designer/README.md) | Designs systems like a senior engineer: requirements and numbers first, simplest design that fits, trade-offs, scale path, ADRs. |
| [`security-engineer`](security-engineer/README.md) | Keeps apps from leaking users' data: access control/RLS, secrets, auth, input, webhooks. Triggers on security-sensitive work only. |

Install or update all three (PowerShell, from this folder):

```powershell
foreach ($n in "speed-engineer","system-designer","security-engineer") { Copy-Item -Recurse -Force ".\$n" "$HOME\.claude\skills\" }
```

Test results live in the `*-workspace/` folders, which are not committed.

## License

[MIT](LICENSE): free to use, copy, modify and share, including in commercial projects. Keep the copyright notice.
