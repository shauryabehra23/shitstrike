import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "@/App";

describe("Desktop app routing", () => {
  it("renders the landing page with links to /dashboard", () => {
    const { getAllByRole } = render(<App />);
    const links = getAllByRole("link", { name: /open dashboard/i });
    expect(links.length).toBeGreaterThan(0);
  });
});
