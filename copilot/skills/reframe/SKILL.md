---
name: reframe
description: Name the technical pattern behind what the user describes and teach its vocabulary. Use for /reframe, "what's this called", "give me the vocabulary for this", or requests to name a technical pattern, even a single term. Explain the terms in the user's own context.
---

# Reframe

Adapted from [pstack reframe](https://github.com/cursor/plugins/blob/main/pstack/skills/reframe/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. Teach the user the expert words for what they are building. Start from their own files, code and description, not a summary.

If their description could name more than one problem, first list the two or three problems it could be, each with the one term that names it and the sign that would tell it apart from the others. Then teach the words for the most likely one and say why you picked it.

Lead with the most useful term. Define it in one sentence and point to what it names in the user's description. Cite a real project, paper or system that uses it that way. For a naming question, stop there unless a competing term changes the answer.

For a broader design request, rank terms by how much they change what gets built. Borrow from neighboring fields only when the analogy helps. Say where it breaks. Name any missing constraint and rewrite the description using the useful terms.

Open every link with `web_fetch` and confirm it uses the term that way. Cut any citation you can't confirm. No padding.
