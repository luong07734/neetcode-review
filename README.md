# NeetCode Review

A practice platform for the NeetCode 150 with an **AI tutor that gives hints, not answers**.
It runs Python in the browser, has a sortable problem list, animated visual explanations,
and spaced-repetition review.

## Run it

```sh
qodercli login   # one-time: sign in with your Qoder account (opens browser)
npm start        # → http://localhost:3000  (no dependencies to install)
```

By default the AI runs on **your Qoder account credits**: `server.js` spawns the
Qoder CLI headless (`qodercli -p`, no agent tools, tutor system prompt) for every
hint, review, and chat message. Requires the [Qoder CLI](https://docs.qoder.com/cli/overview)
signed in once via `qodercli login`. Override the binary with `QODER_CLI_PATH` or
pick a model with `AI_MODEL`.

Alternative: any OpenAI-compatible API (OpenRouter, OpenAI, Groq, ...):

```sh
AI_PROVIDER=openai AI_BASE_URL=... AI_API_KEY=... AI_MODEL=... npm start
```

The API key stays on the server, never in the browser. `server.js` exposes
`POST /api/tutor` (hint escalation + code review) and `POST /api/chat` (corner
chatbot). Opening `index.html` directly still works for everything except the AI
features.

To demo without any account, run the mock provider in a second terminal:

```sh
node tools/mock-ai.js   # port 3001
AI_PROVIDER=openai AI_BASE_URL=http://localhost:3001/v1 AI_API_KEY=test npm start
```

## The AI workflow: a tutor that won't hand you the solution

**Scenario:** a CS student preparing for internship interviews is stuck on a problem.
Watching the solution video teaches them nothing, so they want to get unstuck on their own.

1. Write code and hit **Run**. Tests run locally in Pyodide.
2. **A test fails or the code errors:** the app sends the problem, your code and the first
   failing test (input, expected output, your output or the traceback) to the LLM. It answers
   with a **nudge**: a guiding question or a small input to trace by hand.
3. **More help** steps up one level at a time:
   - **Level 2, where it breaks:** points at the line or logic that fails, and why.
   - **Level 3, the pattern:** names the technique (two pointers, sliding window, BFS, ...)
     and the invariant to keep.
   The tutor never writes the fixed code. The system prompt forbids it, and each request
   includes the hints already given so the next one goes one step further.
4. **All tests pass:** the tutor reviews the time and space complexity of *your* code and
   asks one "can you do better?" follow-up.
5. **💡 Hint** works before your first run too, as a nudge on how to start.
6. **✦ Chat corner** (bottom-right): ask free-form questions about concepts, patterns,
   and complexity. The chat knows which problem you're on and sees your current code,
   but still guides with hints instead of solutions for that problem.

## Features

- **150 problems** with full statements, examples, and starter code, sourced from the
  open-source [doocs/leetcode](https://github.com/doocs/leetcode) repo (CC-BY-SA 4.0).
- **Python editor + judge**: CodeMirror editor; code runs entirely in your browser via
  [Pyodide](https://pyodide.org) (WebAssembly CPython) inside a Web Worker, so infinite
  loops are killed after 20s without freezing the page. Every problem is auto-graded
  against its example test cases, including linked lists, trees, graphs, design
  problems (MinStack, LRU, Trie, ...), in-place mutation, and order-insensitive answers.
  Passing all tests marks the problem solved. Your code is saved per problem.
- **Execution visualizer on every problem** (the wow factor): hit **⏵ Visualize** to step through
  *your own code* line-by-line (Python Tutor style). The current line lights up in
  the editor while arrays, hash maps, sets, linked lists, trees, and objects are
  drawn live as they change — with change flashes, a call-stack panel, return
  values, play/pause/speed/scrub controls. Works on all 150 problems (including
  design and special-harness problems), runs the first example test, capped at
  1500 steps so infinite loops can't hang it. Never spoils the solution.
- **Problem list**: search, filter by topic/difficulty/solved status, sort by NeetCode
  order, difficulty, topic, or title.
- **Spaced repetition Review tab**: rate your recall (Again/Hard/Good/Easy, keys 1–4)
  on a Leitner ladder (1–120 days), 10 new cards/day, streak tracking. All progress
  persists in `localStorage`.
- **Polish**: gradient/glass dark theme, animated progress ring, confetti on your first
  solve of a problem, smooth view transitions and micro-interactions.

## Regenerating problem data

```sh
python3 tools/build_data.py   # fetches statements/tests from doocs/leetcode → problems-data.js
node tools/validate.js        # generates harness scripts in /tmp/harness-tests
# run each with python3; reference solutions should pass 150/150
```

## Credits

- Problem statements & examples: [doocs/leetcode](https://github.com/doocs/leetcode) (CC-BY-SA 4.0)
- Python runtime: [Pyodide](https://pyodide.org) · Editor: [CodeMirror](https://codemirror.net)