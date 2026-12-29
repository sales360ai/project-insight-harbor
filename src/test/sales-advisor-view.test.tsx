import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdvisorAnswer } from "@/lib/sales-advisor-model";

const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/lib/sales-advisor.functions", () => ({ askSalesAdvisor: {} }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => ask }));

import SalesAdvisor from "@/components/command/sales-advisor";

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: vi.fn(), writable: true });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    value: vi.fn(),
    writable: true,
  });
  Object.defineProperty(window, "requestAnimationFrame", {
    value: (callback: FrameRequestCallback) => callback(0),
    writable: true,
  });
});

afterEach(() => {
  cleanup();
  ask.mockReset();
});

describe("Sales Advisor presentation", () => {
  it("uses the uploaded orb and shows the reference-style home actions", async () => {
    render(<SalesAdvisor staffName="Asha Rao" />);
    const launcher = screen.getByRole("button", { name: "Open Sales Advisor" });
    expect(launcher.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("sales-advisor-orb.png"),
    );
    fireEvent.click(launcher);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How may I help you today?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Chat with Advisor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Talk with Advisor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sales snapshot/ })).toBeInTheDocument();
    expect(
      screen.getByText("Hi Asha, get clear answers from your Command Centre."),
    ).toBeInTheDocument();
  });

  it("shows an accessible typing indicator until the existing answer arrives", async () => {
    let resolveAnswer: (answer: AdvisorAnswer) => void = () => {};
    ask.mockReturnValue(
      new Promise<AdvisorAnswer>((resolve) => {
        resolveAnswer = resolve;
      }),
    );
    render(<SalesAdvisor staffName="Asha Rao" />);
    fireEvent.click(screen.getByRole("button", { name: "Open Sales Advisor" }));
    fireEvent.click(await screen.findByRole("button", { name: /Chat with Advisor/ }));
    fireEvent.change(screen.getByLabelText("Ask the Sales Advisor"), {
      target: { value: "Show my pipeline" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send question" }));
    expect(
      await screen.findByRole("status", { name: "Sales Advisor is typing" }),
    ).toBeInTheDocument();
    await act(async () => {
      resolveAnswer({ ok: true, answer: "Your pipeline summary is ready.", sources: [] });
    });
    expect(await screen.findByText("Your pipeline summary is ready.")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Sales Advisor is typing" })).toBeNull();
    expect(ask).toHaveBeenCalledWith({
      data: { question: "Show my pipeline", previousQuestions: [] },
    });
  });
});
