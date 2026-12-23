import assert from "node:assert/strict";
import test from "node:test";
import { classifyUrl, cleanExtractedUrl, extractLinksFromText } from "../services/linkExtractor.js";

test("cleanExtractedUrl strips trailing punctuation while keeping balanced parens", () => {
  assert.equal(
    cleanExtractedUrl("https://leetcode.com/problems/two-sum/)."),
    "https://leetcode.com/problems/two-sum/",
  );
  assert.equal(
    cleanExtractedUrl("https://en.wikipedia.org/wiki/Knapsack_problem_(0-1),"),
    "https://en.wikipedia.org/wiki/Knapsack_problem_(0-1)",
  );
});

test("classifyUrl identifies LeetCode, TakeUForward, and GFG links", () => {
  const lc = classifyUrl("https://leetcode.com/problems/two-sum/description/");
  assert.equal(lc.sourceType, "leetcode");
  assert.equal(lc.slug, "two-sum");
  assert.equal(lc.canonicalUrl, "https://leetcode.com/problems/two-sum/");

  const tuf = classifyUrl(
    "https://takeuforward.org/data-structure/kadanes-algorithm-maximum-subarray-sum-in-an-array/",
  );
  assert.equal(tuf.sourceType, "takeuforward");
  assert.equal(tuf.slug, "kadanes-algorithm-maximum-subarray-sum-in-an-array");

  const gfg = classifyUrl("https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1");
  assert.equal(gfg.sourceType, "gfg");
  assert.equal(gfg.slug, "kadanes-algorithm");
});

test("extractLinksFromText supports markdown, TSV rows, topic headings, and deduplication", () => {
  const input = `
    # Arrays
    1. Two Sum https://leetcode.com/problems/two-sum/
    - [Best Time to Buy](https://leetcode.com/problems/best-time-to-buy-and-sell-stock/description/)
    duplicate: https://leetcode.com/problems/two-sum/submissions/
    Dynamic Programming:
    https://takeuforward.org/data-structure/0-1-knapsack-dp-19/
    Graphs\tNumber of Islands\thttps://leetcode.com/problems/number-of-islands/\tMedium
  `;

  const items = extractLinksFromText(input);
  assert.equal(items.length, 4);
  assert.equal(items[0].topic, "Arrays");
  assert.equal(items[0].slug, "two-sum");
  assert.equal(items[1].hintTitle, "Best Time to Buy");
  assert.equal(items[2].topic, "Dynamic Programming");
  assert.equal(items[2].sourceType, "takeuforward");
  assert.equal(items[3].topic, "Graphs");
  assert.equal(items[3].hintTitle, "Number of Islands");
});

test("extractLinksFromText handles multi-line HTML anchors and generic anchor labels", () => {
  const html = `
    <div class="row">
      <span>Some non-link label</span>
      <a href="https://leetcode.com/problems/two-sum/">
        <span>Two Sum</span>
      </a>
      <a href="https://leetcode.com/problems/best-time-to-buy-and-sell-stock/">Solve</a>
    </div>
  `;

  const items = extractLinksFromText(html);
  assert.equal(items.length, 2);
  assert.equal(items[0].hintTitle, "Two Sum");
  assert.equal(items[0].canonicalUrl, "https://leetcode.com/problems/two-sum/");
  assert.equal(items[1].hintTitle, "Best Time To Buy And Sell Stock");
});

test("extractLinksFromText filters out non-DSA links", () => {
  const input = `
    <a href="https://www.youtube.com/watch?v=abc">YouTube</a>
    <a href="https://leetcode.com/">LeetCode</a>
    <a href="https://leetcode.com/problems/two-sum/">Two Sum</a>
    <a href="https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1">Subarray Sum</a>
  `;

  const items = extractLinksFromText(input);
  assert.equal(items.length, 2);
  assert.equal(items[0].hintTitle, "Two Sum");
  assert.equal(items[1].hintTitle, "Subarray Sum");
});

test("extractLinksFromText parses <h1>/# topic and <h2>/## difficulty in exact order", () => {
  const htmlInput = `
    <h1>Recursion</h1>
    <h2>Easy</h2>
    <a href="https://takeuforward.org/practice/dsa/print-1-to-n-using-recursion/">Print 1 to N</a>
    <h2>Medium</h2>
    <a href="https://leetcode.com/problems/subsets/">Subsets</a>
  `;
  const htmlItems = extractLinksFromText(htmlInput);
  assert.equal(htmlItems.length, 2);
  assert.equal(htmlItems[0].topic, "Recursion");
  assert.equal(htmlItems[0].hintDifficulty, "Easy");
  assert.equal(htmlItems[1].topic, "Recursion");
  assert.equal(htmlItems[1].hintDifficulty, "Medium");

  const mdInput = `
    # Sorting
    ## Medium
    [Merge Sort](https://takeuforward.org/practice/dsa/merge-sorting)
    ## Hard
    [Reverse Pairs](https://leetcode.com/problems/reverse-pairs/)
  `;
  const mdItems = extractLinksFromText(mdInput);
  assert.equal(mdItems.length, 2);
  assert.equal(mdItems[0].topic, "Sorting");
  assert.equal(mdItems[0].hintDifficulty, "Medium");
  assert.equal(mdItems[1].topic, "Sorting");
  assert.equal(mdItems[1].hintDifficulty, "Hard");

  const mixedMdAndHtml = `
    # Trees
    <h2>Easy</h2>
    <a href="https://leetcode.com/problems/invert-binary-tree/">Invert Binary Tree</a>
    ## Hard
    [Binary Tree Maximum Path Sum](https://leetcode.com/problems/binary-tree-maximum-path-sum/)
  `;
  const mixedItems = extractLinksFromText(mixedMdAndHtml);
  assert.equal(mixedItems.length, 2);
  assert.equal(mixedItems[0].topic, "Trees");
  assert.equal(mixedItems[0].hintDifficulty, "Easy");
  assert.equal(mixedItems[1].topic, "Trees");
  assert.equal(mixedItems[1].hintDifficulty, "Hard");
});

test("extractLinksFromText defaults any non-Medium/Hard ## or <h2> heading to Easy", () => {
  const input = `
    # Graphs
    ## Warmup
    [Number of Islands](https://leetcode.com/problems/number-of-islands/)
    ##anything
    [Clone Graph](https://leetcode.com/problems/clone-graph/)
    <h2>Basics</h2>
    <a href="https://leetcode.com/problems/flood-fill/">Flood Fill</a>
  `;
  const items = extractLinksFromText(input);
  assert.equal(items.length, 3);
  for (const item of items) {
    assert.equal(item.topic, "Graphs");
    assert.equal(item.hintDifficulty, "Easy");
  }
});
