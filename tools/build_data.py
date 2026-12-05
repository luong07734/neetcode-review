#!/usr/bin/env python3
"""Fetch NeetCode 150 problem content from doocs/leetcode (CC-BY-SA 4.0)
and generate problems-data.js with statements, starter code, and test cases."""
import json, re, os, html, urllib.parse, sys, time, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = "/tmp/nc150-cache"
os.makedirs(CACHE, exist_ok=True)

NUMBERS = {
    "contains-duplicate": 217, "valid-anagram": 242, "two-sum": 1, "group-anagrams": 49,
    "top-k-frequent-elements": 347, "encode-and-decode-strings": 271,
    "product-of-array-except-self": 238, "valid-sudoku": 36, "longest-consecutive-sequence": 128,
    "valid-palindrome": 125, "two-sum-ii-input-array-is-sorted": 167, "3sum": 15,
    "container-with-most-water": 11, "trapping-rain-water": 42,
    "best-time-to-buy-and-sell-stock": 121, "longest-substring-without-repeating-characters": 3,
    "longest-repeating-character-replacement": 424, "permutation-in-string": 567,
    "minimum-window-substring": 76, "sliding-window-maximum": 239,
    "valid-parentheses": 20, "min-stack": 155, "evaluate-reverse-polish-notation": 150,
    "generate-parentheses": 22, "daily-temperatures": 739, "car-fleet": 853,
    "largest-rectangle-in-histogram": 84,
    "binary-search": 704, "search-a-2d-matrix": 74, "koko-eating-bananas": 875,
    "find-minimum-in-rotated-sorted-array": 153, "search-in-rotated-sorted-array": 33,
    "time-based-key-value-store": 981, "median-of-two-sorted-arrays": 4,
    "reverse-linked-list": 206, "merge-two-sorted-lists": 21, "reorder-list": 143,
    "remove-nth-node-from-end-of-list": 19, "copy-list-with-random-pointer": 138,
    "add-two-numbers": 2, "linked-list-cycle": 141, "find-the-duplicate-number": 287,
    "lru-cache": 146, "merge-k-sorted-lists": 23, "reverse-nodes-in-k-group": 25,
    "invert-binary-tree": 226, "maximum-depth-of-binary-tree": 104, "diameter-of-binary-tree": 543,
    "balanced-binary-tree": 110, "same-tree": 100, "subtree-of-another-tree": 572,
    "lowest-common-ancestor-of-a-binary-search-tree": 235, "binary-tree-level-order-traversal": 102,
    "binary-tree-right-side-view": 199, "count-good-nodes-in-binary-tree": 1448,
    "validate-binary-search-tree": 98, "kth-smallest-element-in-a-bst": 230,
    "construct-binary-tree-from-preorder-and-inorder-traversal": 105,
    "binary-tree-maximum-path-sum": 124, "serialize-and-deserialize-binary-tree": 297,
    "implement-trie-prefix-tree": 208, "design-add-and-search-words-data-structure": 211,
    "word-search-ii": 212,
    "kth-largest-element-in-a-stream": 703, "last-stone-weight": 1046,
    "k-closest-points-to-origin": 973, "kth-largest-element-in-an-array": 215,
    "task-scheduler": 621, "design-twitter": 355, "find-median-from-data-stream": 295,
    "subsets": 78, "combination-sum": 39, "permutations": 46, "subsets-ii": 90,
    "combination-sum-ii": 40, "word-search": 79, "palindrome-partitioning": 131,
    "letter-combinations-of-a-phone-number": 17, "n-queens": 51,
    "number-of-islands": 200, "max-area-of-island": 695, "clone-graph": 133,
    "walls-and-gates": 286, "rotting-oranges": 994, "pacific-atlantic-water-flow": 417,
    "surrounded-regions": 130, "course-schedule": 207, "course-schedule-ii": 210,
    "redundant-connection": 684, "number-of-connected-components-in-an-undirected-graph": 323,
    "graph-valid-tree": 261, "word-ladder": 127,
    "reconstruct-itinerary": 332, "min-cost-to-connect-all-points": 1584,
    "network-delay-time": 743, "swim-in-rising-water": 778, "alien-dictionary": 269,
    "cheapest-flights-within-k-stops": 787,
    "climbing-stairs": 70, "min-cost-climbing-stairs": 746, "house-robber": 198,
    "house-robber-ii": 213, "longest-palindromic-substring": 5, "palindromic-substrings": 647,
    "decode-ways": 91, "coin-change": 322, "maximum-product-subarray": 152, "word-break": 139,
    "longest-increasing-subsequence": 300, "partition-equal-subset-sum": 416,
    "unique-paths": 62, "longest-common-subsequence": 1143,
    "best-time-to-buy-and-sell-stock-with-cooldown": 309, "coin-change-ii": 518,
    "target-sum": 494, "interleaving-string": 97, "longest-increasing-path-in-a-matrix": 329,
    "distinct-subsequences": 115, "edit-distance": 72, "burst-balloons": 312,
    "regular-expression-matching": 10,
    "maximum-subarray": 53, "jump-game": 55, "jump-game-ii": 45, "gas-station": 134,
    "hand-of-straights": 846, "merge-triplets-to-form-target-triplet": 1899,
    "partition-labels": 763, "valid-parenthesis-string": 678,
    "insert-interval": 57, "merge-intervals": 56, "non-overlapping-intervals": 435,
    "meeting-rooms": 252, "meeting-rooms-ii": 253, "minimum-interval-to-include-each-query": 1851,
    "rotate-image": 48, "spiral-matrix": 54, "set-matrix-zeroes": 73, "happy-number": 202,
    "plus-one": 66, "powx-n": 50, "multiply-strings": 43, "detect-squares": 2013,
    "single-number": 136, "number-of-1-bits": 191, "counting-bits": 338, "reverse-bits": 190,
    "missing-number": 268, "sum-of-two-integers": 371, "reverse-integer": 7,
}

# Per-problem runner config:
# io: arg/return conversions; cmp: exact|unordered|float|sortInner; design: class name;
# inplace: index of mutated arg to compare; special: custom harness key
CONFIG = {
    "group-anagrams": {"cmp": "deepUnordered"},
    "top-k-frequent-elements": {"cmp": "unordered"},
    "3sum": {"cmp": "sortInner"},
    "subsets": {"cmp": "sortInner"}, "subsets-ii": {"cmp": "sortInner"},
    "permutations": {"cmp": "unordered"}, "combination-sum": {"cmp": "sortInner"},
    "combination-sum-ii": {"cmp": "sortInner"},
    "letter-combinations-of-a-phone-number": {"cmp": "unordered"},
    "palindrome-partitioning": {"cmp": "unordered"}, "n-queens": {"cmp": "unordered"},
    "word-search-ii": {"cmp": "unordered"},
    "median-of-two-sorted-arrays": {"cmp": "float"}, "powx-n": {"cmp": "float"},
    "k-closest-points-to-origin": {"cmp": "unordered"},
    "course-schedule-ii": {"special": "topoOrder"},
    "alien-dictionary": {"special": "alienOrder"},
    "redundant-connection": {"special": "redundant"},
    "longest-palindromic-substring": {"special": "palindrome"},
    "encode-and-decode-strings": {"special": "stringCodec"},
    "rotate-image": {"inplace": 0}, "set-matrix-zeroes": {"inplace": 0},
    "walls-and-gates": {"inplace": 0}, "surrounded-regions": {"inplace": 0},
    "reorder-list": {"io": ["listnode"], "inplace": 0},
    "reverse-linked-list": {"io": ["listnode"], "ret": "listnode"},
    "merge-two-sorted-lists": {"io": ["listnode", "listnode"], "ret": "listnode"},
    "remove-nth-node-from-end-of-list": {"io": ["listnode", "int"], "ret": "listnode"},
    "add-two-numbers": {"io": ["listnode", "listnode"], "ret": "listnode"},
    "reverse-nodes-in-k-group": {"io": ["listnode", "int"], "ret": "listnode"},
    "merge-k-sorted-lists": {"io": ["listnode[]"], "ret": "listnode"},
    "linked-list-cycle": {"special": "cycle"},
    "copy-list-with-random-pointer": {"special": "randomList"},
    "lowest-common-ancestor-of-a-binary-search-tree": {"special": "lca"},
    "serialize-and-deserialize-binary-tree": {"special": "codec"},
    "clone-graph": {"special": "graph"},
    "invert-binary-tree": {"io": ["tree"], "ret": "tree"},
    "maximum-depth-of-binary-tree": {"io": ["tree"]},
    "diameter-of-binary-tree": {"io": ["tree"]},
    "balanced-binary-tree": {"io": ["tree"]},
    "same-tree": {"io": ["tree", "tree"]},
    "subtree-of-another-tree": {"io": ["tree", "tree"]},
    "binary-tree-level-order-traversal": {"io": ["tree"]},
    "binary-tree-right-side-view": {"io": ["tree"]},
    "count-good-nodes-in-binary-tree": {"io": ["tree"]},
    "validate-binary-search-tree": {"io": ["tree"]},
    "kth-smallest-element-in-a-bst": {"io": ["tree", "int"]},
    "construct-binary-tree-from-preorder-and-inorder-traversal": {"ret": "tree"},
    "binary-tree-maximum-path-sum": {"io": ["tree"]},
    "min-stack": {"design": "MinStack"}, "lru-cache": {"design": "LRUCache"},
    "implement-trie-prefix-tree": {"design": "Trie"},
    "design-add-and-search-words-data-structure": {"design": "WordDictionary"},
    "kth-largest-element-in-a-stream": {"design": "KthLargest"},
    "design-twitter": {"design": "Twitter"},
    "find-median-from-data-stream": {"design": "MedianFinder"},
    "detect-squares": {"design": "DetectSquares"},
    "time-based-key-value-store": {"design": "TimeMap"},
}

def fetch(url, cache_key):
    path = os.path.join(CACHE, cache_key)
    if os.path.exists(path):
        return open(path, encoding="utf-8").read()
    data = subprocess.run(
        ["curl", "-sfL", "--retry", "3", "-A", "neetcode-review-builder", url],
        check=True, capture_output=True).stdout.decode("utf-8")
    open(path, "w", encoding="utf-8").write(data)
    time.sleep(0.15)
    return data

def dir_listing(rng):
    url = f"https://api.github.com/repos/doocs/leetcode/contents/solution/{rng}"
    items = json.loads(fetch(url, f"dir-{rng}.json"))
    return {int(it["name"].split(".")[0]): it["name"] for it in items if it["type"] == "dir"}

def split_top(s, sep=","):
    parts, depth, cur, quote = [], 0, "", None
    for ch in s:
        if quote:
            cur += ch
            if ch == quote:
                quote = None
            continue
        if ch in "\"'":
            quote = ch; cur += ch
        elif ch in "[({":
            depth += 1; cur += ch
        elif ch in "])}":
            depth -= 1; cur += ch
        elif ch == sep and depth == 0:
            parts.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    return parts

def parse_value(v):
    v = v.strip()
    v = re.sub(r"\btrue\b", "true", v)
    v = re.sub(r"\bfalse\b", "false", v)
    v = re.sub(r"\bNone\b", "null", v)
    return json.loads(v)

def parse_input(s):
    s = s.strip()
    if s.startswith("["):  # design-style: ops array + args array on separate lines
        groups, depth, start, quote = [], 0, None, None
        for i, ch in enumerate(s):
            if quote:
                if ch == quote:
                    quote = None
                continue
            if ch in "\"'":
                quote = ch
            elif ch == "[":
                if depth == 0:
                    start = i
                depth += 1
            elif ch == "]":
                depth -= 1
                if depth == 0:
                    groups.append(s[start:i + 1])
        if len(groups) == 2:
            ops, args = parse_value(groups[0]), parse_value(groups[1])
            if ops and isinstance(ops[0], str):
                return {"design": [ops, args]}
        return {"args": [parse_value(g) for g in groups]}
    args = []
    for part in split_top(s):
        if "=" not in part:
            raise ValueError(f"bad input part: {part!r}")
        _, val = part.split("=", 1)
        args.append(parse_value(val))
    return {"args": args}

def extract(md, cfg):
    m = re.search(r"<!-- description:start -->(.*?)<!-- description:end -->", md, re.S)
    desc = m.group(1).strip() if m else None
    text = re.sub(r"</(p|pre|li|div|ul)>|<br\s*/?>", "\n", desc or "")
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text).replace("\xa0", " ")
    tests = []
    pat = re.compile(
        r"\bInput:?\s*(.*?)\bOutput:?\s*(.*?)"
        r"(?=\n\s*(?:Explanation\b|Example\b|Constraints\b|Follow-up\b|Note\b)|\Z)", re.S)
    for im in pat.finditer(text):
        raw_in, raw_out = im.group(1).strip(), im.group(2).strip()
        try:
            parsed = parse_input(raw_in)
            expected = parse_value(raw_out)
            tests.append({**parsed, "expected": expected, "rawIn": raw_in, "rawOut": raw_out})
        except Exception as e:
            tests.append({"error": str(e), "rawIn": raw_in, "rawOut": raw_out})
    starter, method = make_starter(md, cfg)
    return desc, tests, starter, method

LISTNODE_COMMENT = (
    "# Definition for singly-linked list.\n"
    "# class ListNode:\n"
    "#     def __init__(self, val=0, next=None):\n"
    "#         self.val = val\n"
    "#         self.next = next\n")
TREE_COMMENT = (
    "# Definition for a binary tree node.\n"
    "# class TreeNode:\n"
    "#     def __init__(self, val=0, left=None, right=None):\n"
    "#         self.val = val\n"
    "#         self.left = left\n"
    "#         self.right = right\n")
NODE_COMMENT = (
    "# Definition for a Node.\n"
    "# class Node:\n"
    "#     def __init__(self, val=0, neighbors=None):\n"
    "#         self.val = val\n"
    "#         self.neighbors = neighbors if neighbors is not None else []\n")

def make_starter(md, cfg):
    blocks = re.findall(r"```python\n(.*?)```", md, re.S)
    want = cfg.get("design") or ("Codec" if cfg.get("special") in ("codec", "stringCodec") else "Solution")
    chosen = next((b for b in blocks if re.search(rf"^class {want}\b", b, re.M)), None)
    if not chosen:
        return None, None
    out, methods = [], []
    in_class = False
    for ln in chosen.splitlines():
        if re.match(rf"^class {want}\b", ln):
            in_class = True
            out.append(ln)
            continue
        if in_class:
            if ln and not ln[0].isspace():
                break
            dm = re.match(r"    def (\w+)\(", ln)
            if dm:
                out.append(ln)
                out.append("        # Write your solution here")
                out.append("        pass")
                methods.append(dm.group(1))
                if want == "Solution":
                    break
    if not methods:
        return None, None
    prefix = ""
    io = cfg.get("io", []) + [cfg.get("ret", "")]
    if cfg.get("special") in ("cycle", "randomList") or "listnode" in io or "listnode[]" in io:
        prefix = LISTNODE_COMMENT
    elif "tree" in io or cfg.get("special") in ("lca", "codec"):
        prefix = TREE_COMMENT
    elif cfg.get("special") == "graph":
        prefix = NODE_COMMENT
    method = next((m for m in methods if m != "__init__"), methods[0])
    return prefix + "\n".join(out) + "\n", method

def main():
    problems = json.load(open(os.path.join(ROOT, "tools", "slugs.json")))
    ranges = sorted({f"{(n // 100) * 100:04d}-{(n // 100) * 100 + 99:04d}" for n in NUMBERS.values()})
    listing = {}
    for rng in ranges:
        listing.update(dir_listing(rng))
        print(f"listed {rng}: {len(listing)} total", file=sys.stderr)
    result, report = {}, []
    for slug in problems:
        num = NUMBERS[slug]
        dirname = listing.get(num)
        if not dirname:
            report.append(f"MISSING DIR {slug} #{num}")
            continue
        rng = f"{(num // 100) * 100:04d}-{(num // 100) * 100 + 99:04d}"
        url = f"https://raw.githubusercontent.com/doocs/leetcode/main/solution/{rng}/{urllib.parse.quote(dirname)}/README_EN.md"
        md = fetch(url, f"{num}.md")
        cfg = CONFIG.get(slug, {})
        desc, tests, starter, method = extract(md, cfg)
        good = [t for t in tests if "error" not in t]
        bad = [t for t in tests if "error" in t]
        entry = {"num": num, "description": desc, "starter": starter, "method": method,
                 "tests": good, "config": cfg}
        result[slug] = entry
        report.append(f"{slug}: {len(good)} tests, {len(bad)} unparsed, method={method}, starter={'y' if starter else 'n'}")
        for b in bad:
            report.append(f"   BAD: in={b['rawIn'][:80]!r} out={b['rawOut'][:60]!r} err={b['error'][:60]}")
    with open(os.path.join(ROOT, "problems-data.js"), "w", encoding="utf-8") as f:
        f.write("// Generated from doocs/leetcode (CC-BY-SA 4.0) by tools/build_data.py\n")
        f.write("const PROBLEM_CONTENT = ")
        json.dump(result, f, ensure_ascii=False, indent=0)
        f.write(";\n")
    print("\n".join(report))
    print(f"\n{len(result)}/150 problems written")

if __name__ == "__main__":
    main()