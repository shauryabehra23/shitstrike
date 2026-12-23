export type Difficulty = "Easy" | "Medium" | "Hard";

export type ProblemMetadata = {
  leetcodeTitle?: string | null;
  leetcodeTags?: string[];
  matchConfidence?: "exact" | "close" | "related" | null;
  gfgTitle?: string | null;
  aiNote?: string | null;
  tags?: string[];
};

export type Problem = {
  id: string;
  title: string;
  topic: string;
  difficulty?: Difficulty;
  url?: string;
  sourceUrl?: string;
  leetcodeUrl?: string;
  gfgUrl?: string;
  tufUrl?: string;
  linkChoice?: "matched" | "original";
  notes?: string;
  sheetNotes?: string;
  metadata?: ProblemMetadata;
};

export type Sheet = {
  id: string;
  name: string;
  tagline: string;
  kind: "DSA" | "SQL" | "Custom";
  problems: Problem[];
  custom?: boolean;
};

const DIFF: Record<string, Difficulty> = { E: "Easy", M: "Medium", H: "Hard" };

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Each topic is [name, "Title|E;Title|M;..."]. Titles match LeetCode so links can be derived. */
function build(topics: [string, string][]): Problem[] {
  return topics.flatMap(([topic, list]) =>
    list.split(";").map((entry) => {
      const [rawTitle, d] = entry.trim().split("|");
      const title = rawTitle ?? "";
      const difficulty = d ? DIFF[d] : undefined;
      const slug = slugify(title);
      return {
        id: slug,
        title,
        topic,
        ...(difficulty ? { difficulty } : {}),
        url: `https://leetcode.com/problems/${slug}/`,
      };
    }),
  );
}

const sql50 = build([
  [
    "Select",
    "Recyclable and Low Fat Products|E;Find Customer Referee|E;Big Countries|E;Article Views I|E;Invalid Tweets|E",
  ],
  [
    "Basic Joins",
    "Replace Employee ID With The Unique Identifier|E;Product Sales Analysis I|E;Customer Who Visited but Did Not Make Any Transactions|E;Rising Temperature|E;Average Time of Process per Machine|E;Employee Bonus|E;Students and Examinations|E;Managers with at Least 5 Direct Reports|M;Confirmation Rate|M",
  ],
  [
    "Basic Aggregate Functions",
    "Not Boring Movies|E;Average Selling Price|E;Project Employees I|E;Percentage of Users Attended a Contest|E;Queries Quality and Percentage|E;Monthly Transactions I|M;Immediate Food Delivery II|M;Game Play Analysis IV|M",
  ],
  [
    "Sorting and Grouping",
    "Number of Unique Subjects Taught by Each Teacher|E;User Activity for the Past 30 Days I|E;Product Sales Analysis III|M;Classes More Than 5 Students|E;Find Followers Count|E;Biggest Single Number|E;Customers Who Bought All Products|M",
  ],
  [
    "Advanced Select and Joins",
    "The Number of Employees Which Report to Each Employee|E;Primary Department for Each Employee|E;Triangle Judgement|E;Consecutive Numbers|M;Product Price at a Given Date|M;Last Person to Fit in the Bus|M;Count Salary Categories|M",
  ],
  [
    "Subqueries",
    "Employees Whose Manager Left the Company|E;Exchange Seats|M;Movie Rating|M;Restaurant Growth|M;Friend Requests II: Who Has the Most Friends|M;Investments in 2016|M;Department Top Three Salaries|H",
  ],
  [
    "Advanced String Functions / Regex / Clause",
    "Fix Names in a Table|E;Patients With a Condition|E;Delete Duplicate Emails|E;Second Highest Salary|M;Group Sold Products By The Date|E;List the Products Ordered in a Period|E;Find Users With Valid E-Mails|E",
  ],
]);

const striverSde = build([
  [
    "Arrays",
    "Set Matrix Zeroes|M;Pascal's Triangle|E;Next Permutation|M;Maximum Subarray|M;Sort Colors|M;Best Time to Buy and Sell Stock|E;Rotate Image|M;Merge Intervals|M;Merge Sorted Array|E;Find the Duplicate Number|M;Search a 2D Matrix|M;Pow(x, n)|M;Majority Element|E;Majority Element II|M;Unique Paths|M;Reverse Pairs|H",
  ],
  [
    "Hashing",
    "Two Sum|E;4Sum|M;Longest Consecutive Sequence|M;Longest Substring Without Repeating Characters|M",
  ],
  [
    "Linked List",
    "Reverse Linked List|E;Middle of the Linked List|E;Merge Two Sorted Lists|E;Remove Nth Node From End of List|M;Add Two Numbers|M;Delete Node in a Linked List|M;Intersection of Two Linked Lists|E;Linked List Cycle|E;Reverse Nodes in k-Group|H;Palindrome Linked List|E;Linked List Cycle II|M;Rotate List|M;Copy List with Random Pointer|M",
  ],
  [
    "Two Pointers",
    "3Sum|M;Trapping Rain Water|H;Remove Duplicates from Sorted Array|E;Max Consecutive Ones|E",
  ],
  [
    "Recursion and Backtracking",
    "Subsets II|M;Combination Sum|M;Combination Sum II|M;Palindrome Partitioning|M;Permutation Sequence|H;Permutations|M;N-Queens|H;Sudoku Solver|H",
  ],
  [
    "Binary Search",
    "Single Element in a Sorted Array|M;Search in Rotated Sorted Array|M;Median of Two Sorted Arrays|H;Kth Largest Element in an Array|M",
  ],
  [
    "Stack and Queue",
    "Valid Parentheses|E;Next Greater Element I|E;Min Stack|M;Largest Rectangle in Histogram|H;Sliding Window Maximum|H;LRU Cache|M",
  ],
]);

const blind75 = build([
  [
    "Arrays and Hashing",
    "Contains Duplicate|E;Valid Anagram|E;Two Sum|E;Group Anagrams|M;Top K Frequent Elements|M;Product of Array Except Self|M;Encode and Decode Strings|M;Longest Consecutive Sequence|M",
  ],
  ["Two Pointers", "Valid Palindrome|E;3Sum|M;Container With Most Water|M"],
  [
    "Sliding Window",
    "Best Time to Buy and Sell Stock|E;Longest Substring Without Repeating Characters|M;Longest Repeating Character Replacement|M;Minimum Window Substring|H",
  ],
  ["Stack", "Valid Parentheses|E"],
  ["Binary Search", "Find Minimum in Rotated Sorted Array|M;Search in Rotated Sorted Array|M"],
  [
    "Linked List",
    "Reverse Linked List|E;Merge Two Sorted Lists|E;Reorder List|M;Remove Nth Node From End of List|M;Linked List Cycle|E;Merge k Sorted Lists|H",
  ],
  [
    "Trees",
    "Invert Binary Tree|E;Maximum Depth of Binary Tree|E;Same Tree|E;Subtree of Another Tree|E;Lowest Common Ancestor of a Binary Search Tree|M;Binary Tree Level Order Traversal|M;Validate Binary Search Tree|M;Kth Smallest Element in a BST|M;Construct Binary Tree from Preorder and Inorder Traversal|M;Binary Tree Maximum Path Sum|H;Serialize and Deserialize Binary Tree|H",
  ],
  [
    "Tries",
    "Implement Trie (Prefix Tree)|M;Design Add and Search Words Data Structure|M;Word Search II|H",
  ],
  ["Heap", "Find Median from Data Stream|H"],
  ["Backtracking", "Combination Sum|M;Word Search|M"],
  [
    "Graphs",
    "Number of Islands|M;Clone Graph|M;Pacific Atlantic Water Flow|M;Course Schedule|M;Number of Connected Components in an Undirected Graph|M;Graph Valid Tree|M;Alien Dictionary|H",
  ],
  [
    "1-D Dynamic Programming",
    "Climbing Stairs|E;House Robber|M;House Robber II|M;Longest Palindromic Substring|M;Palindromic Substrings|M;Decode Ways|M;Coin Change|M;Maximum Product Subarray|M;Word Break|M;Longest Increasing Subsequence|M",
  ],
  ["2-D Dynamic Programming", "Unique Paths|M;Longest Common Subsequence|M"],
  ["Greedy", "Maximum Subarray|M;Jump Game|M"],
  [
    "Intervals",
    "Insert Interval|M;Merge Intervals|M;Non-overlapping Intervals|M;Meeting Rooms|E;Meeting Rooms II|M",
  ],
  ["Math and Geometry", "Rotate Image|M;Spiral Matrix|M;Set Matrix Zeroes|M"],
  [
    "Bit Manipulation",
    "Number of 1 Bits|E;Counting Bits|E;Reverse Bits|E;Missing Number|E;Sum of Two Integers|M",
  ],
]);

export const BUILT_IN_SHEETS: Sheet[] = [
  {
    id: "striver-sde",
    name: "Striver SDE Sheet",
    tagline: "Starter set of interview classics from Striver's SDE Sheet, topic by topic.",
    kind: "DSA",
    problems: striverSde,
  },
  {
    id: "sql-50",
    name: "SQL 50",
    tagline: "LeetCode's 50 essential SQL questions, from SELECT to subqueries.",
    kind: "SQL",
    problems: sql50,
  },
  {
    id: "blind-75",
    name: "Blind 75",
    tagline: "The 75 problems that cover the most common interview patterns.",
    kind: "DSA",
    problems: blind75,
  },
];
