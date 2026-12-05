// In-browser Python execution via Pyodide (WebAssembly CPython) in a Web Worker.
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

const WORKER_SRC = `
importScripts("${PYODIDE_URL}pyodide.js");
let pyodide = null;
self.onmessage = async (e) => {
  const { type, id, script } = e.data;
  if (type === "init") {
    try {
      pyodide = await loadPyodide({ indexURL: "${PYODIDE_URL}" });
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({ type: "init-error", error: String(err) });
    }
    return;
  }
  if (type === "run") {
    let out = "";
    pyodide.setStdout({ batched: (s) => { out += s + "\\n"; } });
    pyodide.setStderr({ batched: (s) => { out += s + "\\n"; } });
    try {
      await pyodide.runPythonAsync(script);
      self.postMessage({ type: "result", id, out });
    } catch (err) {
      self.postMessage({ type: "run-error", id, error: String(err.message || err), out });
    }
  }
};
`;

const PRELUDE = `
import json, math, sys, io as _io, heapq, functools, itertools, bisect, random, traceback
from typing import *
from collections import *
from itertools import *
from functools import *
from heapq import *
from bisect import *
from math import *
from operator import *

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

class Node:
    def __init__(self, val=0, neighbors=None):
        self.val = val
        self.neighbors = neighbors if neighbors is not None else []

def _to_list(head):
    out = []
    while head:
        out.append(head.val)
        head = head.next
    return out

def _from_list(vals):
    dummy = ListNode()
    cur = dummy
    for v in vals:
        cur.next = ListNode(v)
        cur = cur.next
    return dummy.next

def _to_tree(vals):
    if not vals or vals[0] is None:
        return None
    root = TreeNode(vals[0])
    q = [root]
    i = 1
    while q and i < len(vals):
        n = q.pop(0)
        if i < len(vals):
            v = vals[i]; i += 1
            if v is not None:
                n.left = TreeNode(v); q.append(n.left)
        if i < len(vals):
            v = vals[i]; i += 1
            if v is not None:
                n.right = TreeNode(v); q.append(n.right)
    return root

def _from_tree(root):
    if not root:
        return []
    out, q = [], [root]
    while q:
        n = q.pop(0)
        if n:
            out.append(n.val); q.append(n.left); q.append(n.right)
        else:
            out.append(None)
    while out and out[-1] is None:
        out.pop()
    return out

def _canon(x):
    return json.dumps(x, sort_keys=True)

def _deep(x):
    if isinstance(x, list):
        return sorted((_deep(i) for i in x), key=_canon)
    return x

def _eq(a, b, mode):
    if mode == "float":
        try:
            return abs(float(a) - float(b)) < 1e-5
        except Exception:
            return a == b
    if mode == "unordered" and isinstance(a, list) and isinstance(b, list):
        return sorted(map(_canon, a)) == sorted(map(_canon, b))
    if mode == "sortInner" and isinstance(a, list) and isinstance(b, list):
        na = [sorted(x) if isinstance(x, list) else x for x in a]
        nb = [sorted(x) if isinstance(x, list) else x for x in b]
        return sorted(map(_canon, na)) == sorted(map(_canon, nb))
    if mode == "deepUnordered":
        return _canon(_deep(a)) == _canon(_deep(b))
    return a == b
`;

function convertArg(expr, kind) {
  if (kind === "listnode") return `_from_list(${expr})`;
  if (kind === "listnode[]") return `[_from_list(x) for x in ${expr}]`;
  if (kind === "tree") return `_to_tree(${expr})`;
  return expr;
}

function convertRet(expr, kind) {
  if (kind === "listnode") return `_to_list(${expr})`;
  if (kind === "tree") return `_from_tree(${expr})`;
  return expr;
}

function standardRunner(cfg, method) {
  const io = cfg.io || [];
  const args = io.length
    ? io.map((k, i) => convertArg(`_t["args"][${i}]`, k)).join(", ")
    : '*_t["args"]';
  let got;
  if (cfg.inplace !== undefined) {
    const argsExpr = io.length
      ? `[${io.map((k, i) => convertArg(`_t["args"][${i}]`, k)).join(", ")}]`
      : `list(_t["args"])`;
    const k = io[cfg.inplace];
    got = convertRet(`_args[${cfg.inplace}]`, k);
    return `
        _args = ${argsExpr}
        _sol = Solution()
        _sol.${method}(*_args)
        _got = ${got}`;
  }
  got = convertRet(`_sol.${method}(${args})`, cfg.ret);
  return `
        _sol = Solution()
        _got = ${got}`;
}

const SPECIAL_RUNNERS = {
  cycle: `
        _vals, _pos = _t["args"]
        _head = _from_list(_vals)
        if _pos >= 0:
            _tail = _head
            while _tail.next: _tail = _tail.next
            _entry = _head
            for _ in range(_pos): _entry = _entry.next
            _tail.next = _entry
        _got = Solution().hasCycle(_head)`,
  randomList: `
        _vals = _t["args"][0]
        _nodes = [Node(v) for v, _ in _vals]
        for _i, (_v, _r) in enumerate(_vals):
            _nodes[_i].random = _nodes[_r] if _r is not None else None
            _nodes[_i].next = _nodes[_i + 1] if _i + 1 < len(_nodes) else None
        _copy = Solution().copyRandomList(_nodes[0] if _nodes else None)
        _cn, _idx = [], {}
        _c = _copy
        while _c:
            _idx[_c] = len(_cn); _cn.append(_c); _c = _c.next
        _got = [[_c.val, _idx.get(_c.random)] for _c in _cn]
        if _copy is not None and _nodes and _copy is _nodes[0]:
            raise Exception("Must return a deep copy, not the original list")`,
  lca: `
        _root = _to_tree(_t["args"][0])
        _pv, _qv = _t["args"][1], _t["args"][2]
        def _find(n, v):
            if not n: return None
            if n.val == v: return n
            return _find(n.left, v) or _find(n.right, v)
        _p, _q = _find(_root, _pv), _find(_root, _qv)
        _got = Solution().lowestCommonAncestor(_root, _p, _q).val`,
  codec: `
        _vals = _t["args"][0]
        _c = Codec()
        _s = _c.serialize(_to_tree(_vals))
        _got = _from_tree(_c.deserialize(_s))`,
  stringCodec: `
        _strs = _t["args"][0]
        _c = Codec()
        _got = _c.decode(_c.encode(_strs))`,
  graph: `
        _adj = _t["args"][0]
        _nodes = [Node(i + 1) for i in range(len(_adj))]
        for _i, _ns in enumerate(_adj):
            _nodes[_i].neighbors = [_nodes[j - 1] for j in _ns]
        _clone = Solution().cloneGraph(_nodes[0] if _nodes else None)
        if _clone is None:
            _got = []
        else:
            if _nodes and _clone is _nodes[0]:
                raise Exception("Must return a deep copy, not the original graph")
            _seen, _q, _order = {}, [_clone], []
            while _q:
                _n = _q.pop(0)
                if _n.val in _seen: continue
                _seen[_n.val] = _n; _order.append(_n)
                _q.extend(_n.neighbors)
            _got = [sorted(x.val for x in _seen[i + 1].neighbors) for i in range(len(_seen))]`,
  topoOrder: `
        _n, _prereqs = _t["args"]
        _got = Solution().findOrder(_n, _prereqs)
        _expected = _t["expected"]
        if _expected == []:
            _ok = _got == []
        else:
            _ok = (isinstance(_got, list) and sorted(_got) == list(range(_n))
                   and all(_got.index(b) < _got.index(a) for a, b in _prereqs))
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
        sys.stdout = _old
        continue`,
  alienOrder: `
        _words = _t["args"][0]
        _got = Solution().alienOrder(_words)
        _chars = set("".join(_words))
        _ok = isinstance(_got, str) and set(_got) == _chars
        if _t["expected"] == "":
            _ok = _got == ""
        elif _ok:
            _pos = {c: i for i, c in enumerate(_got)}
            for _a, _b in zip(_words, _words[1:]):
                for _x, _y in zip(_a, _b):
                    if _x != _y:
                        if _pos[_x] > _pos[_y]: _ok = False
                        break
                else:
                    if len(_a) > len(_b): _ok = False
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
        sys.stdout = _old
        continue`,
  redundant: `
        _edges = _t["args"][0]
        _got = Solution().findRedundantConnection([e[:] for e in _edges])
        _n = len(_edges)
        _rest = [e for e in _edges if e != _got]
        _parent = list(range(_n + 1))
        def _find(x):
            while _parent[x] != x:
                _parent[x] = _parent[_parent[x]]; x = _parent[x]
            return x
        _ok = _got in _edges and len(_rest) == _n - 1
        if _ok:
            for _a, _b in _rest:
                _ra, _rb = _find(_a), _find(_b)
                if _ra == _rb: _ok = False
                _parent[_ra] = _rb
            _ok = _ok and len({_find(i) for i in range(1, _n + 1)}) == 1
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
        sys.stdout = _old
        continue`,
  palindrome: `
        _s = _t["args"][0]
        _got = Solution().longestPalindrome(_s)
        _ok = (isinstance(_got, str) and _got in _s and _got == _got[::-1]
               and len(_got) == len(_t["expected"]))
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
        sys.stdout = _old
        continue`,
};

function harnessBody(content) {
  const cfg = content.config || {};
  if (cfg.design) {
    return `
        _ops, _args = _t["design"]
        _cls = globals()["${cfg.design}"]
        _obj = _cls(*_args[0])
        _got = [None]
        for _op, _a in zip(_ops[1:], _args[1:]):
            _got.append(getattr(_obj, _op)(*_a))`;
  }
  if (cfg.special && SPECIAL_RUNNERS[cfg.special]) return SPECIAL_RUNNERS[cfg.special];
  return standardRunner(cfg, content.method);
}

function buildScript(content, userCode) {
  const cfg = content.config || {};
  const tests = content.tests.map((t) =>
    t.design ? { design: t.design, expected: t.expected } : { args: t.args, expected: t.expected });
  const testsJson = JSON.stringify(tests).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const body = harnessBody(content);
  const cmp = cfg.cmp || "exact";
  const nodeOverride = cfg.special === "randomList" ? `
class Node:
    def __init__(self, x=0, next=None, random=None):
        self.val = x
        self.next = next
        self.random = random
` : "";
  return `${PRELUDE}${nodeOverride}
# ---- user code ----
${userCode}
# ---- test harness ----
_results = []
_tests = json.loads('${testsJson}')
for _t in _tests:
    _buf = _io.StringIO()
    _old = sys.stdout
    sys.stdout = _buf
    try:
${body}
        _ok = _eq(_got, _t["expected"], "${cmp}")
        sys.stdout = _old
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
    except Exception:
        sys.stdout = _old
        _results.append({"ok": False, "error": traceback.format_exc(limit=4), "stdout": _buf.getvalue()})
print("__RESULTS__" + json.dumps(_results))
`;
}

// ---- execution tracing (for the visualizer) ----
const TRACER_SRC = `
_TRACE = []
_TRACE_CAP = 1500
_TRACE_TRUNC = [False]

def _ser(v, _depth=0, _seen=None):
    if _seen is None: _seen = set()
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if id(v) in _seen: return {"t": "cycle"}
    if _depth > 4: return {"t": "deep"}
    _seen = _seen | {id(v)}
    if isinstance(v, (list, tuple)):
        return {"t": "tuple" if isinstance(v, tuple) else "list",
                "v": [_ser(x, _depth + 1, _seen) for x in list(v)[:60]], "n": len(v)}
    if isinstance(v, dict):
        return {"t": "dict", "n": len(v),
                "v": [[_ser(k, _depth + 1, _seen), _ser(x, _depth + 1, _seen)] for k, x in list(v.items())[:40]]}
    if isinstance(v, (set, frozenset)):
        return {"t": "set", "n": len(v), "v": [_ser(x, _depth + 1, _seen) for x in list(v)[:40]]}
    if isinstance(v, TreeNode):
        def _tn(n, d):
            if n is None or d > 6: return None
            return {"val": _ser(n.val, _depth + 1, _seen), "left": _tn(n.left, d + 1), "right": _tn(n.right, d + 1)}
        return {"t": "tree", "v": _tn(v, 0)}
    if hasattr(v, "val") and hasattr(v, "next"):
        out, cur, guard = [], v, 0
        while cur is not None and guard < 60:
            entry = {"val": _ser(cur.val, _depth + 1, _seen)}
            if hasattr(cur, "random"):
                entry["random"] = cur.random.val if cur.random is not None else None
            out.append(entry); cur = cur.next; guard += 1
        return {"t": "listnode", "v": out, "cycle": cur is not None}
    if hasattr(v, "neighbors"):
        return {"t": "graphnode", "v": {"val": v.val,
                "neighbors": [getattr(n, "val", None) for n in (v.neighbors or [])][:20]}}
    if callable(v):
        return {"t": "func", "v": getattr(v, "__name__", "fn")}
    if hasattr(v, "__dict__"):
        return {"t": "obj", "cls": type(v).__name__,
                "v": {k: _ser(x, _depth + 1, _seen) for k, x in list(vars(v).items())[:12]}}
    return {"t": "other", "v": str(v)[:80]}

def _tracer(frame, event, arg):
    if frame.f_code.co_filename != "<user>":
        return None
    if event in ("line", "return"):
        if len(_TRACE) >= _TRACE_CAP:
            _TRACE_TRUNC[0] = True
            sys.settrace(None)
            return None
        stack, f = [], frame
        while f is not None and len(stack) < 10:
            if f.f_code.co_filename == "<user>":
                stack.append({"func": f.f_code.co_name, "line": f.f_lineno})
            f = f.f_back
        _TRACE.append({
            "line": frame.f_lineno, "event": event, "func": frame.f_code.co_name,
            "ret": _ser(arg) if event == "return" else None,
            "locals": {k: _ser(v) for k, v in frame.f_locals.items() if not k.startswith(("_", "."))},
            "stack": stack,
        })
    return _tracer
`;

function buildTraceScript(content, userCode) {
  const cfg = content.config || {};
  const tests = content.tests.map((t) =>
    t.design ? { design: t.design, expected: t.expected } : { args: t.args, expected: t.expected });
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const testsJson = esc(JSON.stringify(tests));
  const userJson = esc(JSON.stringify(userCode));
  const body = harnessBody(content);
  const cmp = cfg.cmp || "exact";
  const nodeOverride = cfg.special === "randomList" ? `
class Node:
    def __init__(self, x=0, next=None, random=None):
        self.val = x
        self.next = next
        self.random = random
` : "";
  return `${PRELUDE}${nodeOverride}${TRACER_SRC}
exec(compile(json.loads('${userJson}'), "<user>", "exec"))
_results = []
_tests = json.loads('${testsJson}')${cfg.design ? "" : "[:1]"}
for _t in _tests:
    _buf = _io.StringIO()
    _old = sys.stdout
    sys.stdout = _buf
    try:
        sys.settrace(_tracer)
${body}
        sys.settrace(None)
        _ok = _eq(_got, _t["expected"], "${cmp}")
        sys.stdout = _old
        _results.append({"ok": bool(_ok), "got": _got, "stdout": _buf.getvalue()})
    except Exception:
        sys.settrace(None)
        sys.stdout = _old
        _results.append({"ok": False, "error": traceback.format_exc(limit=4), "stdout": _buf.getvalue()})
print("__TRACE__" + json.dumps({"steps": _TRACE, "truncated": _TRACE_TRUNC[0], "results": _results}))
`;
}

let worker = null;
let workerReady = null;
let runSeq = 0;
const pending = new Map();

function ensureWorker(onProgress) {
  if (workerReady) return workerReady;
  workerReady = new Promise((resolve, reject) => {
    const blob = new Blob([WORKER_SRC], { type: "application/javascript" });
    worker = new Worker(URL.createObjectURL(blob));
    const timeout = setTimeout(() => reject(new Error("Python engine download timed out")), 120000);
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") {
        clearTimeout(timeout);
        onProgress && onProgress("ready");
        resolve();
      } else if (m.type === "init-error") {
        clearTimeout(timeout);
        workerReady = null;
        reject(new Error(m.error));
      } else if (m.type === "result" || m.type === "run-error") {
        const p = pending.get(m.id);
        if (p) {
          pending.delete(m.id);
          clearTimeout(p.timer);
          p.resolve(m);
        }
      }
    };
    worker.onerror = (err) => {
      clearTimeout(timeout);
      workerReady = null;
      reject(new Error(err.message || "Worker failed"));
    };
    onProgress && onProgress("loading");
    worker.postMessage({ type: "init" });
  });
  return workerReady;
}

function killWorker() {
  if (worker) worker.terminate();
  worker = null;
  workerReady = null;
  for (const p of pending.values()) {
    clearTimeout(p.timer);
    p.resolve({ type: "run-error", error: "Execution timed out (possible infinite loop). The Python engine was restarted.", out: "" });
  }
  pending.clear();
}

async function runPython(content, userCode, onProgress) {
  await ensureWorker(onProgress);
  const script = buildScript(content, userCode);
  const id = ++runSeq;
  const reply = await new Promise((resolve) => {
    const timer = setTimeout(killWorker, 20000);
    pending.set(id, { resolve, timer });
    worker.postMessage({ type: "run", id, script });
  });
  if (reply.type === "run-error") {
    return { error: reply.error, results: null };
  }
  const marker = reply.out.lastIndexOf("__RESULTS__");
  if (marker === -1) {
    return { error: "No results produced. Stdout:\n" + reply.out, results: null };
  }
  try {
    return { results: JSON.parse(reply.out.slice(marker + 11)), error: null };
  } catch {
    return { error: "Failed to parse results:\n" + reply.out, results: null };
  }
}

async function tracePython(content, userCode, onProgress) {
  await ensureWorker(onProgress);
  const script = buildTraceScript(content, userCode);
  const id = ++runSeq;
  const reply = await new Promise((resolve) => {
    const timer = setTimeout(killWorker, 45000);
    pending.set(id, { resolve, timer });
    worker.postMessage({ type: "run", id, script });
  });
  if (reply.type === "run-error") {
    return { error: reply.error, steps: null };
  }
  const marker = reply.out.lastIndexOf("__TRACE__");
  if (marker === -1) {
    return { error: "No trace produced. Stdout:\n" + reply.out.slice(-2000), steps: null };
  }
  try {
    return { ...JSON.parse(reply.out.slice(marker + 9)), error: null };
  } catch {
    return { error: "Failed to parse trace", steps: null };
  }
}