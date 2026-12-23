import { describe, expect, it } from "vitest";
import { extractLinksFromHtml, formatExtractedLinksAsText } from "./paste-html";

describe("extractLinksFromHtml", () => {
  it("extracts only hyperlinks with their displayed website titles", () => {
    const html = `
      <table>
        <tr>
          <td>1</td>
          <td><a href="https://leetcode.com/problems/two-sum/">Two Sum</a></td>
          <td>Easy</td>
        </tr>
        <tr>
          <td>2</td>
          <td><a href="https://takeuforward.org/data-structure/kadanes-algorithm/">Kadane's Algorithm</a></td>
          <td>Medium</td>
        </tr>
      </table>
      <p>Some extra non-link text on the page</p>
    `;

    const links = extractLinksFromHtml(html);
    expect(links).toEqual([
      { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/" },
      {
        title: "Kadane's Algorithm",
        url: "https://takeuforward.org/data-structure/kadanes-algorithm/",
      },
    ]);
    expect(formatExtractedLinksAsText(links)).toBe(
      "[Two Sum](https://leetcode.com/problems/two-sum/)\n[Kadane's Algorithm](https://takeuforward.org/data-structure/kadanes-algorithm/)",
    );
  });

  it("derives LeetCode problem title like Two Sum when anchor text is generic or an icon", () => {
    const html = `
      <div>
        <a href="https://leetcode.com/problems/two-sum/description/">Solve</a>
        <a href="https://leetcode.com/problems/coin-change/"></a>
        <a href="#top">Back to top</a>
      </div>
    `;

    const links = extractLinksFromHtml(html);
    expect(links).toEqual([
      { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/description/" },
      { title: "Coin Change", url: "https://leetcode.com/problems/coin-change/" },
    ]);
  });

  it("deduplicates repeated URLs and upgrades generic title if a real title appears", () => {
    const html = `
      <a href="https://leetcode.com/problems/two-sum/">Link</a>
      <a href="https://leetcode.com/problems/two-sum/">Two Sum</a>
    `;

    expect(extractLinksFromHtml(html)).toEqual([
      { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/" },
    ]);
  });

  it("filters out non-DSA links like YouTube, navigation, and homepages", () => {
    const html = `
      <nav>
        <a href="https://leetcode.com/">LeetCode Home</a>
        <a href="https://www.youtube.com/watch?v=123">Video Editorial</a>
        <a href="https://twitter.com/striver_79">Twitter</a>
        <a href="https://takeuforward.org/login">Login</a>
      </nav>
      <main>
        <a href="https://leetcode.com/problems/two-sum/">Two Sum</a>
        <a href="https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1">Kadane's Algorithm</a>
        <a href="https://codeforces.com/problemset/problem/4/A">Watermelon</a>
      </main>
    `;

    expect(extractLinksFromHtml(html)).toEqual([
      { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/" },
      {
        title: "Kadane's Algorithm",
        url: "https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1",
      },
      { title: "Watermelon", url: "https://codeforces.com/problemset/problem/4/A" },
    ]);
  });

  it("assigns topic from <h1> and difficulty from <h2> while preserving exact paste order", () => {
    const html = `
      <h1>Arrays</h1>
      <h2>Easy</h2>
      <a href="https://leetcode.com/problems/two-sum/">Two Sum</a>
      <h2>Medium</h2>
      <a href="https://leetcode.com/problems/3sum/">3Sum</a>
      <h1>Dynamic Programming</h1>
      <h2>Hard</h2>
      <a href="https://leetcode.com/problems/edit-distance/">Edit Distance</a>
    `;

    const links = extractLinksFromHtml(html);
    expect(links).toEqual([
      {
        title: "Two Sum",
        url: "https://leetcode.com/problems/two-sum/",
        topic: "Arrays",
        difficulty: "Easy",
      },
      {
        title: "3Sum",
        url: "https://leetcode.com/problems/3sum/",
        topic: "Arrays",
        difficulty: "Medium",
      },
      {
        title: "Edit Distance",
        url: "https://leetcode.com/problems/edit-distance/",
        topic: "Dynamic Programming",
        difficulty: "Hard",
      },
    ]);
    expect(formatExtractedLinksAsText(links)).toBe(
      [
        "# Arrays",
        "## Easy",
        "[Two Sum](https://leetcode.com/problems/two-sum/)",
        "## Medium",
        "[3Sum](https://leetcode.com/problems/3sum/)",
        "# Dynamic Programming",
        "## Hard",
        "[Edit Distance](https://leetcode.com/problems/edit-distance/)",
      ].join("\n"),
    );
  });

  it("defaults non-Medium/Hard <h2> or ## headings to Easy without overwriting topic", () => {
    const html = `
      <h1>Graphs</h1>
      <h2>Warmup</h2>
      <a href="https://leetcode.com/problems/number-of-islands/">Number of Islands</a>
      <p>##anything</p>
      <a href="https://leetcode.com/problems/clone-graph/">Clone Graph</a>
    `;

    expect(extractLinksFromHtml(html)).toEqual([
      {
        title: "Number of Islands",
        url: "https://leetcode.com/problems/number-of-islands/",
        topic: "Graphs",
        difficulty: "Easy",
      },
      {
        title: "Clone Graph",
        url: "https://leetcode.com/problems/clone-graph/",
        topic: "Graphs",
        difficulty: "Easy",
      },
    ]);
  });
});
