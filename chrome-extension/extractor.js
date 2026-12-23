(() => {
  const url = window.location.href;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname;

  function cleanTitle(raw) {
    return String(raw || "")
      .replace(/\s*[-|]\s*(LeetCode|GeeksforGeeks|Codeforces|HackerRank|CodeChef|TakeUForward|TUF|InterviewBit|NeetCode|AtCoder|CSES).*$/i, "")
      .replace(/^\d+\.\s*/, "")
      .trim();
  }

  function detectDifficultyFromText(text) {
    const t = String(text || "").trim().toLowerCase();
    if (/\beasy\b/.test(t)) return "Easy";
    if (/\bmedium\b/.test(t)) return "Medium";
    if (/\bhard\b/.test(t)) return "Hard";
    return "";
  }

  let title = "";
  let difficulty = "";
  let topic = "";
  let lcSlug = "";

  // LeetCode
  if (host.includes("leetcode.com")) {
    const match = path.match(/\/problems\/([a-z0-9-]+)/i);
    if (match) lcSlug = match[1].toLowerCase();

    const titleEl =
      document.querySelector('[data-cy="question-title"]') ||
      document.querySelector('a[href^="/problems/"]') ||
      document.querySelector("h1");
    title = cleanTitle(titleEl?.textContent || document.title);

    const diffEl = document.querySelector('[class*="text-difficulty-"], [diff]');
    difficulty = detectDifficultyFromText(diffEl?.textContent || "");

    const tagEls = Array.from(document.querySelectorAll('a[href^="/tag/"]'));
    if (tagEls.length > 0) {
      topic = tagEls[0].textContent.trim();
    }
  }
  // GeeksforGeeks
  else if (host.includes("geeksforgeeks.org")) {
    const h = document.querySelector("h3, h1, .problems_header_content__title__L2cB2");
    title = cleanTitle(h?.textContent || document.title);
    const diffEl = document.querySelector('[class*="difficulty"], .problems_header_description__t_8_c');
    difficulty = detectDifficultyFromText(diffEl?.textContent || document.body.innerText.slice(0, 1500));
    const tagEl = document.querySelector('a[href*="/explore?category"], a[href*="/tag/"]');
    if (tagEl) topic = tagEl.textContent.trim();
  }
  // Codeforces
  else if (host.includes("codeforces.com")) {
    const titleEl = document.querySelector(".problem-statement .title");
    title = cleanTitle((titleEl?.textContent || document.title).replace(/^[A-Z]\d*\.\s*/, ""));
    const tagEls = Array.from(document.querySelectorAll(".tag-box"));
    for (const el of tagEls) {
      const txt = el.textContent.trim();
      if (/^\*\d+$/.test(txt)) {
        const rating = Number(txt.slice(1));
        if (rating <= 1200) difficulty = "Easy";
        else if (rating <= 1800) difficulty = "Medium";
        else difficulty = "Hard";
      } else if (!topic && txt) {
        topic = txt;
      }
    }
  }
  // Generic fallback for TakeUForward, HackerRank, CodeChef, NeetCode, InterviewBit, CSES, etc.
  else {
    const h1 = document.querySelector("h1");
    title = cleanTitle(h1?.textContent || document.title);
    const bodySnippet = document.body?.innerText?.slice(0, 2000) || "";
    difficulty = detectDifficultyFromText(bodySnippet);
  }

  return {
    url,
    host,
    title,
    difficulty,
    topic,
    lcSlug,
  };
})();
