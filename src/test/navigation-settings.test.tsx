import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, it, expect, vi } from "vitest";
const { save } = vi.hoisted(() => ({ save: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/navigation.functions", () => ({ saveNavigationLayout: save }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
import { NavigationSettings } from "@/components/command/navigation-settings";
import { defaultNavigation } from "@/lib/navigation-model";
afterEach(() => {
  cleanup();
  save.mockClear();
});
describe("Personal layout controls (mock save)", () => {
  it("renames and moves a permitted page then saves only layout data", async () => {
    const close = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NavigationSettings
          layout={defaultNavigation}
          userId="synthetic-staff"
          allowed={(k) => ["leads", "tasks"].includes(k)}
          onClose={close}
        />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Rename Leads & Enquiries"), {
      target: { value: "My enquiries" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Move Tasks & Follow-ups up" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save my layout" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        data: {
          order: ["tasks", "leads"],
          labels: { leads: "My enquiries" },
          logo: "",
          photo: "",
          title: "",
        },
      }),
    );
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(screen.queryByLabelText("Rename Users & Permissions")).toBeNull();
  });
  it("rejects empty labels before saving and resets to defaults", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NavigationSettings
          layout={defaultNavigation}
          userId="synthetic-staff"
          allowed={(k) => k === "leads"}
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Rename Leads & Enquiries"), { target: { value: " " } });
    expect(
      (screen.getByRole("button", { name: "Save my layout" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));
    expect((screen.getByLabelText("Rename Leads & Enquiries") as HTMLInputElement).value).toBe(
      "Leads & Enquiries",
    );
  });
});
