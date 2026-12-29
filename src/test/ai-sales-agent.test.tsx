import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { AiSalesAgentPage } from "@/components/command/ai-sales-agent/page";
import {
  assignmentIssue,
  defaults,
  newAgent,
  newMeeting,
} from "@/components/command/ai-sales-agent/model";

vi.mock("@/components/command/shell", () => ({
  CommandShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/command/workspace", () => ({ useWorkspace: () => ({ workspace: null }) }));

describe("AI Sales Agent frontend", () => {
  it("prevents two same-time assignments even when their displayed time zones differ", () => {
    const agent = {
      ...newAgent(),
      id: "AG-TEST",
      days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    };
    const booked = {
      ...newMeeting(defaults, agent.id),
      id: "MTG-1",
      date: "2027-01-18",
      time: "15:30",
      status: "Scheduled" as const,
    };
    const proposed = { ...newMeeting(defaults), date: booked.date, time: "10:00", zone: "UTC" };
    expect(assignmentIssue(proposed, agent, [booked])).toMatch(/overlaps/);
    expect(assignmentIssue({ ...proposed, time: "11:00" }, agent, [booked])).toBe("");
  });

  it("creates a local meeting draft, then filters it out and restores it", async () => {
    render(<AiSalesAgentPage />);
    fireEvent.click(screen.getByRole("button", { name: /schedule ai meeting/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Select existing lead or customer"), {
      target: { value: "Nisha Patel" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
    fireEvent.change(within(dialog).getByLabelText(/meeting title/i), {
      target: { value: "Local demo draft" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /save as draft/i }));
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Local demo draft")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), {
      target: { value: "Completed" },
    });
    expect(screen.queryByText("Local demo draft")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(screen.getByText("Local demo draft")).toBeInTheDocument();
  });

  it("starts and completes an instant meeting and reports the simulated outcome in history", async () => {
    render(<AiSalesAgentPage />);
    fireEvent.click(screen.getByRole("button", { name: /start instant meeting/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Select existing lead or customer"), {
      target: { value: "Nisha Patel" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
    fireEvent.change(within(dialog).getByLabelText(/meeting title/i), {
      target: { value: "Instant meeting fixture" },
    });
    fireEvent.change(within(dialog).getByLabelText(/primary meeting objective/i), {
      target: { value: "Discuss a pilot" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
    fireEvent.change(within(dialog).getByLabelText("AI sales agent"), {
      target: { value: "AG-01" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Review" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /start instant meeting/i }));
    const monitor = await screen.findByRole("dialog", { name: "Instant meeting fixture" });
    fireEvent.click(within(monitor).getByRole("button", { name: "Join meeting" }));
    fireEvent.click(within(monitor).getByRole("button", { name: "Pause agent" }));
    expect(within(monitor).getByRole("button", { name: "Resume agent" })).toBeVisible();
    fireEvent.click(within(monitor).getByRole("button", { name: "End meeting" }));
    fireEvent.click(within(monitor).getByRole("button", { name: "Complete meeting" }));
    const history = await screen.findByRole("table");
    expect(within(history).getByText("Instant meeting fixture")).toBeInTheDocument();
    expect(within(history).getByText("Follow-up Required")).toBeInTheDocument();
  });
});
