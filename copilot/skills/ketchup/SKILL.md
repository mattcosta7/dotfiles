---
name: ketchup
description: Catch up on this chat since the user's previous message and list pending decisions. Use for /ketchup, "catch me up on this chat" or "what did I miss here". Use recall for earlier sessions.
---

# Ketchup

Adapted from [pstack ketchup](https://github.com/cursor/plugins/blob/main/pstack/skills/ketchup/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. Reply in text only. No screenshots, videos, charts or diagrams.

Start at the last message the user wrote before this request. Notifications and agent reports don't reset that point. Include older decisions still waiting on the user. Stay in this chat, including its delegated work.

Check the current state of relevant PRs, runs and sessions with read-only tools. Distinguish observed results from agent reports. Say what's unknown if a check is unavailable. Don't start work or post anything.

1. Open with what needs the user's decision, or say nothing does. If nothing changed either, stop.
2. Summarize what changed for the user in a few sentences. Distinguish finished, running, failed and unverified work. Keep steps you can still take separate from user decisions.
3. For each pending decision, give the options, your recommendation, the evidence and the risk. Group related decisions without dropping individual items. Link the actual PR or issue when available. The user should be able to decide without opening the link.
