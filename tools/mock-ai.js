// Mock OpenAI-compatible endpoint for local testing (no real key needed).
// Run: node tools/mock-ai.js  → http://localhost:3001/v1/chat/completions
import http from "node:http";

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const b = JSON.parse(body || "{}");
    const user = b.messages?.filter((m) => m.role === "user").pop()?.content || "";
    const level = user.match(/Give a level (\d) hint/)?.[1];
    let text;
    if (user.includes("Give the review")) {
      text = "Nice — all green! Your code runs in **O(n)** time since you scan the list once, and **O(n)** space for the hash map. Could you solve it in one pass instead of two?";
    } else if (level) {
      text = {
        1: "Try tracing `nums = [3, 3]`, `target = 6` by hand. What does your loop store on the first iteration, and what does it look up on the second?",
        2: "Your inner loop starts at `j = i`, so an element can pair with **itself**. On `[3, 3]` you never actually compare the two different 3s — you reuse index 0 twice.",
        3: "This problem wants the **hash map complement** pattern: one pass, store `target - num` as you go, and check each new number against what you've already seen. Invariant: the map only holds indices strictly before the current one.",
      }[level];
    } else {
      text = "A **monotonic stack** keeps elements in sorted order so you can resolve the next-greater element in O(n). Use it when you're repeatedly asking 'what's the nearest bigger thing to the right?'";
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] }));
  });
}).listen(3001, () => console.log("mock AI → http://localhost:3001/v1"));